import type { Code, InlineCode } from "mdast";

import { documentedCommands } from "#src/commands.ts";
import { Glob } from "#src/glob.ts";
import { checkCommand, RUNNER_IDS } from "#src/runners/index.ts";
import type { Rule } from "#src/types.ts";

export interface NoMissingScriptOptions {
  /** Glob patterns of script / target / task names that are never reported. */
  ignore: string[];
  /** Task runners (by id) whose commands are not checked. */
  ignoreRunners: string[];
}

export const noMissingScript: Rule<[NoMissingScriptOptions]> = {
  meta: {
    docs: {
      description:
        "Documented scripts and tasks (npm/pnpm/yarn/bun/deno, make, just, task, poetry/uv/pdm/hatch/tox/nox, maven, gradle, composer, cargo) must exist",
      recommended: true,
      category: "correctness",
    },
    schema: [
      {
        type: "object",
        properties: {
          ignore: {
            type: "array",
            items: { type: "string" },
            description: "Glob patterns of script, target or task names to skip.",
          },
          ignoreRunners: {
            type: "array",
            items: { type: "string", enum: RUNNER_IDS },
            description: "Task runners whose commands are not checked.",
          },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ ignore: [], ignoreRunners: [] }],
  },
  create(context) {
    const { project, report } = context;
    const [options] = context.options;
    const ignoreGlobs = options.ignore.map((p) => new Glob(p));
    const ignoredRunners = new Set(options.ignoreRunners);

    const checkCode = (node: InlineCode | Code) => {
      for (const { args, cwd, locate } of documentedCommands(node, context)) {
        const problems = checkCommand(args, cwd, project, (runner) => !ignoredRunners.has(runner.id)) ?? [];
        for (const problem of problems) {
          if (problem.name && ignoreGlobs.some((g) => g.match(problem.name as string))) continue;
          report({ message: problem.message, help: problem.help, loc: locate(problem.token) });
        }
      }
    };
    return { inlineCode: checkCode, code: checkCode };
  },
};
