# agentfile-linter

A deterministic oxlint-inspired linter for AI agent context files: `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` and friends.

Context files rot fast. A file gets renamed, a script disappears from `package.json`, or someone edits `CLAUDE.md` but forgets `AGENTS.md`. The agent then follows stale instructions. agentfile-linter catches these problems in CI.

```console
$ agentfile-linter .
  × agentfile(no-missing-script): Script `dev` is not defined in `package.json`
   ╭─[AGENTS.md:8:41]
 7 │
 8 │ - `pnpm build` builds everything, `pnpm dev` starts the app.
   ·                                         ───
 9 │ - `pnpm --filter web test` runs the web tests.
   ╰────
  help: `dev` is defined in `apps/web/package.json`

Found 0 warnings and 1 error.
Finished in 14ms on 3 files with 6 rules.
```

## Installation

Run the CLI from npm with Node.js 22.17 or newer.

```sh
# Run without adding a project dependency
pnpx agentfile-linter
npx agentfile-linter

# Pin it in a project or run it from a package script
npm install --save-dev agentfile-linter
npm exec -- agentfile-linter
```

## Usage

```sh
agentfile-linter                         # lint the current directory (same as `agentfile-linter .`)
agentfile-linter packages/web CLAUDE.md  # lint specific directories or files
agentfile-linter -A all -D no-missing-path        # run a single rule
agentfile-linter -W recommended --max-warnings 0  # report everything as warnings, fail on any
agentfile-linter -f github               # GitHub Actions annotations
agentfile-linter --rules                 # list rules
agentfile-linter --init                  # create .agentfile-linterrc.json
agentfile-linter --debug files           # print the files that would be linted, then exit
agentfile-linter --debug timings         # lint and print per-rule timings, slowest first
```

With no config file and no rule flags, every rule marked as recommended in the table below runs as an `error`.

### Rules

