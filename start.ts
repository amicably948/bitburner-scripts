/**
 * Orchestrator. Run on home:  run start.ts
 *
 * Every few seconds it:
 *   1. collects module status messages and shows any ACTION NEEDED items once;
 *   2. refreshes facts (money, hacking level, programs, Source-Files);
 *   3. starts each enabled module whose requirements are met, on home or on any rooted server with
 *      room (copying the module and lib/ there first); stops modules you disable.
 *
 * Kept small (~4.5 GB) so it fits in an 8 GB home next to modules/root.ts. Options:
 *   --once     do a single pass and exit
 *   --quiet    don't tprint status changes
 */
import type { NS } from "@ns";
import {
  FILES,
  PORT,
  drainJson,
  peekJson,
  publish,
  readJson,
  writeJson,
  type Facts,
  type Plan,
  type ResetFacts,
  type ServerTable,
  type StatusMsg,
} from "/lib/bus.ts";
import { CONFIG_FILE, DEFAULT_CONFIG, mergeConfig, type Config } from "/lib/config.ts";
import { MODULES, type ModuleDef } from "/lib/registry.ts";

const TICK_MS = 2_000;
const STOP_GRACE_MS = 30_000;
const PROGRAMS = ["BruteSSH.exe", "FTPCrack.exe", "relaySMTP.exe", "HTTPWorm.exe", "SQLInject.exe", "Formulas.exe"];

interface RunRecord {
  pid: number;
  host: string;
  started: number;
  stopAsked?: number;
}

export async function main(ns: NS): Promise<void> {
  const flags = ns.flags([
    ["once", false],
    ["quiet", false],
  ]);
  ns.disableLog("ALL");

  // Restore shared state lost on reload / aug install.
  if (!peekJson(ns, PORT.SERVERS)) {
    const saved = readJson<ServerTable>(ns, FILES.servers);
    if (saved) publish(ns, PORT.SERVERS, saved);
  }
  const reset = await probeReset(ns);
  const running: Record<string, RunRecord> = readJson(ns, FILES.running) ?? {};
  const lastStart: Record<string, number> = {};
  let lastServersT = 0;
  const status: Record<string, StatusMsg> = readJson(ns, FILES.status) ?? {};
  const shown = new Set<string>(readJson<string[]>(ns, FILES.shownActions) ?? []);
  const libFiles = ns
    .read(FILES.manifest)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("lib/") && l.endsWith(".ts"))
    .map((l) => "/" + l);
  const plan: Plan = { t: Date.now(), reserved: {}, stop: [], moneyReserve: 0 };

  if (!flags.quiet) ns.tprint(`Orchestrator started in BitNode ${reset.bitnode}. SFs: ${fmtSf(reset.sf)}. Run 'run status.ts' for details.`);

  while (true) {
    const cfg = mergeConfig(DEFAULT_CONFIG, readJson(ns, CONFIG_FILE) ?? {}) as Config;
    publish(ns, PORT.CONFIG, cfg);

    // 1. Status messages.
    for (const m of drainJson<StatusMsg>(ns, PORT.STATUS)) {
      const prev = status[m.name];
      status[m.name] = m;
      if (!flags.quiet && (!prev || prev.state !== m.state || (m.state !== "running" && prev.msg !== m.msg))) {
        ns.print(`${m.name}: ${m.state} - ${m.msg}`);
      }
      for (const a of m.actions ?? []) {
        if (shown.has(a.id)) continue;
        shown.add(a.id);
        ns.tprint(`ACTION NEEDED (${m.name}): ${a.text}`);
        ns.toast(`Action needed: ${a.text}`, "warning", 15_000);
      }
    }

    // 2. Facts.
    const facts: Facts = {
      t: Date.now(),
      bitnode: reset.bitnode,
      sf: reset.sf,
      hack: ns.getHackingLevel(),
      money: ns.getServerMoneyAvailable("home"),
      homeRam: ns.getServerMaxRam("home"),
      programs: PROGRAMS.filter((p) => ns.fileExists(p, "home")),
      sinceAugReset: Date.now() - reset.lastAugReset,
    };
    publish(ns, PORT.FACTS, facts);
    const servers = peekJson<ServerTable>(ns, PORT.SERVERS);
    if (servers && servers.t !== lastServersT) {
      writeJson(ns, FILES.servers, servers); // persist across reloads
      lastServersT = servers.t;
    }

    // 3. Start / stop modules.
    plan.reserved = {};
    for (const m of [...MODULES].sort((a, b) => a.priority - b.priority)) {
      const rec = running[m.name];
      const alive = rec ? ns.isRunning(m.script, rec.host, "--managed") : false;
      if (rec && !alive) delete running[m.name];
      const enabled = cfg.modules[m.name] !== false;

      if (!enabled) {
        if (alive && rec) stopModule(ns, m, rec, plan);
        else setStatus(status, m.name, "idle", "disabled in config");
        continue;
      }
      plan.stop = plan.stop.filter((n) => n !== m.name);
      if (alive) continue;
      if (m.kind === "periodic" && Date.now() - (lastStart[m.name] ?? 0) < (m.intervalMs ?? 30_000)) continue;

      const req = m.requires(facts, servers);
      if (req) {
        setStatus(status, m.name, "blocked", req.reason);
        continue;
      }
      const ram = ns.getScriptRam(m.script, "home");
      if (ram === 0) {
        setStatus(status, m.name, "error", `${m.script} missing or failed to compile; run git-pull.ts`);
        continue;
      }
      const host = pickHost(ns, ram, m.homeOnly ? ["home"] : candidateHosts(servers));
      if (!host) {
        // Ask the hack manager to leave room on the biggest host, so we can start next time.
        // Only if that host could ever fit it; otherwise wait for a bigger server.
        const best = m.homeOnly ? "home" : biggestHost(ns, candidateHosts(servers));
        if (ns.getServerMaxRam(best) >= ram) {
          plan.reserved[best] = Math.max(plan.reserved[best] ?? 0, ram);
          setStatus(status, m.name, "blocked", `waiting for ${ns.format.ram(ram)} free RAM on ${best}`);
        } else {
          setStatus(status, m.name, "blocked", `needs a server with ${ns.format.ram(ram)} RAM (buy a cloud server or upgrade home)`);
        }
        continue;
      }
      if (host !== "home") ns.scp([m.script, ...libFiles], host, "home");
      const pid = ns.exec(m.script, host, { threads: 1, temporary: m.kind === "periodic" }, "--managed");
      if (pid === 0) {
        setStatus(status, m.name, "error", `exec failed on ${host}`);
        continue;
      }
      running[m.name] = { pid, host, started: Date.now() };
      lastStart[m.name] = Date.now();
    }
    plan.t = Date.now();
    publish(ns, PORT.PLAN, plan);

    writeJson(ns, FILES.running, running);
    writeJson(ns, FILES.status, status);
    writeJson(ns, FILES.shownActions, [...shown].slice(-500));
    if (flags.once) return;
    await ns.sleep(TICK_MS);
  }
}

