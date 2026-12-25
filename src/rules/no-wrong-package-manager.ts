import { join } from "node:path";

import type { Code, InlineCode, Nodes } from "mdast";

import { documentedCommands } from "#src/commands.ts";
import type { Project } from "#src/project.ts";
import { executableName, flagValue, hasFlag, type ParsedArgs, parseArgs } from "#src/runners/util.ts";
import { splitSegments, stripCommandPrefix, type Token, tokenize } from "#src/shell.ts";
import type { SourceCode } from "#src/source-code.ts";
import type { Rule } from "#src/types.ts";
import { asRecord } from "#src/util.ts";

/** What a dependency command does, to find its counterpart in another manager. */
type Action = "install" | "clean-install" | "add" | "remove" | "update" | "dedupe" | "lock";

interface Manager {
  lockfiles: readonly string[];
  /** The checked subcommands, aliases included. */
  subcommands: Partial<Record<Action, readonly string[]>>;
  /** The command to suggest for an action, where there is an obvious one. */
  suggestions: Partial<Record<Action, string>>;
  /** `install <package>` adds a dependency. */
  installAdds?: boolean;
  /** Running the manager without a subcommand installs the dependencies. */
  bareInstall?: boolean;
  /** Flags that run the command in another directory. */
  directoryFlags?: readonly string[];
  /** Other flags that take a value. */
  valuedFlags?: readonly string[];
}

/** Evidence that a project uses a manager. */
interface Signal {
  manager: string;
  /** Where the manager is named, as shown in messages. */
  source: string;
}

interface Ecosystem {
  id: string;
  managers: Readonly<Record<string, Manager>>;
  /** Managers named in the manifest in `dir`. Their names can be unknown ones. */
  declared?: (project: Project, dir: string) => Signal[];
}

const JAVASCRIPT: Ecosystem = {
  id: "javascript",
  managers: {
    npm: {
      lockfiles: ["package-lock.json", "npm-shrinkwrap.json"],
      subcommands: {
        install: ["install", "i", "add", "in", "ins", "inst", "insta", "instal", "isnt", "isnta", "isntal", "isntall"],
        "clean-install": ["ci", "clean-install", "ic", "install-clean", "isntall-clean"],
        remove: ["uninstall", "un", "remove", "rm", "r"],
        update: ["update", "up", "upgrade", "udpate"],
        dedupe: ["dedupe", "ddp"],
      },
      suggestions: {
        install: "npm install",
        "clean-install": "npm ci",
        add: "npm install",
        remove: "npm uninstall",
        update: "npm update",
        dedupe: "npm dedupe",
      },
      installAdds: true,
      directoryFlags: ["--prefix", "-C"],
      valuedFlags: [
        "-w",
        "--workspace",
        "--location",
        "--omit",
        "--include",
        "--tag",
        "--registry",
        "--loglevel",
        "--cache",
        "--userconfig",
      ],
    },
    pnpm: {
      lockfiles: ["pnpm-lock.yaml"],
      subcommands: {
        install: ["install", "i"],
        add: ["add"],
        remove: ["remove", "rm", "uninstall", "un"],
        update: ["update", "up", "upgrade"],
        dedupe: ["dedupe"],
      },
      suggestions: {
        install: "pnpm install",
        "clean-install": "pnpm install --frozen-lockfile",
        add: "pnpm add",
        remove: "pnpm remove",
        update: "pnpm update",
        dedupe: "pnpm dedupe",
      },
      installAdds: true,
      directoryFlags: ["--dir", "-C"],
      valuedFlags: ["--filter", "-F", "--filter-prod", "--registry", "--reporter", "--loglevel"],
    },
    // Yarn 1 and later versions name some commands and flags differently, so those have no suggestion.
    yarn: {
      lockfiles: ["yarn.lock"],
      subcommands: {
        install: ["install"],
        add: ["add"],
        remove: ["remove"],
        update: ["up", "upgrade", "upgrade-interactive"],
        dedupe: ["dedupe"],
      },
      suggestions: { install: "yarn install", add: "yarn add", remove: "yarn remove" },
      bareInstall: true,
      directoryFlags: ["--cwd"],
      valuedFlags: ["--registry", "--network-timeout", "--cache-folder", "--modules-folder", "--mutex"],
    },
    bun: {
      lockfiles: ["bun.lock", "bun.lockb"],
      // `bun upgrade` updates Bun itself.
      subcommands: {
        install: ["install", "i"],
        "clean-install": ["ci"],
        add: ["add", "a"],
        remove: ["remove", "rm"],
        update: ["update"],
      },
      suggestions: {
        install: "bun install",
        "clean-install": "bun install --frozen-lockfile",
        add: "bun add",
        remove: "bun remove",
        update: "bun update",
      },
      installAdds: true,
      directoryFlags: ["--cwd"],
      valuedFlags: ["--filter", "-F", "--config", "-c", "--registry", "--omit"],
    },
  },
  declared(project, dir) {
    const file = join(dir, "package.json");
    const manifest = asRecord(project.readJson(file));
    const signals: Signal[] = [];
    const add = (name: unknown, field: string) => {
      if (typeof name === "string")
        signals.push({ manager: name, source: `\`${field}\` in \`${project.relative(file)}\`` });
    };
    const { packageManager } = manifest;
    add(typeof packageManager === "string" ? packageManager.split("@")[0] : undefined, "packageManager");
    // One entry or a list of alternatives.
    for (const entry of [asRecord(manifest.devEngines).packageManager].flat()) {
      add(asRecord(entry).name, "devEngines.packageManager");
    }
    return signals;
  },
};

