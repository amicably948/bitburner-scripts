/**
 * Hacknet nodes. Each pass buys the upgrade (or new node) that pays for itself fastest, as long as it
 * pays back within config.hacknet.maxPaybackHours and fits the budget.
 *
 * Gains use the game's production formula (level × 1.035^(ram-1) × (cores+5)/6), applied as a ratio to
 * each node's current production, so no Formulas.exe is needed.
 * Hacknet *servers* (BN9 / SF9) produce hashes instead; they are not handled yet (see TODO.md).
 *
 * Every hacknet function costs 0.5 GB in v3, so this script is ≈ 7.3 GB; runs on any host.
 * Requirements: none. Standalone: `run modules/hacknet.ts`.
 */
import type { NS } from "@ns";
import { report, spendable } from "/lib/bus.ts";
import { getConfig } from "/lib/config.ts";

const NAME = "hacknet";
const MAX_BUYS_PER_PASS = 25;

interface Option {
  what: string;
  cost: number;
  gain: number;
  buy: () => boolean;
}

export async function main(ns: NS): Promise<void> {
  ns.disableLog("ALL");
  const cfg = getConfig(ns).hacknet;
  const hn = ns.hacknet;
  if (hn.numNodes() > 0 && hn.getNodeStats(0).hashCapacity !== undefined) {
    report(ns, NAME, "blocked", "hacknet servers (hashes) are not supported yet");
    return;
  }
  const maxPayback = cfg.maxPaybackHours * 3600;
  let bought = 0;
  let spent = 0;

  for (let i = 0; i < MAX_BUYS_PER_PASS; i++) {
    const budget = spendable(ns.getServerMoneyAvailable("home"), cfg.spendFraction, ns);
    const opts: Option[] = [];
    const n = hn.numNodes();
    let unit = 1.5 * ns.getHacknetMultipliers().production; // $/s of a fresh node (best guess before owning one)
    for (let j = 0; j < n; j++) {
      const s = hn.getNodeStats(j);
      const base = s.level * Math.pow(1.035, s.ram - 1) * ((s.cores + 5) / 6);
      if (s.production > 0) unit = s.production / base; // measured, so it includes BitNode multipliers
      const p = s.production;
      opts.push({ what: `node ${j} level`, cost: hn.getLevelUpgradeCost(j, 1), gain: p / s.level, buy: () => hn.upgradeLevel(j, 1) });
      opts.push({ what: `node ${j} ram`, cost: hn.getRamUpgradeCost(j, 1), gain: p * (Math.pow(1.035, s.ram) - 1), buy: () => hn.upgradeRam(j, 1) });
      opts.push({ what: `node ${j} core`, cost: hn.getCoreUpgradeCost(j, 1), gain: p / (s.cores + 5), buy: () => hn.upgradeCore(j, 1) });
    }
    if (n < hn.maxNumNodes()) {
      opts.push({ what: "new node", cost: hn.getPurchaseNodeCost(), gain: unit, buy: () => hn.purchaseNode() >= 0 });
    }
    const best = opts
      .filter((o) => Number.isFinite(o.cost) && o.gain > 0 && o.cost / o.gain <= maxPayback)
      .sort((a, b) => a.cost / a.gain - b.cost / b.gain)[0];
    if (!best || best.cost > budget || !best.buy()) break;
    bought++;
    spent += best.cost;
  }

  let prod = 0;
  for (let j = 0; j < hn.numNodes(); j++) prod += hn.getNodeStats(j).production;
  const msg = `${hn.numNodes()} nodes, $${ns.format.number(prod)}/s${bought ? `; ${bought} buys for $${ns.format.number(spent)}` : ""}`;
  report(ns, NAME, "idle", msg);
  if (!ns.args.includes("--managed")) ns.tprint(msg);
}
