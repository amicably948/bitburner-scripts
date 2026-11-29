/**
 * One-shot: records BitNode and Source-File levels to /data/reset.json.
 * Kept out of the orchestrator because getResetInfo costs 1 GB and the answer only changes on a reset.
 */
import { RESET_FILE, writeJson } from "/lib/bus.js";

/** @param {NS} ns */
export async function main(ns) {
  const r = ns.getResetInfo();
  /** @type {Record<number, number>} */
  const sf = {};
  for (const [n, lvl] of r.ownedSF) sf[n] = lvl;
  /** @type {import("/lib/bus.js").ResetFacts} */
  const out = { bitnode: r.currentNode, sf, lastAugReset: r.lastAugReset, lastNodeReset: r.lastNodeReset };
  writeJson(ns, RESET_FILE, out);
}
