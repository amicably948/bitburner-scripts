/**
 * Shows what each module is doing and any ACTION NEEDED items.   run status.ts
 * RAM: 1.6 GB. Reads /data/status.json, which the orchestrator writes.
 */
import type { NS } from "@ns";
import { FILES, readJson, type StatusMsg } from "/lib/bus.ts";

export async function main(ns: NS): Promise<void> {
  const status = readJson<Record<string, StatusMsg>>(ns, FILES.status);
  if (!status) {
    ns.tprint("No status yet. Is the orchestrator running? (run start.ts)");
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
