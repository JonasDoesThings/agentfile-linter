import { dirname } from "node:path";

import type { Code, InlineCode } from "mdast";

import { computeLineStarts, offsetToPosition } from "./markdown.ts";
import {
  codeBlockCommandLines,
  isShellLang,
  splitSegments,
  stripCommandPrefix,
  type Token,
  tokenEndOffset,
  tokenize,
} from "./shell.ts";
import type { SourceCode } from "./source-code.ts";
import type { RuleContext, SourceLocation } from "./types.ts";

/** A simple command documented in inline code or a shell code block. */
export interface DocumentedCommand {
  /** The command as written. */
  text: string;
  /** The words of the command, without prefixes like `sudo` or `FOO=bar`. */
  args: Token[];
  /** Absolute path of the directory the command runs in. */
  cwd: string;
  /** The source range from the start of `first` to the end of `last`. */
  locate: (first: Token, last?: Token) => SourceLocation;
}

interface CommandLine {
  text: string;
  offsetAt(offset: number): number;
}

/** Map Markdown code lines past any prefixes removed by the parser. */
function codeSourceOffsets(
  value: string,
  file: SourceCode,
  startLine: number,
  startOffset: number,
  endOffset: number,
): number[] {
  return value.split(/\r?\n/).map((line, index) => {
    const lineStart = index === 0 ? startOffset : (file.lineStartIndices[startLine - 1 + index] ?? startOffset);
    const nextLine = file.lineStartIndices[startLine + index] ?? endOffset;
    const raw = file.text.slice(lineStart, Math.min(nextLine, endOffset)).replace(/\r?\n$/, "");
    const prefix = raw.endsWith(line) ? raw.length - line.length : Math.max(0, raw.indexOf(line));
    return lineStart + prefix;
  });
}

function commandLines(node: InlineCode | Code, file: SourceCode): CommandLine[] {
  const startLine = node.position?.start.line ?? 1;
  const startOffset = node.position?.start.offset ?? 0;
  const endOffset = node.position?.end.offset ?? file.text.length;
  if (node.type === "inlineCode") {
    const fenceLength = /^`+/.exec(file.text.slice(startOffset, endOffset))?.[0].length ?? 0;
    const source = codeSourceOffsets(node.value, file, startLine, startOffset + fenceLength, endOffset - fenceLength);
    const lineStarts = computeLineStarts(node.value);
    return [
      {
        text: node.value,
        offsetAt(offset) {
          const { line, column } = offsetToPosition(lineStarts, offset);
          return (source[line - 1] ?? startOffset) + column - 1;
        },
      },
    ];
  }
  const fenced = /^\s*(?:```|~~~)/.test(file.text.slice(startOffset, startOffset + 64));
  const source = codeSourceOffsets(
    node.value,
    file,
    startLine + (fenced ? 1 : 0),
    fenced ? (file.lineStartIndices[startLine] ?? startOffset) : startOffset,
    endOffset,
  );
  return codeBlockCommandLines(node.value, node.lang).map(({ text, parts }) => ({
    text,
    offsetAt(offset) {
      const part = parts.findLast((p) => p.offset <= offset);
      return part ? (source[part.lineIndex] ?? startOffset) + part.column + offset - part.offset : startOffset;
    },
  }));
}

/**
 * The commands in a code node whose working directory is known. Yields nothing for code blocks in
 * languages other than shell.
 */
export function* documentedCommands(
  node: InlineCode | Code,
  { filename, sourceCode, project }: Pick<RuleContext, "filename" | "sourceCode" | "project">,
): Generator<DocumentedCommand> {
  if (node.type === "code" && !isShellLang(node.lang)) return;
  // `cd` persists across the lines of one code block, like in a shell session.
  let cwd: string | null = dirname(filename);
  const subshellCwds: (string | null)[] = [];
  const isolatesCwd = node.type === "inlineCode" || !/^(?:cmd|bat|batch)$/i.test(node.lang ?? "");
  const pipelineTailSharesCwd =
    node.type === "code" && /^(?:zsh|ps1|powershell|pwsh|nu|nushell)$/i.test(node.lang ?? "");
  let followsPipe = false;
  for (const line of commandLines(node, sourceCode)) {
    for (const segment of splitSegments(line.text, subshellCwds.length)) {
      const isolatedByPipe = segment.pipeToNext || (followsPipe && !pipelineTailSharesCwd);
      followsPipe = segment.pipeToNext ?? false;
      if (segment.subshell === "open") {
        subshellCwds.push(cwd);
        continue;
      }
      if (segment.subshell === "close") {
        const outerCwd = subshellCwds.pop();
        if (isolatesCwd && outerCwd !== undefined) cwd = outerCwd;
        continue;
      }
      const tokens = tokenize(segment.text);
      if (!tokens) continue;
      const args = stripCommandPrefix(tokens);
      const command = args[0]?.value;
      if (command === "cd" || command === "pushd") {
        if (isolatedByPipe) continue;
        const target = args[1]?.value;
        if (!cwd || !target || /^[~$-]/.test(target)) {
          cwd = null;
        } else {
          const next = project.resolveExisting(cwd, target, "dir");
          cwd = project.isDirectory(next) ? next : null;
        }
        continue;
      }
      if (command === "popd") {
        if (!isolatedByPipe) cwd = null;
        continue;
      }
      if (!cwd) continue;
      // In prose, a lone tool name ("we use `make`") is a mention, not an invocation.
      if (node.type === "inlineCode" && args.length < 2) continue;
      yield {
        text: segment.text,
        args,
        cwd,
        locate: (first, last = first) => {
          const start = line.offsetAt(segment.offset + first.offset);
          const end = line.offsetAt(segment.offset + tokenEndOffset(last));
          return { start: sourceCode.getLocFromIndex(start), end: sourceCode.getLocFromIndex(end) };
        },
      };
    }
  }
}
