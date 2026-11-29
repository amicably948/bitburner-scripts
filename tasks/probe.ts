/**
 * One-shot: records BitNode and Source-File levels to /data/reset.json.
 * Kept out of the orchestrator because getResetInfo costs 1 GB and the answer only changes on a reset.
 */
import type { NS } from "@ns";
import { RESET_FILE, writeJson, type ResetFacts } from "/lib/bus.ts";

export async function main(ns: NS): Promise<void> {
  const r = ns.getResetInfo();
  const sf: Record<number, number> = {};
  for (const [n, lvl] of r.ownedSF) sf[n] = lvl;
  const out: ResetFacts = { bitnode: r.currentNode, sf, lastAugReset: r.lastAugReset, lastNodeReset: r.lastNodeReset };
  writeJson(ns, RESET_FILE, out);
}
