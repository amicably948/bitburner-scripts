/**
 * Cloud servers (v3: ns.cloud.*). Each pass: buy the biggest server the budget allows until you have
 * the maximum number, then double the RAM of the smallest one whenever affordable.
 * New servers are picked up by modules/root.js on its next pass and used for hack workers.
 *
 * Budget: config.cloud.spendFraction of (cash - plan.moneyReserve).
 * Requirements: none (just money). RAM ≈ 5.8 GB; runs on any host. Standalone: `run modules/cloud.js`.
 */
import { report, spendable } from "/lib/bus.js";
import { getConfig } from "/lib/config.js";

const NAME = "cloud";
const MAX_ACTIONS_PER_PASS = 10;

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const cfg = getConfig(ns).cloud;
  const limit = ns.cloud.getServerLimit();
  const maxRam = ns.cloud.getRamLimit();
  if (limit === 0) {
    report(ns, NAME, "blocked", "cloud servers are disabled in this BitNode");
    return;
  }
  /** @type {string[]} */
  const did = [];

  for (let i = 0; i < MAX_ACTIONS_PER_PASS; i++) {
    const budget = spendable(ns.getServerMoneyAvailable("home"), cfg.spendFraction, ns);
    const names = ns.cloud.getServerNames();

    if (names.length < limit) {
      const ram = biggestAffordable(cfg.minRam, maxRam, (r) => ns.cloud.getServerCost(r), budget);
      if (!ram) break;
      const host = ns.cloud.purchaseServer(freeName(names, cfg.namePrefix), ram);
      if (!host) break;
      did.push(`bought ${host} (${ns.format.ram(ram)})`);
      continue;
    }

    // All slots used: upgrade the smallest server.
    const smallest = names.reduce((a, b) => (ns.getServerMaxRam(b) < ns.getServerMaxRam(a) ? b : a));
    const cur = ns.getServerMaxRam(smallest);
    if (cur >= maxRam) break;
    const ram = biggestAffordable(cur * 2, maxRam, (r) => ns.cloud.getServerUpgradeCost(smallest, r), budget);
    if (!ram || !ns.cloud.upgradeServer(smallest, ram)) break;
    did.push(`upgraded ${smallest} to ${ns.format.ram(ram)}`);
  }

  const names = ns.cloud.getServerNames();
  const total = names.reduce((n, h) => n + ns.getServerMaxRam(h), 0);
  const allMax = names.length === limit && names.every((h) => ns.getServerMaxRam(h) >= maxRam);
  const msg = `${names.length}/${limit} servers, ${ns.format.ram(total)} total${did.length ? "; " + did.join(", ") : ""}`;
  report(ns, NAME, allMax ? "done" : "idle", msg);
  if (!ns.args.includes("--managed")) ns.tprint(msg);
}

/**
 * Largest power-of-two RAM in [min, max] whose cost fits the budget, or 0.
 * @param {number} min @param {number} max @param {(ram: number) => number} cost @param {number} budget
 */
export function biggestAffordable(min, max, cost, budget) {
  let best = 0;
  for (let r = min; r <= max; r *= 2) {
    if (cost(r) <= budget) best = r;
    else break;
  }
  return best;
}

/** @param {string[]} existing @param {string} prefix @returns {string} */
function freeName(existing, prefix) {
  for (let i = 0; ; i++) if (!existing.includes(prefix + i)) return prefix + i;
}
