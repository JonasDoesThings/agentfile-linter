import { describe, expect, test } from "bun:test";
import { join } from "node:path";

import { lint } from "#src/linter.ts";
import { type FileSpec, makeProject, messages, runRule } from "#test/helpers.ts";

const RULE = "agentfile/no-wrong-package-manager";

const pnpmField = { "package.json": { packageManager: "pnpm@9.1.0" } };

const check = (files: Record<string, FileSpec>, agents: string) =>
  runRule(makeProject({ ...files, "AGENTS.md": agents }), RULE);

/** The reported commands, as `line: command`. */
const reported = async (files: Record<string, FileSpec>, agents: string) =>
  (await check(files, agents)).map((d) => `${d.line}: ${/`(.+?)`/.exec(d.message)?.[1]}`);

const block = (...lines: string[]) => ["```sh", ...lines, "```"].join("\n");
const inline = (...commands: string[]) => commands.map((c) => `- \`${c}\``).join("\n");

describe("agentfile/no-wrong-package-manager", () => {
  test("reports the manager and subcommand in inline code and code blocks", async () => {
    const root = makeProject({
      ...pnpmField,
      "AGENTS.md": `Run \`npm install\` first.\n\n${block("# setup", "$ sudo npm --loglevel silent \\", "  i react")}\n`,
    });
    const { files } = await lint({ cwd: root, config: false, ruleFlags: [{ severity: "error", target: RULE }] });
    expect(files.flatMap((f) => f.diagnostics)).toEqual([
      {
        ruleId: RULE,
        severity: "error",
        message: "`npm install` uses npm, but this project uses pnpm (`packageManager` in `package.json`)",
        help: "Use `pnpm install` instead.",
        filePath: join(root, "AGENTS.md"),
        start: { line: 1, column: 6 },
        end: { line: 1, column: 17 },
      },
      {
        ruleId: RULE,
        severity: "error",
        message: "`npm i` uses npm, but this project uses pnpm (`packageManager` in `package.json`)",
        help: "Use `pnpm add` instead.",
        filePath: join(root, "AGENTS.md"),
        start: { line: 5, column: 8 },
        end: { line: 6, column: 4 },
      },
    ]);
  });

  test.each([
    ["npm", "package-lock.json"],
    ["npm", "npm-shrinkwrap.json"],
    ["pnpm", "pnpm-lock.yaml"],
    ["yarn", "yarn.lock"],
    ["bun", "bun.lock"],
    ["bun", "bun.lockb"],
  ])("detects %s by %s", async (manager, lockfile) => {
    const managers = ["npm", "pnpm", "yarn", "bun"];
    const commands = managers.map((name) => `${name} install`);
    expect(messages(await check({ "package.json": {}, [lockfile]: "" }, block(...commands)))).toEqual(
      managers
        .filter((name) => name !== manager)
        .map((name) => `\`${name} install\` uses ${name}, but this project uses ${manager} (\`${lockfile}\`)`),
    );
  });

  test("detects the manager by `devEngines`", async () => {
    const devEngines = { packageManager: { name: "yarn", version: "4" } };
    expect(messages(await check({ "package.json": { devEngines } }, "`npm ci`"))).toEqual([
      "`npm ci` uses npm, but this project uses yarn (`devEngines.packageManager` in `package.json`)",
    ]);
  });

  test("reads past npm options that take a value", async () => {
    const diagnostics = await check(pnpmField, block("npm --cache .npm ci", "npm install --cache .npm"));
    expect(diagnostics.map((d) => d.help)).toEqual([
      "Use `pnpm install --frozen-lockfile` instead.",
      "Use `pnpm install` instead.",
    ]);
  });

  test("stays quiet when the project's manager is unclear", async () => {
    const commands = block("npm install", "pnpm install", "yarn install", "bun install");
    const projects: Record<string, FileSpec>[] = [
      {},
      { "package.json": {} },
      { "package-lock.json": "", "pnpm-lock.yaml": "" },
      { ...pnpmField, "yarn.lock": "" },
      { "package.json": { packageManager: "pnpm@9.1.0", devEngines: { packageManager: { name: "npm" } } } },
      { "package.json": { devEngines: { packageManager: [{ name: "npm" }, { name: "pnpm" }] } } },
      { "package.json": { packageManager: "vlt@1.0.0" } },
      // Not part of the repository.
      { ".gitignore": "yarn.lock\n", "yarn.lock": "" },
    ];
    const results = await Promise.all(projects.map((files) => reported(files, commands)));
    expect(results).toEqual(projects.map(() => []));
    // An unclear nested project doesn't fall back to the root.
    const nested = { ...pnpmField, "web/package-lock.json": "", "web/yarn.lock": "" };
    expect(await reported(nested, "`cd web && npm install`")).toEqual([]);
  });

  test("ignores git-ignored lockfiles even when other evidence exists", async () => {
    const withPnpmLock = { ".gitignore": "package-lock.json\n", "package-lock.json": "", "pnpm-lock.yaml": "" };
    const withField = {
      ".gitignore": "package-lock.json\n",
      "package-lock.json": "",
      "package.json": { packageManager: "npm@10.0.0" },
    };
    const nested = { ...pnpmField, ".gitignore": "package-lock.json\n", "web/package-lock.json": "" };
    expect(await reported(withPnpmLock, "`npm install`")).toEqual(["1: npm install"]);
    expect(await reported(withField, "`pnpm install`")).toEqual(["1: pnpm install"]);
    expect(await reported(nested, "`cd web && npm install`")).toEqual(["1: npm install"]);
  });

  test("reports commands that change dependencies, with their aliases", async () => {
    const commands = ["npm ci", "npm add x", "npm rm x", "npm up", "npm dedupe", "yarn upgrade x", "bun a x", "yarn"];
    const diagnostics = await check(pnpmField, block(...commands));
    expect(diagnostics.map((d) => d.help)).toEqual([
      "Use `pnpm install --frozen-lockfile` instead.",
      "Use `pnpm add` instead.",
      "Use `pnpm remove` instead.",
      "Use `pnpm update` instead.",
      "Use `pnpm dedupe` instead.",
      "Use `pnpm update` instead.",
      "Use `pnpm add` instead.",
      "Use `pnpm install` instead.",
    ]);
    const yarn = await check({ "yarn.lock": "" }, inline("npm install <package>", "npm dedupe"));
    expect(yarn.map((d) => d.help)).toEqual(["Use `yarn add` instead.", "Use yarn instead."]);
  });

  test("ignores the project's own manager and commands that leave its dependencies alone", async () => {
    const commands = [
      "pnpm install",
      "pnpm add react",
      "corepack pnpm install",
      "npm install -g pnpm",
      "npm i --global pnpm",
      "npm install --location=global pnpm",
      "npm install --location global pnpm",
      "yarn global add pnpm",
      "bun add -g pnpm",
      "npm publish",
      "npm view react",
      "npm run build",
      "npm run install",
      "npm test",
      "npm init",
      "npm link",
      "npm install --help",
      "npm --version",
      "npx install",
      "yarn dlx add",
      "yarn --version",
      "yarn <script>",
      "bunx add",
      "bun upgrade",
      "echo npm install",
    ];
    expect(await reported(pnpmField, `${inline(...commands)}\n\n${block(...commands)}`)).toEqual([]);
  });

  test("ignores tool names in prose and code in other languages", async () => {
    const markdown = "Use `yarn` or `npm`.\n\n```ts\nnpm install\n```\n\n```dockerfile\nnpm install\n```\n";
    expect(await reported(pnpmField, markdown)).toEqual([]);
  });

  test("uses the project of the directory the command runs in", async () => {
    const files = {
      ...pnpmField,
      "sub/package-lock.json": "",
      "packages/ui/package.json": {},
      "packages/ui/src/index.ts": "",
    };
    const agents = inline(
      "cd sub && npm install",
      "cd sub && pnpm install",
      "npm --prefix sub install",
      "pnpm -C sub install",
      "pnpm install --dir=sub",
      "cd packages/ui/src && npm install",
      "npm install --prefix missing",
      "npm install --prefix <dir>",
      "npm install --prefix /",
      "cd .. && npm install",
    );
    expect(await reported(files, agents)).toEqual([
      "2: pnpm install",
      "4: pnpm install",
      "5: pnpm install",
      "6: npm install",
    ]);
    expect(messages(await check(files, "`cd sub && yarn install`"))).toEqual([
      "`yarn install` uses yarn, but this project uses npm (`sub/package-lock.json`)",
    ]);
  });

  test("the project nearest to the context file decides", async () => {
    const root = makeProject({
      ...pnpmField,
      "AGENTS.md": "`npm install`",
      "sub/package-lock.json": "",
      "sub/AGENTS.md": "`npm install`",
    });
    expect((await runRule(root, RULE)).map((d) => d.file)).toEqual(["AGENTS.md"]);
  });

  test.each([
    "Never run `npm install`.",
    "Don't use `npm install`.",
    "Don’t use `npm install`.",
    "Use pnpm, not `npm install`.",
    "Use pnpm instead of `npm install`.",
    "Prefer pnpm over `npm install`.",
    "We do not use npm. `npm install` creates a second lockfile.",
    "Use `pnpm install` (`npm install` creates a second lockfile).",
    "~~`npm install`~~",
    "❌ `npm install`",
    "`npm install` → pnpm",
    "Skip `npm install`.",
    "We ban `npm install`.",
    "Use pnpm in place of `npm install`.",
    "Never run these:\n\n- `npm install`",
    "- Never run these commands:\n\n  `npm install`",
    "- Avoid:\n  - `npm install`",
    "## Don't\n\n- `npm install`",
    "| Instead of | Use |\n| --- | --- |\n| `npm install` | pnpm |",
    "| Don't | Do |\n| --- | --- |\n| `npm install` | Read the docs |",
    "| npm | pnpm |\n| --- | --- |\n| `npm install` | `pnpm install` |",
  ])("skips commands that the text may rule out: %s", async (markdown) => {
    expect(await reported(pnpmField, markdown)).toEqual([]);
  });

  test("text about something else doesn't rule a command out", async () => {
    const markdown = [
      "# Never do this",
      "## Notes",
      "Do not push to `main`.",
      "",
      "Never skip this step. Run `npm install --no-save x` before `pnpm dev`:",
      "- Not this one.",
      "- `npm install`",
      "",
      "Run `npm install --no-save x` before `pnpm dev`.",
      "",
      "Never run this:",
      block("npm install"),
    ].join("\n");
    expect(await reported(pnpmField, markdown)).toEqual(["7: npm install", "9: npm install", "13: npm install"]);
    // Mentioning `yarn` as a tool name in prose is not an install command and doesn't rule out `npm install`.
    expect(await reported({ "yarn.lock": "" }, "We use `yarn`. Run `npm install` first.")).toEqual(["1: npm install"]);
  });

  describe("Python", () => {
    test.each([
      ["uv", "uv.lock", "uv sync"],
      ["poetry", "poetry.lock", "poetry install"],
      ["pdm", "pdm.lock", "pdm install"],
      ["pipenv", "Pipfile.lock", "pipenv install"],
    ])("detects %s by %s", async (manager, lockfile, suggestion) => {
      const commands = ["uv sync", "poetry install", "pdm install", "pipenv install"];
      const diagnostics = await check({ [lockfile]: "" }, block(...commands));
      const others = commands.filter((c) => !c.startsWith(`${manager} `));
      expect(diagnostics.map(({ message, help }) => [message, help])).toEqual(
        others.map((command) => [
          `\`${command}\` uses ${command.split(" ")[0]}, but this project uses ${manager} (\`${lockfile}\`)`,
          `Use \`${suggestion}\` instead.`,
        ]),
      );
    });

    test("reports commands that change dependencies", async () => {
      const commands = ["poetry add x", "pdm remove x", "pipenv install x", "poetry lock", "pdm update"];
      expect((await check({ "uv.lock": "" }, block(...commands))).map((d) => d.help)).toEqual([
        "Use `uv add` instead.",
        "Use `uv remove` instead.",
        "Use `uv add` instead.",
        "Use `uv lock` instead.",
        "Use uv instead.",
      ]);
      expect(
        await reported(
          { "poetry.lock": "" },
          block("uv --python 3.12 sync", "uv -p 3.12 sync", "uv --config-file uv.toml sync", "pdm -c pdm.toml install"),
        ),
      ).toEqual(["2: uv sync", "3: uv sync", "4: uv sync", "5: pdm install"]);
    });

    test("ignores pip, tools and unclear projects", async () => {
      const commands = inline(
        "pip install x",
        "python -m pip install x",
        "uv pip install x",
        "uv run pytest",
        "uv tool install ruff",
        "uv add --script tool.py x",
        "uvx ruff",
        "pipx install poetry",
        "poetry run pytest",
        "poetry self add x",
        "pdm add -g x",
        "poetry install",
      );
      expect(await reported({ "poetry.lock": "" }, commands)).toEqual([]);
      expect(await reported({ "poetry.lock": "", "uv.lock": "" }, block("pdm install", "uv sync"))).toEqual([]);
    });
  });

  test("compares managers only within their ecosystem", async () => {
    expect(await reported({ "uv.lock": "" }, inline("npm install", "uv sync"))).toEqual([]);
    expect(await reported({ "pnpm-lock.yaml": "" }, inline("poetry install", "pnpm install"))).toEqual([]);
    const both = { "uv.lock": "", "pnpm-lock.yaml": "" };
    expect(await reported(both, inline("npm install", "poetry install", "uv sync", "pnpm install"))).toEqual([
      "1: npm install",
      "2: poetry install",
    ]);
  });
});