function stopModule(ns: NS, m: ModuleDef, rec: RunRecord, plan: Plan): void {
  if (!plan.stop.includes(m.name)) plan.stop.push(m.name);
  rec.stopAsked ??= Date.now();
  if (Date.now() - rec.stopAsked > STOP_GRACE_MS) ns.kill(m.script, rec.host, "--managed");
}

function setStatus(status: Record<string, StatusMsg>, name: string, state: StatusMsg["state"], msg: string): void {
  status[name] = { name, state, msg, t: Date.now() };
}

function candidateHosts(servers: ServerTable | null): string[] {
  const hosts = ["home"];
  for (const s of servers?.servers ?? []) if (s.root && s.maxRam > 0 && s.host !== "home") hosts.push(s.host);
  return hosts;
}

/** Home first if it fits, otherwise the rooted host with the most free RAM that fits. */
function pickHost(ns: NS, ram: number, hosts: string[]): string | null {
  let best: string | null = null;
  let bestFree = -1;
  for (const h of hosts) {
    const free = ns.getServerMaxRam(h) - ns.getServerUsedRam(h);
    if (free < ram) continue;
    if (h === "home") return h;
    if (free > bestFree) {
      best = h;
      bestFree = free;
    }
  }
  return best;
}

function biggestHost(ns: NS, hosts: string[]): string {
  return hosts.reduce((a, b) => (ns.getServerMaxRam(b) > ns.getServerMaxRam(a) ? b : a), "home");
}

async function probeReset(ns: NS): Promise<ResetFacts> {
  const pid = ns.exec("/tasks/probe.ts", "home", { threads: 1, temporary: true });
  if (pid !== 0) while (ns.isRunning(pid)) await ns.sleep(50);
  return readJson<ResetFacts>(ns, FILES.reset) ?? { bitnode: 1, sf: {}, lastAugReset: Date.now(), lastNodeReset: Date.now() };
}

function fmtSf(sf: Record<number, number>): string {
  const parts = Object.entries(sf).map(([n, l]) => `${n}.${l}`);
  return parts.length ? parts.join(" ") : "none";
}
