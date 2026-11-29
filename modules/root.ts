/**
 * Root module: scans the whole network, opens ports with whatever crackers you own, nukes everything
 * it can, and publishes a server table (PORT.SERVERS) the other modules use instead of scanning.
 *
 * Also tells you, before SF4, what to buy or backdoor by hand.
 * Standalone: `run modules/root.ts` does one pass. Requirements: none. RAM ≈ 2.9 GB.
 */
import type { NS } from "@ns";
import { PORT, peekJson, publish, report, type ActionNeeded, type Facts, type ServerInfo, type ServerTable } from "/lib/bus.ts";
import { getConfig } from "/lib/config.ts";
import { hasSingularity } from "/lib/registry.ts";

const NAME = "root";

const CRACKERS: [string, (ns: NS, h: string) => boolean, number][] = [
  ["BruteSSH.exe", (ns, h) => ns.brutessh(h), 500e3],
  ["FTPCrack.exe", (ns, h) => ns.ftpcrack(h), 1.5e6],
  ["relaySMTP.exe", (ns, h) => ns.relaysmtp(h), 5e6],
  ["HTTPWorm.exe", (ns, h) => ns.httpworm(h), 30e6],
  ["SQLInject.exe", (ns, h) => ns.sqlinject(h), 250e6],
];

/** Servers whose backdoor gets you a faction invite (or wins the BitNode). */
const BACKDOOR_TARGETS: Record<string, string> = {
  CSEC: "CyberSec",
  "avmnite-02h": "NiteSec",
  "I.I.I.I": "The Black Hand",
  run4theh111z: "BitRunners",
  fulcrumassets: "Fulcrum Secret Technologies",
  w0r1d_d43m0n: "destroys the BitNode",
};

export async function main(ns: NS): Promise<void> {
  ns.disableLog("ALL");
  const cfg = getConfig(ns);

  const owns = CRACKERS.filter(([p]) => ns.fileExists(p, "home"));
  const level = ns.getHackingLevel();

  // Breadth-first scan, remembering the path to each host.
  const paths = new Map<string, string[]>([["home", []]]);
  const queue = ["home"];
  while (queue.length) {
    const cur = queue.shift() as string;
    for (const next of ns.scan(cur)) {
      if (paths.has(next)) continue;
      paths.set(next, [...(paths.get(cur) as string[]), next]);
      queue.push(next);
    }
  }

  const servers: ServerInfo[] = [];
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
  const table: ServerTable = { t: Date.now(), servers };
  publish(ns, PORT.SERVERS, table);

  // Manual-step advice (until Singularity can do these for us).
  const actions: ActionNeeded[] = [];
  const facts = peekJson<Facts>(ns, PORT.FACTS);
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