const PYTHON: Ecosystem = {
  id: "python",
  managers: {
    uv: {
      lockfiles: ["uv.lock"],
      subcommands: { install: ["sync"], add: ["add"], remove: ["remove"], lock: ["lock"] },
      suggestions: { install: "uv sync", add: "uv add", remove: "uv remove", lock: "uv lock" },
      directoryFlags: ["--directory", "--project"],
      valuedFlags: [
        "--cache-dir",
        "--config-file",
        "--color",
        "--python",
        "-p",
        "--python-preference",
        "--index",
        "--default-index",
        "--index-url",
        "--extra-index-url",
        "--find-links",
        "-f",
        "--env-file",
      ],
    },
    poetry: {
      lockfiles: ["poetry.lock"],
      subcommands: {
        install: ["install", "sync"],
        add: ["add"],
        remove: ["remove"],
        update: ["update"],
        lock: ["lock"],
      },
      suggestions: {
        install: "poetry install",
        add: "poetry add",
        remove: "poetry remove",
        update: "poetry update",
        lock: "poetry lock",
      },
      directoryFlags: ["-C", "--directory", "-P", "--project"],
    },
    pdm: {
      lockfiles: ["pdm.lock"],
      subcommands: {
        install: ["install", "sync"],
        add: ["add"],
        remove: ["remove"],
        update: ["update"],
        lock: ["lock"],
      },
      suggestions: {
        install: "pdm install",
        add: "pdm add",
        remove: "pdm remove",
        update: "pdm update",
        lock: "pdm lock",
      },
      directoryFlags: ["-p", "--project"],
      valuedFlags: ["-c", "--config", "--venv"],
    },
    pipenv: {
      lockfiles: ["Pipfile.lock"],
      subcommands: { install: ["install", "sync"], remove: ["uninstall"], update: ["update"], lock: ["lock"] },
      suggestions: {
        install: "pipenv install",
        add: "pipenv install",
        remove: "pipenv uninstall",
        update: "pipenv update",
        lock: "pipenv lock",
      },
      installAdds: true,
      valuedFlags: ["-r", "--requirements", "--python", "--categories", "-i", "--index", "--extra-pip-args"],
    },
  },
};

/** The ecosystem of each manager. Managers are only compared within their ecosystem. */
const ECOSYSTEMS = new Map(
  [JAVASCRIPT, PYTHON].flatMap((ecosystem) =>
    Object.keys(ecosystem.managers).map((name) => [name, ecosystem] as const),
  ),
);

/** Flags with which a command leaves the project's dependencies alone (`uv add --script` edits a single file). */
const UNRELATED_FLAGS = ["--global", "--dry-run", "--help", "-h", "--script", "--system"];

/** `<package>`: the tokenizer takes it for a redirection and drops it. */
const PLACEHOLDER = /<[^<>\s][^<>]*>/;

interface DependencyCommand {
  ecosystem: Ecosystem;
  manager: string;
  action: Action;
  /** The last word of the command's name: the subcommand, or the manager for a bare `yarn`. */
  end: Token;
  flags: ParsedArgs;
}

