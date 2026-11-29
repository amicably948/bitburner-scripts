// RAM cost of every script, from the game's own v3.0.1 calculator (base costs, no SF4 discount).
//   node tools/offline/ram.mjs            table
//   node tools/offline/ram.mjs --entries  also list what each script pays for
//   node tools/offline/ram.mjs --check    fail if the 8 GB start-up budget is exceeded
import { calculateRamUsage } from "./game-ram.mjs";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const files = readFileSync(path.join(repo, "manifest.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
const scripts = new Map(files.map((f) => [f, { filename: f, server: "home", code: readFileSync(path.join(repo, f), "utf8") }]));
const cost = {};
let errors = 0;
for (const f of files) {
  if (f.startsWith("lib/")) continue;
  const r = calculateRamUsage(scripts.get(f).code, f, "home", scripts);
  if (r.cost === undefined) {
    errors++;
    console.log(`ERROR      ${f}: ${r.errorCode} ${r.errorMessage ?? ""}`);
    continue;
  }
  cost[f] = r.cost;
  console.log(`${r.cost.toFixed(2).padStart(6)} GB  ${f}`);
  if (process.argv.includes("--entries")) console.log("           " + r.entries.filter((e) => e.cost > 0).map((e) => `${e.name}=${e.cost}`).join(" "));
}

if (process.argv.includes("--check")) {
  // On a fresh save home has 8 GB and nothing else is rooted: these must fit together.
  const budgets = [
    ["orchestrator + probe", ["start.js", "tasks/probe.js"]],
    ["orchestrator + root", ["start.js", "modules/root.js"]],
    ["orchestrator + git-pull", ["start.js", "git-pull.js"]],
    ["orchestrator + kill-all-scripts", ["start.js", "kill-all-scripts.js"]],
  ];
  for (const [label, parts] of budgets) {
    const total = parts.reduce((n, f) => n + (cost[f] ?? Infinity), 0);
    const ok = total <= 8;
    if (!ok) errors++;
    console.log(`${ok ? "ok  " : "FAIL"} ${label}: ${total.toFixed(2)} GB of 8 GB`);
  }
}
if (errors) process.exit(1);