| Rule                                                                             | Recommended | Category    | Checks                                                                                   |
| -------------------------------------------------------------------------------- | ----------- | ----------- | ---------------------------------------------------------------------------------------- |
| [`agentfile/no-missing-path`](#agentfileno-missing-path)                         | ✓           | correctness | Referenced files and directories exist                                                   |
| [`agentfile/no-missing-script`](#agentfileno-missing-script)                     | ✓           | correctness | Documented scripts and tasks (npm, make, just, uv, maven, cargo, …) exist                |
| [`agentfile/no-wrong-package-manager`](#agentfileno-wrong-package-manager)       | ✓           | suspicious  | Documented install commands use the project's package manager (npm, pnpm, uv, poetry, …) |
| [`agentfile/no-broken-reference`](#agentfileno-broken-reference)                 | ✓           | correctness | Relative links, images, `#anchors` and `#L42` line fragments resolve                     |
| [`agentfile/no-agent-files-drift`](#agentfileno-agent-files-drift)               | ✓           | suspicious  | Agent files in one directory are identical or symlinked                                  |
| [`agentfile/no-invalid-skill`](#agentfileno-invalid-skill)                       | ✓           | correctness | Skill directories have a valid layout and valid `SKILL.md` frontmatter                   |
| [`agentfile/no-misnamed-agent-file`](#agentfileno-misnamed-agent-file)           | ✓           | correctness | Agent files are spelled in the exact case agents look for                                |
| [`agentfile/no-claude-local-in-git`](#agentfileno-claude-local-in-git)           | ✓           | correctness | Personal `CLAUDE.local.md` files stay untracked and git-ignored                          |
| [`agentfile/no-unnecessary-agent-files`](#agentfileno-unnecessary-agent-files)   |             | pedantic    | No `CLAUDE.md` that only mirrors `AGENTS.md`                                             |
| [`agentfile/keep-agents-file-up-to-date`](#agentfilekeep-agents-file-up-to-date) |             | pedantic    | Context files were changed recently                                                      |
| [`agentfile/limit-file-size`](#agentfilelimit-file-size)                         |             | pedantic    | Context files stay below a maximum number of characters                                  |

The rules that aren't recommended are off until you enable them in `rules`, e.g. `"agentfile/keep-agents-file-up-to-date": "warn"`, or by their category.

Each rule belongs to one category, named as in [Oxlint](https://oxc.rs/docs/guide/usage/linter/rules.html): `correctness` (instructions that are wrong), `suspicious` (most likely wrong) and `pedantic` (stricter, with occasional false positives). `style`, `perf`, `restriction` and `nursery` have no rules yet. `"categories": { "pedantic": "warn" }` in the config or `-W pedantic` on the command line sets the severity of all rules in a category. `recommended` works the same way for the recommended rules.

### Linted files

By default, agentfile-linter finds these files in every directory: `AGENTS.md`, `AGENT.md`, `CLAUDE.md`, `CLAUDE.local.md` and `GEMINI.md`. `.claude/` and other hidden directories are included. Context file discovery skips files excluded by `.gitignore`.

Files you name on the command line can have any name and bypass `.gitignore`. A file explicitly excluded by `ignorePatterns`, `--ignore-pattern`, or the ignore file is skipped with a warning. Use `--no-ignore` to lint it.

Besides context files, [`agentfile/no-invalid-skill`](#agentfileno-invalid-skill) checks the skill directories (`.claude/skills/`, `.agents/skills/`, …) below the linted directories, with the same ignore rules. You can also name a skill directory or its `SKILL.md` directly. A named `SKILL.md` is checked only by `agentfile/no-invalid-skill`; where that rule is off, the file is skipped with a warning. Checked skill files count toward the lint totals. [`agentfile/no-misnamed-agent-file`](#agentfileno-misnamed-agent-file) also looks at the names of the other files in the linted directories, to find agent files that discovery misses because of their case (`agents.md`).

### Options

| Option                   | Description                                                                                              |
| ------------------------ | -------------------------------------------------------------------------------------------------------- |
| `-c, --config <path>`    | Config file. Default: nearest `.agentfile-linterrc.json` / `.agentfile-linterrc.jsonc`, searching upward |
| `--init`                 | Write a starter `.agentfile-linterrc.json`                                                               |
| `-A, --allow <name>`     | Turn a rule, a category or `all` off                                                                     |
| `-W, --warn <name>`      | Report a rule, a category or `all` as a warning                                                          |
| `-D, --deny <name>`      | Report a rule, a category or `all` as an error                                                           |
| `--ignore-path <path>`   | Ignore file. Default: `.agentfile-linterignore`                                                          |
| `--ignore-pattern <pat>` | Extra gitignore-style pattern; can be repeated                                                           |
| `--no-ignore`            | Disable `.gitignore`, ignore files and ignore patterns                                                   |
| `--quiet`                | Report errors only                                                                                       |
| `--deny-warnings`        | Exit 1 if there are any warnings                                                                         |
| `--max-warnings <n>`     | Exit 1 if there are more than `n` warnings                                                               |
| `-f, --format <fmt>`     | `default`, `stylish`, `json`, `github` or `unix`                                                         |
| `--silent`               | Print no diagnostics                                                                                     |
| `--print-config`         | Print the effective configuration                                                                        |
| `--debug=<options>`      | Debug output, comma-separated. Use `files` to list inputs or `timings` to profile rule calls             |
| `--rules`                | List all rules, including those of `jsPlugins`. Config problems are printed below the list               |

`-A`/`-W`/`-D` are applied left to right, after the config file. A rule name can be written with or without its `agentfile/` prefix.

`--debug timings` prints a table to stderr, sorted by total elapsed time per rule. **Calls** counts each invocation of a rule's `create` or `createOnce` hook, `before` and `after` hooks, matching Markdown visitors, and `collectTreeInputs` and `checkTree` hooks. **Relative** is each rule's share of the sum of all measured times. Async callbacks include time spent waiting for completion and can overlap. Use `--silent --debug timings` to print the table alone. If `files` is also requested, the CLI exits after listing files.

**Exit codes:** `0` means no errors. `1` means lint errors were found, or warnings exceeded `--deny-warnings` / `--max-warnings`. `2` means invalid usage or configuration.

## Configuration

`.agentfile-linterrc.json` (comments and trailing commas are allowed):

```jsonc
{
  "$schema": "./configuration_schema.json",
  // Severity for every rule in a category ("off" | "warn" | "error")
  "categories": { "recommended": "error" },
  "rules": {
    "agentfile/no-missing-path": ["error", { "ignore": ["generated/**"] }],
    "agentfile/no-missing-script": "warn",
  },
  "overrides": [{ "files": ["packages/legacy/**"], "rules": { "no-missing-path": "off" } }],
  "ignorePatterns": ["vendor/"],
  // Report inline directives that suppress nothing (default: true)
  "reportUnnecessarySuppressions": true,
  // Replaces the default set of linted files
  "files": ["AGENTS.md", "CLAUDE.md", "GEMINI.md", ".github/copilot-instructions.md"],
  // Plugins with custom rules, see "Plugins" below
  "jsPlugins": ["./lint/agentfile-plugin.js"],
  // Shared with all rules as `context.settings`
  "settings": {},
}
```

Settings are applied in this order: built-in defaults (`recommended` rules as errors), then `categories`, then `rules`, then matching `overrides`, then CLI flags. Each layer only changes what it mentions, including individual keys in a rule's options object. The example above keeps the other recommended rules enabled. To opt out entirely, use `"categories": { "recommended": "off" }` or `-A all`.

Glob patterns (`files`, `overrides[].files`, `ignorePatterns`) are resolved relative to the config file. A pattern without a `/` matches a file name in any directory.

Severities accept `"off"`/`"allow"`/`0`, `"warn"`/`1` and `"error"`/`"deny"`/`2`.

### Inline suppressions

```text
<!-- agentfile-linter-disable-next-line agentfile/no-missing-path -->
Create `src/new-feature.ts` for the new feature.

`legacy/thing.ts` <!-- agentfile-linter-disable-line -->

<!-- agentfile-linter-disable no-missing-script -- generated section -->

...
<!-- agentfile-linter-enable no-missing-script -->
```

Frontmatter has to start on the first line, so it takes the same directives as YAML comments. A `# agentfile-linter-disable` comment in frontmatter also covers the opening `---`, where problems with the frontmatter as a whole (such as a missing field) are reported.

```markdown
---
# agentfile-linter-disable-next-line agentfile/no-invalid-skill -- name used by our scripts
name: Legacy_Deploy
description: Deploys the app. Use when the user asks for a deployment.
---
```

A directive with a name that isn't a rule (usually a typo, or a reason without the `--` separator) suppresses nothing for that name. agentfile-linter reports each such name as an `info` diagnostic, with a suggestion when the name is close to a rule. Infos don't count as warnings or errors, so they don't change the exit code, and `--quiet` hides them.

Directives that suppress nothing are reported as `info` too: a directive without rule names where no rule reports a problem, or a listed rule that reports no problem where the directive applies. Only rules that checked the file count, so a directive for a rule that is off (or that doesn't check this kind of file) is never reported. Neither is a directive that [`agentfile/keep-agents-file-up-to-date`](#agentfilekeep-agents-file-up-to-date) may need, because its problems depend on the current date. Set `"reportUnnecessarySuppressions": false` in the config to turn these reports off.

## Plugins

Load custom rules with `jsPlugins` and enable them in `rules` using their`<plugin>/<rule>` names. The [plugin API guide](docs/plugin-api.md) covers configuration, plugin authoring, and compatibility with ESLint and Oxlint.

The npm package ships the guide at `node_modules/agentfile-linter/docs/plugin-api.md`, alongside the types for the installed version. Point your coding agent to that if they have trouble writing custom plugins.

## Rule details

### `agentfile/no-missing-path`

Checks path-like code spans and `@path/to/file.md` imports in context files.

<details>
<summary>Details and configuration options</summary>

- **What counts as a path:** a span with a known file extension (`src/index.ts`, `package.json`), a `./` or `../` prefix, a trailing slash (`docs/`), a dotfile written with a slash (`./.env.example`, `config/.env.example`), a well-known file name (`Makefile`, `Dockerfile`, …) or a glob (`src/**/*.test.ts`).
- **Slash paths without an extension** (`src/components`) are checked only when their first segment exists. Module names like `react-dom/client` or `origin/main` are therefore ignored.
- **Never treated as paths:** commands, URLs, `node:` specifiers, scoped packages, absolute or `~` paths, placeholders (`<name>`, `{id}`, `path/to/…`, `foo.ts`), dot-prefixed names without a slash (`.prose`, `.d.ts`, `.env.example`), API members (`Bun.sql`, `res.json`) and library names (`Node.js`, `postgres.js`).
- **Examples are skipped:** spans introduced by "e.g." / "such as" / "like", spans in a paragraph ending with `:` that is followed by a code block ("With the following `frontend.tsx`:"), and file names declared on code fences (` ```tsx#frontend.tsx `,` ```ts title="src/app.ts" `).
- **Build outputs are accepted:** a missing `main.js` or `app.css` passes when its source (`main.ts`, `app.scss`) exists.
- **Resolution:** a path is looked up from the file's directory, then from each parent directory up to the project root (the nearest `.git`). With `allowSuffixMatch`, it also passes if any project path ends with it, so `components/Button.tsx` matches `apps/web/src/components/Button.tsx`. `./x` paths and `@imports` resolve only relative to the file.
- When a glob matches no files, the rule checks it against local and remote-tracking Git branches. Wildcards can span slashes in branch names, so `feature/*` matches `feature/ui/add-search`. This fallback applies to globs written without a relative prefix or trailing slash.
- **Not reported:** git-ignored paths (build output, `.env`) and paths under `node_modules`. These legitimately don't exist in a fresh checkout.
- Code spans inside links are left to `no-broken-reference`. Fenced code blocks are not checked.

| Option             | Default | Description                                       |
| ------------------ | ------- | ------------------------------------------------- |
| `ignore`           | `[]`    | Glob patterns of referenced paths to skip         |
| `allowSuffixMatch` | `true`  | Accept paths that match the end of a project path |
| `checkImports`     | `true`  | Check `@path` imports                             |

</details>

### `agentfile/no-missing-script`

Finds documented task-runner commands and checks whether each script, target or task exists.

<details>
<summary>Details and configuration options</summary>

- **Working directory:** the context file's directory. `cd dir && …` is followed, and so is `cd` across the lines of one code block. Relative directories (`cd apps/web`, `make -C sub`) are resolved from the file's directory first, then from its parent directories up to the project root.
- **Config files are searched upward.** That covers `package.json`, `Makefile`, `justfile` and the others in the table below.
- **Nested commands:** commands run through wrappers (`uv run make build`, `poetry run task test`) are checked by the runner for the inner command.
- **Prefixes:** `sudo`, `time`, `env`, `corepack` and `VAR=value` are skipped.

| Runner                                          | Commands                                                                | Checks                                                                                                                                                                  |
| ----------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm`, `pnpm`, `yarn`, `bun`                    | `npm run x`, `npm test`, `pnpm x`, `yarn workspace w x`, `bun run x`, … | `package.json` scripts in the right workspace (see below)                                                                                                               |
| `deno`                                          | `deno task x`                                                           | `deno.json(c)` tasks or `package.json` scripts; `-r` / `--filter` check every member                                                                                    |
| `make`                                          | `make x`, `make -C dir x`, `make -f file x`                             | Makefile targets, including `.PHONY`, pattern rules and `include`d files                                                                                                |
| `just`                                          | `just x`, `just mod x`, `just mod::x`, `just dir/x`                     | Recipes, aliases, `import`s and `mod`ules                                                                                                                               |
| `task`                                          | `task x`, `task ns:x`                                                   | go-task `Taskfile.yml` tasks, aliases, wildcards and namespaced `includes`. Falls back to taskipy (`[tool.taskipy.tasks]`)                                              |
| `uv`, `poetry`, `pdm`, `rye`, `hatch`, `pipenv` | `uv run x`, `poetry run x`, `hatch run env:x`, …                        | Tool scripts (`[project.scripts]`, `[tool.pdm.scripts]`, Hatch env scripts, Pipfile `[scripts]`, …) or a command provided by a declared dependency or the local `.venv` |
| `poe`                                           | `poe x`, `poetry poe x`                                                 | `[tool.poe.tasks]`                                                                                                                                                      |
| `tox`                                           | `tox -e a,b`                                                            | Environments from `tox.ini`, `tox.toml`, `setup.cfg` or `[tool.tox]`, with generative names (`py{311,312}-django{4,5}`) and factors                                     |
| `nox`                                           | `nox -s a b`                                                            | `@nox.session` functions in `noxfile.py` (or `name=`)                                                                                                                   |
| `maven`                                         | `mvn …`, `./mvnw …`                                                     | Lifecycle phases (`mvn instal` → "did you mean `install`?"), `-pl` modules and `-P` profiles of the reactor                                                             |
| `gradle`                                        | `gradle …`, `./gradlew …`                                               | Project paths in task selectors (`:app:test`, `-x :lib:check`) against `settings.gradle(.kts)`                                                                          |
| `composer`                                      | `composer run-script x`, `composer run x`                               | `composer.json` scripts                                                                                                                                                 |
| `cargo`                                         | `cargo … -p pkg --bin x`                                                | Workspace packages (`-p`) and `--bin` / `--example` / `--test` / `--bench` targets, including auto-discovered ones                                                      |

Each runner stays quiet when it can't decide statically. Examples: computed Makefile targets (`$(BIN):`), templated Taskfile includes, Gradle composite builds, plugin goals (`mvn spring-boot:run`) and custom Composer or Cargo subcommands. `task` is a common word, so it is only checked in projects that use go-task or taskipy.

**npm, pnpm, yarn and bun in detail:**

- **Built-ins are ignored.** That covers built-in commands (`pnpm install`, `bun test`, `pnpm deploy`, …) and `--if-present`.
- **Target package:** the nearest `package.json`. Supported overrides: `pnpm --filter <sel>`/`-F`, `pnpm -r`, `pnpm -w`, `pnpm -C <dir>`, `npm -w <name|path>`, `npm -ws`, `npm --prefix`, `yarn workspace <name>`, `yarn workspaces foreach`, `yarn --cwd`, `bun --filter` and `bun --cwd`. Workspaces come from `pnpm-workspace.yaml` or `package.json#workspaces`.
- **Filter selectors:** exact names, unscoped names (`web` → `@acme/web`), name globs (`@acme/*`), paths (`./apps/web`, `{apps/*}`) and graph selectors (`web...`). Exclusions and git ranges are skipped.
- **Binary fallback:** `pnpm`, `yarn` and `bun` also run binaries, so `pnpm tsc` passes when a dependency provides `tsc`. `npm run` and `pnpm run` require a script.
- **Bun entry files:** `bun run tool.ts` and `bun tool.ts` also pass when the named file exists in the command's working directory.
- **Hints:** the help text says which other package defines the script, or lists the scripts that are available.

| Option          | Default | Description                                                                                                                                                                                                                              |
| --------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ignore`        | `[]`    | Glob patterns of script, target or task names to skip                                                                                                                                                                                    |
| `ignoreRunners` | `[]`    | Runners not to check, e.g. `["maven", "gradle"]`. Runner ids: `npm`, `pnpm`, `yarn`, `bun`, `deno`, `make`, `just`, `task`, `poetry`, `uv`, `pdm`, `rye`, `hatch`, `pipenv`, `poe`, `tox`, `nox`, `maven`, `gradle`, `composer`, `cargo` |

</details>

### `agentfile/no-wrong-package-manager`

Reports install commands of a package manager that the project doesn't use, such as `npm install` in a pnpm project. An agent that follows them creates a second lockfile.

<details>
<summary>Details</summary>

| Ecosystem  | Managers                        | The project's manager is named by                                                |
| ---------- | ------------------------------- | -------------------------------------------------------------------------------- |
| JavaScript | `npm`, `pnpm`, `yarn`, `bun`    | `packageManager` or `devEngines.packageManager` in `package.json`, or a lockfile |
| Python     | `uv`, `poetry`, `pdm`, `pipenv` | A lockfile (`uv.lock`, `poetry.lock`, `pdm.lock`, `Pipfile.lock`)                |

- **Which project:** the nearest directory that names a manager, from the command's working directory up to the project root. `cd dir && …` is followed as in [`agentfile/no-missing-script`](#agentfileno-missing-script), and so are flags like `npm --prefix dir`, `pnpm -C dir` and `uv --project dir`.
- **Checked commands:** those that install, add, remove, update, deduplicate or lock dependencies, including aliases (`npm i`, `npm ci`, `pnpm up`, `poetry lock`, …). `yarn` alone counts only in code blocks.
- **Never reported:** global installs (`npm install -g`, `yarn global add`, `pdm add -g`) and all other commands, such as `npm publish`, `npm view`, `npm run`, `npx`, `pip install`, `uv pip install`, `uv run` and `uv tool install`.
- **Unclear projects are skipped:** several managers named in the same directory (two kinds of lockfiles, or a `packageManager` field that disagrees with the lockfile) or an unknown manager. A git-ignored lockfile also makes the project unclear, because it exists only on one machine.
- **Managers are compared only within their ecosystem.** `npm install` is fine in a project that uses uv.
- **Warnings are not instructions:** an inline command is skipped when the text around it contains a negation or a contrast ("never run `npm install`", "instead of `npm install`"), or the right manager's install command. The text around it is its paragraph or table row, the sentence introducing its list or table, and the heading above. Commands in code blocks are always checked.

</details>

### `agentfile/no-broken-reference`

Checks relative Markdown links, images, reference definitions and inline HTML link targets.

<details>
<summary>Details and configuration options</summary>

- `#anchor` must match a heading in the same file, using GitHub-style slugs. Duplicate headings get `-1`, `-2` suffixes. Explicit `id`/`name` anchors also count.
- `other.md#anchor` must match a heading in the target Markdown file.
- Line fragments (`src/app.ts#L42`, `#L42-L50`, `#L42-50`, `#L10C5-L12C20`) must point at lines that exist in the target file. Line numbers start at 1, and a range must not end before it starts. GitHub renders Markdown files, so there `#L10` is checked as a heading anchor, unless the link opens the source view (`guide.md?plain=1#L10`, `?plain=1#L10` for the linted file). Directories, binary files, Git LFS pointers and git-ignored files (often generated) are not checked.
- Root-relative links (`/docs/x.md`) resolve against the project root, as on GitHub.
- External URLs (`https:`, `mailto:`, `//cdn…`) and git-ignored targets are skipped.

| Option         | Default | Description                                         |
| -------------- | ------- | --------------------------------------------------- |
| `checkAnchors` | `true`  | Check `#fragments` against headings                 |
| `checkLines`   | `true`  | Check `#L42` line fragments against the file length |
| `ignore`       | `[]`    | Glob patterns of link targets to skip               |

</details>

### `agentfile/no-agent-files-drift`

Checks that agent files in the same directory have the same effective content.

<details>
<summary>Details and configuration options</summary>

A file passes when it:

- is a symlink to another file in the group,
- has identical text (differences in BOM, line endings and trailing whitespace are ignored), or
- is a pointer whose only content is an import, e.g. `CLAUDE.md` containing `@AGENTS.md`. This is allowed by default (`allowImports`).

The first existing file in `files` order is canonical. Every other file is compared with it, and a mismatch is reported at its first differing line. `CLAUDE.local.md` is personal and is not part of the group.

| Option         | Default                                               | Description                                          |
| -------------- | ----------------------------------------------------- | ---------------------------------------------------- |
| `files`        | `["AGENTS.md", "AGENT.md", "CLAUDE.md", "GEMINI.md"]` | Files that must stay in sync, in order of precedence |
| `allowImports` | `true`                                                | Accept `@OTHER.md` pointer files                     |

</details>

### `agentfile/no-invalid-skill`

Checks Agent Skills directories for valid layout and `SKILL.md` frontmatter.

<details>
<summary>Details and configuration options</summary>

It looks for skills directories below the linted directories: `.claude/skills`, `.agents/skills`, `.github/skills`, `.codex/skills`, `.gemini/skills`, `.cursor/skills`, `.devin/skills`, `.windsurf/skills` and `.kiro/skills` at any depth. It also checks the `skills/` directory of every Claude Code plugin (a directory in the project with `.claude-plugin/plugin.json`). Git-ignored skills and skills matching `ignorePatterns` are skipped.

Skills directories are matched by their path relative to the project root (the Git root, or the linted directory outside Git), never by directories above it. In a repository whose root is a `.claude` directory, configure `"directories": ["skills"]`.

**Layout.** Each skill is a directory containing a file named exactly `SKILL.md`. Reported:

- a `deploy.md` with `name` and `description` frontmatter, or a `SKILL.md`, placed directly in the skills directory (it belongs in `deploy/SKILL.md`),
- `skill.md`, `Skills.md` and other spellings, which are not found on case-sensitive file systems,
- a skill directory with no `SKILL.md` but another Markdown file with skill metadata,
- broken symbolic links in the skills root or at `SKILL.md`. Symlinked skills roots and skill directories are followed, and so are skills roots up to three levels below a symlinked directory (such as `.claude -> ../shared/.claude`).

Grouping folders (`skills/review/security/SKILL.md`, supported by Codex, Cursor and OpenCode) are accepted, and the skills inside them are checked, also below a misnamed `skill.md`. Folders without Markdown files, such as shared scripts, are left alone.

**Frontmatter.** Always checked:

- It starts on the first line and is closed with `---`.
- It is valid YAML. Errors are reported at the failing line. The most common mistake is an unquoted `: ` inside a value (`description: Use when: …`). Claude Code tolerates this in `description`, but the stricter YAML parsers of other agents reject the whole frontmatter. `argument-hint: [file] [format]` fails the same way. Quote such values.
- It is a mapping without duplicate keys.
- Known fields have valid values. Booleans such as `disable-model-invocation` (`yes`/`no` are accepted, as in Claude Code), `context: fork`, `effort`, `shell`, `metadata` and `hooks` mappings, tool lists, a non-empty `description`, and `compatibility` of at most 500 characters.
- Unknown fields are allowed, since agents ignore them. They are only reported when they look like a misspelled known field (`descripton`, `allowed_tools`). Keys close to short fields (`models`, `content`) are left alone, as they are more likely custom fields than typos.

**Agent Skills specification** (`spec`, on by default). `name` and `description` are required. `name` has at most 64 lowercase letters, digits and hyphens, with no leading, trailing or double hyphen, and matches its directory. `description` has at most 1024 characters. Claude Code treats all fields as optional, but Codex, GitHub Copilot, Cursor and Gemini CLI need them. Set `spec: false` for skills that only Claude Code uses.

| Option        | Default     | Description                                                                            |
| ------------- | ----------- | -------------------------------------------------------------------------------------- |
| `directories` | (see above) | Glob patterns of skills directories, relative to the project root. Replaces the list   |
| `spec`        | `true`      | Enforce the Agent Skills specification (required fields, name format, lengths, naming) |

`overrides` apply per skill. For example, `"files": [".claude/skills/legacy/**"]` changes the rule for one skill. An override can match the skill file or the skills root; one that matches the skills root (`"files": ["custom"]`) applies its severity and all options to every skill in it.

</details>

### `agentfile/no-misnamed-agent-file`

Reports context files whose names differ from the expected names by case.

<details>
<summary>Details and configuration options</summary>

Agents look for `AGENTS.md`, `AGENT.md`, `CLAUDE.md`, `CLAUDE.local.md` and `GEMINI.md` by their exact name. On case-insensitive file systems (the macOS and Windows default), `agents.md` or `CLAUDE.MD` is found anyway, so the mistake goes unnoticed until a teammate or CI runs on Linux, where the file is silently ignored. This rule reports such files:

- A name that only differs in the case of its extension (`AGENTS.MD`, `CLAUDE.Md`) is reported anywhere.
- A name like `agents.md` or `Claude.md` is also common for documentation pages and prompts, so it is only reported where context files are expected: in the project root, next to a correctly named context file, in a package directory (one with `package.json`, `Cargo.toml`, `pyproject.toml`, `go.mod`, …) and, for `claude.md`, in `.claude/`. It is not reported when other Markdown pages with lowercase names (`index.md`, `guide.md`) sit next to it, as in a documentation folder. `README.md` and other uppercase names don't count as pages.

A file is never reported when the correctly named file exists next to it (possible on case-sensitive file systems) or when it matches the [`files`](#options) patterns, and git-ignored files are skipped unless named on the command line. A `SKILL.md` in the wrong case is reported by [`agentfile/no-invalid-skill`](#agentfileno-invalid-skill). Rename tracked files with `git mv`: on case-insensitive file systems, Git doesn't notice a plain rename that only changes case.

</details>

### `agentfile/no-claude-local-in-git`

Reports personal `CLAUDE.local.md` files that Git tracks or that lack a matching `.gitignore` pattern in the repository. Add `CLAUDE.local.md` to the repository's `.gitignore` so the pattern applies at every depth. A global ignore file or `.git/info/exclude` is local to your checkout or machine.

A file ignored only by `.git/info/exclude` or a global ignore file is still reported, with its own message: those excludes are not shared, so a teammate or a config change can commit it.

Git keeps tracking existing index entries after you add an ignore pattern. The help text shows the `git rm --cached` command that removes the file from the index and keeps your local copy. Index entries without a file in the working tree (deleted without `git rm`, or left out of a sparse checkout) are reported too. The rule runs only inside Git repositories and doesn't follow symlinked directories into other repositories.

### `agentfile/no-unnecessary-agent-files`

Off by default. Reports a `CLAUDE.md` that only mirrors the `AGENTS.md` in its directory.

<details>
<summary>Details and configuration options</summary>

Since v2.1.277, Claude Code reads `AGENTS.md` when there is no `CLAUDE.md`, so one `AGENTS.md` can serve all agents. A `CLAUDE.md` is considered a mirror when it:

- is a symlink to `AGENTS.md` (or the other way around, or both link to the same file),
- has the same content (differences in BOM, line endings and trailing whitespace are ignored), or
- only imports it (`@AGENTS.md`).

Claude Code skips `AGENTS.md` while a `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` exists in the directory where a session is launched or any parent directory. The rule checks that the suggested removals preserve instructions for sessions launched in the affected directories, including subdirectories that are not git-ignored. Apply related removals together. A `CLAUDE.md` outside the lint scope or excluded by configuration or suppression can still block the fallback. The rule never reports `CLAUDE.md` files in `.claude` directories, and it retains a `CLAUDE.md` that a symlink or an `@` import in any Markdown file of the project depends on.

The rule only looks inside the project (the Git repository), so it gives the same result on every machine. A `CLAUDE.md` in a directory above the repository, such as `~/Code/CLAUDE.md`, also keeps Claude Code from reading `AGENTS.md` in sessions launched below it.

Keep the `CLAUDE.md` if your team uses older Claude Code versions or sets "Project instructions"to `claude-md` in `/config`.

</details>

### `agentfile/keep-agents-file-up-to-date`

Off by default. Reports context files not changed in more than `warnIfNotUpdatedForDays`.

<details>
<summary>Details and configuration options</summary>

Agent instructions go stale as a project changes. Any change, even a small one, resets the timer: a commit in Git, otherwise any edit to the file.

```jsonc
"rules": {
  "agentfile/keep-agents-file-up-to-date": ["warn", { "warnIfNotUpdatedForDays": 30, "warnOnlyForFilesLongerThanChars": 20 }],
}
```

- The date is the committer date of the last commit that changed the file on the current branch (following first parents only, so a merge counts as the change). For a symlink, the target's history is used.
- Files without Git history (outside a Git repository, untracked, or when `git` is not installed) are judged by their modification time. This also covers Mercurial, SVN and other version control systems. Their checkouts write files with the checkout time, so a fresh checkout never warns, but a long-lived one warns about files nobody has edited. Modification times before 2023 are ignored: they come from tools that reset timestamps (the Nix store, npm packages, zip archives), not from edits.
- Files with staged or unstaged changes are skipped, including newly staged files.
- A file that differs from the committed version only in CRLF line endings counts as unchanged, whatever `core.autocrlf` is set to, unless `.gitattributes` marks it `-text`. Working-tree bytes are compared without running repository filters, so files transformed by a checkout filter or custom encoding may also be skipped.
- Git history checks use local objects. If history is unavailable in a partial clone, the file's modification time is used.
- In a shallow clone, every file looks freshly committed. In CI, check out the full history (`actions/checkout` with `fetch-depth: 0`).
- Unlike the other rules, the result depends on the current date.

| Option                            | Default | Description                                                                                   |
| --------------------------------- | ------- | --------------------------------------------------------------------------------------------- |
| `warnIfNotUpdatedForDays`         | `120`   | Report files not changed for more than this many days (a number or a string like `"30"`)      |
| `warnOnlyForFilesLongerThanChars` | `0`     | Skip files with at most this many characters (ignoring surrounding whitespace), e.g. pointers |

</details>

### `agentfile/limit-file-size`

Off by default. Reports context files longer than `maxChars` characters.

<details>
<summary>Details and configuration options</summary>

Some agents also enforce limits: Codex stops reading `AGENTS.md` files once their combined size reaches 32 KiB (`project_doc_max_bytes`), and Claude Code warns about a `CLAUDE.md` with more than 40,000 characters.

```jsonc
"rules": {
  "agentfile/limit-file-size": ["warn", { "maxChars": 10000 }],
}
```

- Characters are counted as they are displayed (Unicode grapheme clusters), not as bytes or UTF-16 code units: `é`, `日`, `👍🏽`, `🇦🇹` and `👨‍👩‍👧` count as one character each, whether a letter is precomposed or written with combining marks. A CRLF line break counts as one character, like LF, and a byte order mark doesn't count. Everything else counts, including whitespace, Markdown syntax, comments and frontmatter, since agents read them too.
- Characters are a model-independent stand-in for tokens. English text averages about 4 characters per token; Chinese, Japanese and Korean text uses more tokens per character, so consider a lower limit for such files.
- Each file is measured on its own: files it imports (`@path`) and context files in parent directories are not added.
- The problem is reported at the first character past the limit. Use [`overrides`](#configuration) to allow more characters in specific files.

| Option     | Default | Description                                                                         |
| ---------- | ------- | ----------------------------------------------------------------------------------- |
| `maxChars` | `20000` | Report files with more characters than this (an integer or a string like `"20000"`) |

The default is about 5,000 tokens of English text. It leaves room for the `AGENTS.md` files of parent directories within Codex's 32 KiB.

</details>

## Programmatic API

```ts
import { format, lint } from "agentfile-linter/src/index.ts";

const result = await lint({ cwd: "/path/to/repo", ruleFlags: [{ severity: "warn", target: "all" }] });
console.log(format(result, "stylish", { cwd: "/path/to/repo", color: false }));
```

## Development

```sh
bun test            # all tests (co-located *.test.ts files plus test/ integration tests)
bun run typecheck   # tsc --noEmit
bun run lint        # oxlint (type-aware), `lint:fix` to autofix
bun run fmt         # oxfmt, `fmt:check` to verify
bun run check       # everything above plus tests and self-lint
bun run schema      # regenerate configuration_schema.json after changing rule options
bun run lint:self   # lint this repository's own AGENTS.md
```

Run the CLI from source with `bun run src/cli.ts .`. To build standalone executables with [Bun](https://bun.sh):

```sh
bun install
bun run build      # dist/agentfile-linter for the current platform
bun run build:all  # dist/agentfile-linter-<os>-<arch> for every supported target
```

Imports outside the current directory use the `package.json` subpath imports `#src/*` and `#test/*`, e.g. `import { lint } from "#src/linter.ts"`.

### Publishing to npm

Run `bun publish` from the repository root after setting the version in `package.json` and installing dependencies. The repository's `.npmrc` enables lifecycle scripts so `prepack` can cleanly rebuild the npm outputs and verify the CLI version before packing.

To make a release candidate available under both `latest` and `rc`, publish with `latest` and add `rc` to the same version.

```sh
bun publish --tag latest --dry-run
bun publish --tag latest
npm dist-tag add "agentfile-linter@$(node -p 'require("./package.json").version')" rc
```