function isGlobal(parsed: ParsedArgs): boolean {
  // `-g` can be part of a group of short flags (`-gf`).
  return parsed.flags.some((f) => /^-\w*g/.test(f.name)) || flagValue(parsed, "--location")?.value === "global";
}

/** Interprets a command as one that changes the installed or locked dependencies of a project. */
function dependencyCommand(args: Token[], text: string): DependencyCommand | null {
  const executable = args[0];
  if (!executable) return null;
  const name = executableName(executable.value);
  const ecosystem = ECOSYSTEMS.get(name);
  const manager = ecosystem?.managers[name];
  if (!ecosystem || !manager) return null;
  const flags = parseArgs(args.slice(1), {
    valued: [...(manager.directoryFlags ?? []), ...(manager.valuedFlags ?? [])],
  });
  if (isGlobal(flags) || hasFlag(flags, ...UNRELATED_FLAGS)) return null;
  const hasPlaceholder = PLACEHOLDER.test(text);
  const [subcommand, ...operands] = flags.positionals;
  if (!subcommand) {
    // Other flags can turn it into something else (`yarn --version`).
    const installs =
      manager.bareInstall &&
      !hasPlaceholder &&
      flags.flags.every((f) => ["--frozen-lockfile", "--immutable"].includes(f.name));
    return installs ? { ecosystem, manager: name, action: "install", end: executable, flags } : null;
  }
  const actions = Object.entries(manager.subcommands) as [Action, readonly string[]][];
  const action = actions.find(([, names]) => names.includes(subcommand.value))?.[0];
  if (!action) return null;
  const adds = action === "install" && manager.installAdds && (operands.length > 0 || hasPlaceholder);
  return { ecosystem, manager: name, action: adds ? "add" : action, end: subcommand, flags };
}

/** The directory whose project a command changes. Null when it is unknown or outside the project. */
function targetDirectory(command: DependencyCommand, cwd: string, project: Project): string | null {
  const directoryFlags = command.ecosystem.managers[command.manager]?.directoryFlags ?? [];
  let dir = cwd;
  for (const flag of command.flags.flags) {
    if (!directoryFlags.includes(flag.name)) continue;
    const value = flag.values[0]?.value;
    if (!value) return null;
    dir = project.resolveExisting(dir, value, "dir");
    if (!project.contains(dir) || !project.isDirectory(dir)) return null;
  }
  return project.contains(dir) ? dir : null;
}

/**
 * The manager of the project that `dir` belongs to: the nearest directory with any evidence decides.
 * Null when there is none, or when it names several managers or an unknown one.
 */
function expectedManager(ecosystem: Ecosystem, dir: string, project: Project): Signal | null {
  return project.memo(`package-manager:${ecosystem.id}:${dir}`, () => {
    for (const candidate of project.ancestorsUpToRoot(dir)) {
      const signals = ecosystem.declared?.(project, candidate) ?? [];
      for (const [manager, { lockfiles }] of Object.entries(ecosystem.managers)) {
        for (const lockfile of lockfiles) {
          const path = join(candidate, lockfile);
          if (!project.isFile(path)) continue;
          // Ignore git-ignored lockfiles so results don't depend on untracked local files.
          if (project.isIgnored(path, false)) continue;
          signals.push({ manager, source: `\`${project.relative(path)}\`` });
        }
      }
      const [first] = signals;
      if (!first) continue;
      const known = ECOSYSTEMS.get(first.manager) === ecosystem;
      return known && signals.every((s) => s.manager === first.manager) ? first : null;
    }
    return null;
  });
}

