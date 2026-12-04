import { readFileSync, rmSync, writeFileSync } from "node:fs";

import pkg from "#package.json" with { type: "json" };

// dist also contains standalone executables. Clean the outputs that npm ships.
rmSync("dist/cli.js", { force: true });
rmSync("dist/types", { recursive: true, force: true });

// The types for plugin authors: the declarations of `src/plugin-types.ts` and the files it imports.
const tsc = Bun.spawnSync(["bun", "x", "--no-install", "tsc", "-p", "tsconfig.types.json"], {
  stdout: "inherit",
  stderr: "inherit",
});
if (tsc.exitCode !== 0) throw new Error("Emitting type declarations failed");
// The declarations import each other with `.ts` extensions, which only newer TypeScript versions resolve.
for (const path of new Bun.Glob("dist/types/**/*.d.ts").scanSync()) {
  writeFileSync(path, readFileSync(path, "utf8").replaceAll(/(["']\.{1,2}\/[^"']*)\.ts(["'])/g, "$1.js$2"));
}

const bundle = await Bun.build({
  entrypoints: ["src/cli.ts"],
  target: "node",
  external: Object.keys(pkg.dependencies),
  // The npm bundle is invoked through the bin entry in package.json.
  define: { "import.meta.main": "true" },
  outdir: "dist",
  naming: "cli.js",
});
if (!bundle.success) throw new AggregateError(bundle.logs, "Bundling the npm CLI failed");

const version = Bun.spawnSync(["node", pkg.bin["agentfile-linter"], "--version"], { stderr: "inherit" });
const expected = `${pkg.name} ${pkg.version}`;
const actual = version.stdout.toString().trim();
if (version.exitCode !== 0 || actual !== expected) {
  throw new Error(`Bundled CLI printed ${JSON.stringify(actual)} for --version, expected ${JSON.stringify(expected)}`);
}
