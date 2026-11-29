// Bundles two pieces of the game's own v3.0.1 source so we can check our scripts offline:
//   game-contracts.mjs  contract generators + answer checkers (used by contracts.mjs)
//   game-ram.mjs        the script RAM calculator (used by ram.mjs)
// Usage: node build.mjs <path to a bitburner-src checkout at tag v3.0.1>
import * as esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const src = path.resolve(process.argv[2] ?? "bitburner-src", "src");
const common = { bundle: true, platform: "node", format: "esm", logLevel: "error", nodePaths: [path.join(here, "node_modules")] };
const entry = (file, name) => ({ contents: `export { ${name} } from ${JSON.stringify(path.join(src, file))};`, resolveDir: here, loader: "ts" });
const stub = (f) => path.join(here, "stubs", f);

await esbuild.build({
  ...common,
  stdin: entry("CodingContract/ContractTypes.ts", "CodingContractTypes"),
  outfile: path.join(here, "game-contracts.mjs"),
  alias: { "@enums": path.join(src, "CodingContract/Enums.ts"), "@nsdefs": stub("nsdefs.ts") },
  plugins: [{ name: "stub", setup: (b) => b.onResolve({ filter: /exceptionAlert$/ }, () => ({ path: stub("exceptionAlert.ts") })) }],
});
await esbuild.build({
  ...common,
  stdin: entry("Script/RamCalculations.ts", "calculateRamUsage"),
  outfile: path.join(here, "game-ram.mjs"),
  alias: { "@player": stub("player.ts"), "@swc/wasm-web": stub("swc.ts"), "@enums": path.join(src, "Enums.ts"), "@nsdefs": stub("nsdefs.ts") },
});
console.log("Built game-contracts.mjs and game-ram.mjs");
