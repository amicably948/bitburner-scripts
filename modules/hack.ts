/**
 * Hack manager (early game): picks the best target it can hack and runs waves of
 * weaken / grow / hack workers on every rooted server's free RAM.
 *
 *  - security above minimum  -> weaken wave
 *  - money below 90% of max  -> grow + weaken wave
 *  - otherwise               -> hack + grow + weaken wave (landing in that order)
 *
 * This is the simple loop for the first milestone; a proper HWGW batcher (with Formulas) comes later.
 * Requirements: modules/root.ts has published the server table. RAM ≈ 5.4 GB; runs on any host.
 * Standalone: `run modules/hack.ts [--target host]`.
 */
import type { NS } from "@ns";
import { PORT, peekJson, report, stopRequested, type Plan, type ServerInfo, type ServerTable } from "/lib/bus.ts";
import { getConfig } from "/lib/config.ts";

const NAME = "hack";
const W = { hack: "/workers/hack.ts", grow: "/workers/grow.ts", weaken: "/workers/weaken.ts" };
const SEC_HACK = 0.002;
const SEC_GROW = 0.004;
const SEC_WEAKEN = 0.05;

type Pool = { host: string; free: number }[];

export async function main(ns: NS): Promise<void> {
  const flags = ns.flags([
    ["managed", false],
    ["target", ""],
  ]);
  ns.disableLog("ALL");
  const copied = new Set<string>();
  let target = "";
  let targetPicked = 0;
  let tag = 0;

  while (true) {
    if (stopRequested(ns, NAME)) {
      report(ns, NAME, "idle", "stopped by orchestrator");
      return;
    }
    const cfg = getConfig(ns);
    const table = peekJson<ServerTable>(ns, PORT.SERVERS);
    if (!table) {
      report(ns, NAME, "blocked", "no server table: run modules/root.ts (or start.ts) first");
      if (!flags.managed) ns.tprint("hack: no server table yet. Run modules/root.ts first.");
      return;
    }
    const level = ns.getHackingLevel();

    if (flags.target) target = String(flags.target);
    else if (!target || Date.now() - targetPicked > cfg.hack.retargetMs) {
      const best = pickTarget(table.servers, level, target);
      if (best) target = best;
      targetPicked = Date.now();
    }
    if (!target) {
      report(ns, NAME, "blocked", "no hackable target yet");
      await ns.sleep(10_000);
      continue;
    }

    // Copy workers to any new host.
    const hosts = table.servers.filter((s) => s.root && s.maxRam > 0).map((s) => s.host);
    for (const h of hosts) {
      if (h !== "home" && !copied.has(h)) {
        ns.scp(Object.values(W), h, "home");
        copied.add(h);
      }
    }
    const pool = makePool(ns, hosts, cfg.homeReserveGb);
    const ram = ns.getScriptRam(W.weaken, "home");
    const totalThreads = pool.reduce((n, p) => n + Math.floor(p.free / ram), 0);
    if (totalThreads === 0) {
      report(ns, NAME, "blocked", "no free RAM for workers");
      await ns.sleep(5_000);
      continue;
    }

    const sec = ns.getServerSecurityLevel(target);
    const minSec = ns.getServerMinSecurityLevel(target);
    const money = ns.getServerMoneyAvailable(target);
    const maxMoney = ns.getServerMaxMoney(target);
    const excessW = Math.ceil((sec - minSec) / SEC_WEAKEN);
    let phase: string;
    let launched = 0;

    if (sec > minSec + 1) {
      phase = "weaken";
      launched += launch(ns, pool, W.weaken, Math.min(excessW, totalThreads), target, tag++);
    } else if (money < maxMoney * 0.9) {
      phase = "grow";
      const g = Math.floor(((totalThreads - excessW) * SEC_WEAKEN) / (SEC_WEAKEN + SEC_GROW));
      const w = Math.ceil((g * SEC_GROW) / SEC_WEAKEN) + excessW;
      launched += launch(ns, pool, W.grow, g, target, tag++);
      launched += launch(ns, pool, W.weaken, w, target, tag++);
    } else {
      phase = "hack";
      const perThread = ns.hackAnalyze(target);
      let h = perThread > 0 ? Math.floor(cfg.hack.hackFraction / perThread) : 0;
      h = Math.max(1, Math.min(h, Math.floor(totalThreads / 3)));
      const rest = totalThreads - h - Math.ceil((h * SEC_HACK) / SEC_WEAKEN) - excessW;
      const g = Math.max(0, Math.floor((rest * SEC_WEAKEN) / (SEC_WEAKEN + SEC_GROW)));
      const w = Math.ceil((h * SEC_HACK + g * SEC_GROW) / SEC_WEAKEN) + excessW;
      launched += launch(ns, pool, W.hack, h, target, tag++);
      launched += launch(ns, pool, W.grow, g, target, tag++);
      launched += launch(ns, pool, W.weaken, w, target, tag++);
    }

    const waveMs = ns.getWeakenTime(target) + 300;
    report(
      ns,
      NAME,
      "running",
      `${target}: ${phase} wave, ${launched} threads, $${ns.format.number(money)}/${ns.format.number(maxMoney)}, sec ${sec.toFixed(1)}/${minSec}, next in ${ns.format.time(waveMs)}`,
    );
    // Sleep through the wave, but notice stop requests.
    const end = Date.now() + waveMs;
    while (Date.now() < end) {
      if (stopRequested(ns, NAME)) break;
      await ns.sleep(Math.min(2_000, Math.max(50, end - Date.now())));
    }
  }
}

/** Highest maxMoney/minSec among servers we can hack; prefer ones needing ≤ half our level. */
export function pickTarget(servers: ServerInfo[], level: number, current: string): string | null {
  const ok = servers.filter((s) => s.root && !s.owned && s.maxMoney > 0 && s.reqHack <= level);
  if (!ok.length) return null;
  const easy = ok.filter((s) => s.reqHack <= level / 2);
  const pool = easy.length ? easy : ok;
  const score = (s: ServerInfo) => s.maxMoney / Math.max(1, s.minSec);
  const best = pool.reduce((a, b) => (score(b) > score(a) ? b : a));
  const cur = pool.find((s) => s.host === current);
  // Stick with the current target unless the new one is clearly better (prep is expensive).
  return cur && score(best) < score(cur) * 1.25 ? cur.host : best.host;
}

function makePool(ns: NS, hosts: string[], homeReserve: number): Pool {
  const plan = peekJson<Plan>(ns, PORT.PLAN);
  return hosts.map((host) => {
    let free = ns.getServerMaxRam(host) - ns.getServerUsedRam(host) - (plan?.reserved[host] ?? 0);
    if (host === "home") free -= homeReserve;
    return { host, free: Math.max(0, free) };
  });
}

/** Start `threads` threads of `script`, split across hosts as needed. Returns threads started. */
function launch(ns: NS, pool: Pool, script: string, threads: number, target: string, tag: number): number {
  const ram = ns.getScriptRam(script, "home");
  let left = threads;
  for (const p of pool) {
    if (left <= 0) break;
    const n = Math.min(left, Math.floor(p.free / ram));
    if (n <= 0) continue;
    if (ns.exec(script, p.host, { threads: n, temporary: true }, target, 0, tag) !== 0) {
      p.free -= n * ram;
      left -= n;
    }
  }
  return threads - left;
}
