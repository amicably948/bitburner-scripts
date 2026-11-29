/**
 * Root module: scans the whole network, opens ports with whatever crackers you own, nukes everything
 * it can, and publishes a server table (PORT.SERVERS) the other modules use instead of scanning.
 *
 * (What you have to buy or backdoor by hand is the advisor's job: modules/advisor.js.)
 * Standalone: `run modules/root.js` does one pass. Requirements: none. RAM ≈ 2.9 GB.
 */
import { PORT, publish, report } from "/lib/bus.js";
import { getConfig } from "/lib/config.js";

/** @typedef {import("/lib/bus.js").ServerInfo} ServerInfo */
/** @typedef {import("/lib/bus.js").ServerTable} ServerTable */

const NAME = "root";

/** @type {[string, (ns: NS, h: string) => boolean][]} */
const CRACKERS = [
  ["BruteSSH.exe", (ns, h) => ns.brutessh(h)],
  ["FTPCrack.exe", (ns, h) => ns.ftpcrack(h)],
  ["relaySMTP.exe", (ns, h) => ns.relaysmtp(h)],
  ["HTTPWorm.exe", (ns, h) => ns.httpworm(h)],
  ["SQLInject.exe", (ns, h) => ns.sqlinject(h)],
];

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const cfg = getConfig(ns);

  const owns = CRACKERS.filter(([p]) => ns.fileExists(p, "home"));
  
  // Breadth-first scan, remembering the path to each host.
  /** @type {Map<string, string[]>} */
  const paths = new Map([["home", []]]);
  const queue = ["home"];
  while (queue.length) {
    const cur = /** @type {string} */ (queue.shift());
    for (const next of ns.scan(cur)) {
      if (paths.has(next)) continue;
      paths.set(next, [.../** @type {string[]} */ (paths.get(cur)), next]);
      queue.push(next);
    }
  }

  /** @type {ServerInfo[]} */
  const servers = [];
  let newlyRooted = 0;
  for (const [host, path] of paths) {
    const isOwned = host === "home" || host.startsWith(cfg.cloud.namePrefix) || host.startsWith("hacknet-");
    let root = ns.hasRootAccess(host);
    const ports = ns.getServerNumPortsRequired(host);
    if (!root && ports <= owns.length) {
      for (const [, crack] of owns) crack(ns, host);
      root = ns.nuke(host); // v3: returns false instead of throwing
      if (root) newlyRooted++;
    }
    servers.push({
      host,
      root,
      maxRam: ns.getServerMaxRam(host),
      maxMoney: isOwned ? 0 : ns.getServerMaxMoney(host),
      minSec: ns.getServerMinSecurityLevel(host),
      reqHack: ns.getServerRequiredHackingLevel(host),
      ports,
      owned: isOwned,
      path,
      contracts: ns.ls(host, ".cct"),
    });
  }
  /** @type {ServerTable} */
  const table = { t: Date.now(), servers };
  publish(ns, PORT.SERVERS, table);

  const rooted = servers.filter((s) => s.root && !s.owned).length;
  const total = servers.filter((s) => !s.owned).length;
  const msg = `${rooted}/${total} servers rooted (+${newlyRooted}), ${owns.length}/5 crackers`;
  report(ns, NAME, "done", msg);
  if (!ns.args.includes("--managed")) ns.tprint(msg);
}
