/**
 * Shows what each module is doing and any ACTION NEEDED items.   run status.js
 * RAM: 1.6 GB. Reads /data/status.json, which the orchestrator writes.
 */
import { FILES, readJson } from "/lib/bus.js";

/** @typedef {import("/lib/bus.js").StatusMsg} StatusMsg */

/** @param {NS} ns */
export async function main(ns) {
  /** @type {Record<string, StatusMsg> | null} */
  const status = readJson(ns, FILES.status);
  if (!status) {
    ns.tprint("No status yet. Is the orchestrator running? (run start.js)");
    return;
  }
  const rows = Object.values(status).sort((a, b) => a.name.localeCompare(b.name));
  const lines = ["", "Module      State    Age     Message"];
  for (const s of rows) {
    const age = ns.format.time(Date.now() - s.t).replace(/ seconds?/, "s");
    lines.push(`${s.name.padEnd(11)} ${s.state.padEnd(8)} ${age.padEnd(7)} ${s.msg}`);
  }
  const actions = rows.flatMap((s) => (s.actions ?? []).map((a) => `  - [${s.name}] ${a.text}`));
  if (actions.length) lines.push("", "ACTION NEEDED:", ...actions);
  ns.tprint(lines.join("\n"));
}