/** Wording that rules a command out, or compares it with another one. */
const CONTRAST = new RegExp(
  [
    /\b(?:not|no|never|nor|neither|none|without|cannot|dont|\w+n['’]t)\b/,
    /\b(?:instead|rather|unlike|over|except|unless|versus|vs|equivalent|wrong|legacy|formerly|previously|stop|skip|in place of)\b/,
    /\b(?:avoid|forbid|prohibit|ban(?:s|ned|ning)?\b|disallow|deprecat|replac|migrat|switch|fail|break|block|reject|refus)/,
    /→|⇒|[-=]>|[❌🚫⛔✗✘✖≠]/u,
  ]
    .map((pattern) => pattern.source)
    .join("|"),
  "iu",
);

/** The nodes whose wording applies to the code spans in them. */
const BLOCKS = new Set<Nodes["type"]>(["paragraph", "heading", "tableRow"]);

/** The text of a node without its code, which can contain anything (`--no-save`). */
function proseOf(node: Nodes): string {
  if (node.type === "inlineCode" || node.type === "code") return " ";
  if ("children" in node) return node.children.map(proseOf).join(node.type === "tableRow" ? " " : "");
  return "value" in node ? node.value : "";
}

function inlineCodeIn(node: Nodes): InlineCode[] {
  if (node.type === "inlineCode") return [node];
  return "children" in node ? node.children.flatMap(inlineCodeIn) : [];
}

/**
 * Whether the text around a code span may tell not to run its command: the wording of its paragraph
 * or table row, of what introduces it (the sentence before a list or table, the header row, the heading),
 * or the expected manager's own command next to it. A paragraph counts as a whole, because the command is
 * often in the sentence after the negation ("We use pnpm, not npm. `npm install` creates a second lockfile.").
 */
function mayBeRuledOut(node: InlineCode, sourceCode: SourceCode, expected: string): boolean {
  const ancestors = sourceCode.getAncestors(node);
  const context: string[] = [];
  for (const [i, ancestor] of ancestors.entries()) {
    const siblings: Nodes[] = ancestors[i - 1]?.children ?? [];
    const before = siblings.slice(0, siblings.indexOf(ancestor));
    const heading = before.findLast((sibling) => sibling.type === "heading");
    if (heading) context.push(proseOf(heading));
    if (ancestor.type === "delete") return true;
    if (BLOCKS.has(ancestor.type)) context.push(proseOf(ancestor));
    if (ancestor.type === "table" && ancestor.children[0]) context.push(proseOf(ancestor.children[0]));
    const intro = before.at(-1);
    if (intro?.type !== "paragraph") continue;
    // A paragraph is introduced only by one that ends in a colon ("Never run these commands:").
    if (
      ancestor.type === "paragraph"
        ? /:\s*$/.test(proseOf(intro))
        : ancestor.type === "list" || ancestor.type === "table"
    )
      context.push(
        proseOf(intro)
          .split(/[.!?]\s+/)
          .at(-1) ?? "",
      );
  }
  if (context.some((prose) => CONTRAST.test(prose))) return true;
  const block = ancestors.findLast(({ type }) => BLOCKS.has(type));
  return (block ? inlineCodeIn(block) : []).some(({ value }) =>
    splitSegments(value).some(({ text }) => {
      const args = stripCommandPrefix(tokenize(text) ?? []);
      // Match `documentedCommands`: a lone tool name in prose ("we use `yarn`") is a mention, not a command.
      if (args.length < 2) return false;
      return dependencyCommand(args, text)?.manager === expected;
    }),
  );
}

export const noWrongPackageManager: Rule<[]> = {
  meta: {
    docs: {
      description:
        "Documented install commands (npm/pnpm/yarn/bun, uv/poetry/pdm/pipenv) must use the project's package manager",
      recommended: true,
      category: "suspicious",
    },
    schema: [],
  },
  create(context) {
    const { sourceCode, project, report } = context;

    const checkCode = (node: InlineCode | Code) => {
      for (const { args, text, cwd, locate } of documentedCommands(node, context)) {
        const command = dependencyCommand(args, text);
        if (!command) continue;
        const { ecosystem, manager, action, end } = command;
        const dir = targetDirectory(command, cwd, project);
        const expected = dir && expectedManager(ecosystem, dir, project);
        if (!expected || expected.manager === manager) continue;
        if (node.type === "inlineCode" && mayBeRuledOut(node, sourceCode, expected.manager)) continue;
        const start = args[0] as Token;
        const written = end === start ? manager : `${manager} ${end.value}`;
        const suggestion = ecosystem.managers[expected.manager]?.suggestions[action];
        report({
          message: `\`${written}\` uses ${manager}, but this project uses ${expected.manager} (${expected.source})`,
          help: `Use ${suggestion ? `\`${suggestion}\`` : expected.manager} instead.`,
          loc: locate(start, end),
        });
      }
    };
    return { inlineCode: checkCode, code: checkCode };
  },
};
