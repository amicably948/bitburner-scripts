/**
 * Root module: scans the whole network, opens ports with whatever crackers you own, nukes everything
 * it can, and publishes a server table (PORT.SERVERS) the other modules use instead of scanning.
 *
 * Also tells you, before SF4, what to buy or backdoor by hand.
 * Standalone: `run modules/root.js` does one pass. Requirements: none. RAM ≈ 2.9 GB.
 */
import { PORT, peekJson, publish, report } from "/lib/bus.js";
import { getConfig } from "/lib/config.js";
import { hasSingularity } from "/lib/registry.js";

/** @typedef {import("/lib/bus.js").ActionNeeded} ActionNeeded */
/** @typedef {import("/lib/bus.js").Facts} Facts */
/** @typedef {import("/lib/bus.js").ServerInfo} ServerInfo */
/** @typedef {import("/lib/bus.js").ServerTable} ServerTable */

const NAME = "root";

/** @type {[string, (ns: NS, h: string) => boolean, number][]} */
const CRACKERS = [
  ["BruteSSH.exe", (ns, h) => ns.brutessh(h), 500e3],
  ["FTPCrack.exe", (ns, h) => ns.ftpcrack(h), 1.5e6],
  ["relaySMTP.exe", (ns, h) => ns.relaysmtp(h), 5e6],
  ["HTTPWorm.exe", (ns, h) => ns.httpworm(h), 30e6],
  ["SQLInject.exe", (ns, h) => ns.sqlinject(h), 250e6],
];

/** Servers whose backdoor gets you a faction invite (or wins the BitNode). */
/** @type {Record<string, string>} */
const BACKDOOR_TARGETS = {
  CSEC: "CyberSec",
  "avmnite-02h": "NiteSec",
  "I.I.I.I": "The Black Hand",
  run4theh111z: "BitRunners",
  fulcrumassets: "Fulcrum Secret Technologies",
  w0r1d_d43m0n: "destroys the BitNode",
};

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const cfg = getConfig(ns);

  const owns = CRACKERS.filter(([p]) => ns.fileExists(p, "home"));
  const level = ns.getHackingLevel();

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

  // Manual-step advice (until Singularity can do these for us).
  /** @type {ActionNeeded[]} */
  const actions = [];
  /** @type {Facts | null} */
  const facts = peekJson(ns, PORT.FACTS);
  const sing = facts ? hasSingularity(facts) : false;
  if (!sing) {
    const money = ns.getServerMoneyAvailable("home");
    const missing = CRACKERS.filter(([p]) => !ns.fileExists(p, "home"));
    if (missing.length && !ns.hasTorRouter() && money >= 200e3 + missing[0][2]) {
      actions.push({
        id: "buy-tor",
        text: "Buy the TOR router ($200k) at a tech store (City → Alpha Enterprises in Sector-12), then type `buy -l` in the terminal to see programs.",
      });
    }
    if (ns.hasTorRouter()) {
      for (const [prog, , cost] of missing) {
        if (money >= cost) actions.push({ id: `buy-${prog}`, text: `Type \`buy ${prog}\` in the terminal ($${ns.format.number(cost)}).` });
      }
    }
    for (const s of servers) {
      const why = BACKDOOR_TARGETS[s.host];
      if (!why || !s.root || level < s.reqHack) continue;
      actions.push({
        id: `backdoor-${s.host}`,
        text: `Backdoor ${s.host} (${why}) if you haven't: paste  home; ${s.path.map((h) => `connect ${h}`).join("; ")}; backdoor`,
      });
    }
  }

  const rooted = servers.filter((s) => s.root && !s.owned).length;
  const total = servers.filter((s) => !s.owned).length;
  const msg = `${rooted}/${total} servers rooted (+${newlyRooted}), ${owns.length}/5 crackers`;
  report(ns, NAME, "done", msg, actions);
  if (!ns.args.includes("--managed")) {
    ns.tprint(msg);
    for (const a of actions) ns.tprint(`ACTION NEEDED: ${a.text}`);
  }
}
