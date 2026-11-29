/**
 * Orchestrator. Run on home:  run start.js
 *
 * Every few seconds it:
 *   1. collects module status messages and shows any ACTION NEEDED items once;
 *   2. refreshes facts (money, hacking level, programs, Source-Files);
 *   3. starts each enabled module whose requirements are met, on home or on any rooted server with
 *      room (copying the module and lib/ there first); stops modules you disable.
 *
 * Kept small (~4.5 GB) so it fits in an 8 GB home next to modules/root.js. Options:
 *   --once     do a single pass and exit
 *   --quiet    don't tprint status changes
 */
import { FILES, PORT, drainJson, peekJson, publish, readJson, writeJson } from "/lib/bus.js";
import { CONFIG_FILE, DEFAULT_CONFIG, mergeConfig } from "/lib/config.js";
import { MODULES } from "/lib/registry.js";

/** @typedef {import("/lib/bus.js").Facts} Facts */
/** @typedef {import("/lib/bus.js").Plan} Plan */
/** @typedef {import("/lib/bus.js").ResetFacts} ResetFacts */
/** @typedef {import("/lib/bus.js").ServerTable} ServerTable */
/** @typedef {import("/lib/bus.js").StatusMsg} StatusMsg */
/** @typedef {import("/lib/registry.js").ModuleDef} ModuleDef */

/**
 * @typedef {object} RunRecord
 * @property {number} pid
 * @property {string} host
 * @property {number} started
 * @property {number} [stopAsked]
 */

const TICK_MS = 2_000;
const STOP_GRACE_MS = 30_000;
const PROGRAMS = ["BruteSSH.exe", "FTPCrack.exe", "relaySMTP.exe", "HTTPWorm.exe", "SQLInject.exe", "Formulas.exe"];

/** @param {NS} ns */
export async function main(ns) {
  const flags = ns.flags([
    ["once", false],
    ["quiet", false],
  ]);
  ns.disableLog("ALL");

  // Restore shared state lost on reload / aug install, and keep saving it. Ports are wiped by both.
  const persisted = [
    { port: PORT.SERVERS, file: FILES.servers, last: "" },
    { port: PORT.TODO_STATE, file: FILES.todoState, last: "" },
  ];
  for (const p of persisted) {
    if (peekJson(ns, p.port)) continue;
    const saved = readJson(ns, p.file);
    if (saved) publish(ns, p.port, saved);
  }
  const reset = await probeReset(ns);
  /** @type {Record<string, RunRecord>} */
  const running = readJson(ns, FILES.running) ?? {};
  /** @type {Record<string, number>} */
  const lastStart = {};
  /** @type {Record<string, StatusMsg>} */
  const status = readJson(ns, FILES.status) ?? {};
  /** @type {Set<string>} */
  const shown = new Set(readJson(ns, FILES.shownActions) ?? []);
  const libFiles = ns
    .read(FILES.manifest)
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("lib/") && l.endsWith(".js"))
    .map((l) => "/" + l);
  /** @type {Plan} */
  const plan = { t: Date.now(), reserved: {}, stop: [], moneyReserve: 0 };

  if (!flags.quiet) ns.tprint(`Orchestrator started in BitNode ${reset.bitnode}. SFs: ${fmtSf(reset.sf)}. Run 'run status.js' for details.`);

  while (true) {
    const cfg = mergeConfig(DEFAULT_CONFIG, readJson(ns, CONFIG_FILE) ?? {});
    publish(ns, PORT.CONFIG, cfg);

    // 1. Status messages.
    for (const m of /** @type {StatusMsg[]} */ (drainJson(ns, PORT.STATUS))) {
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
    /** @type {Facts} */
    const facts = {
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
    /** @type {ServerTable | null} */
    const servers = peekJson(ns, PORT.SERVERS);
    for (const p of persisted) {
      const v = JSON.stringify(peekJson(ns, p.port));
      if (v !== "null" && v !== p.last) {
        ns.write(p.file, v, "w");
        p.last = v;
      }
    }
    // Money the advisor wants left alone for your next manual purchase (ignored if it has gone quiet).
    /** @type {{ t: number, reserve: { amount: number } | null } | null} */
    const todo = peekJson(ns, PORT.TODO);
    plan.moneyReserve = todo && todo.reserve && Date.now() - todo.t < 60_000 ? todo.reserve.amount : 0;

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
        setStatus(status, m.name, "error", `${m.script} missing or failed to compile; run git-pull.js`);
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

/** @param {NS} ns @param {ModuleDef} m @param {RunRecord} rec @param {Plan} plan */
function stopModule(ns, m, rec, plan) {
  if (!plan.stop.includes(m.name)) plan.stop.push(m.name);
  rec.stopAsked ??= Date.now();
  if (Date.now() - rec.stopAsked > STOP_GRACE_MS) ns.kill(m.script, rec.host, "--managed");
}

/** @param {Record<string, StatusMsg>} status @param {string} name @param {StatusMsg["state"]} state @param {string} msg */
function setStatus(status, name, state, msg) {
  status[name] = { name, state, msg, t: Date.now() };
}

/** @param {ServerTable | null} servers @returns {string[]} */
function candidateHosts(servers) {
  const hosts = ["home"];
  for (const s of servers?.servers ?? []) if (s.root && s.maxRam > 0 && s.host !== "home") hosts.push(s.host);
  return hosts;
}

/**
 * Home first if it fits, otherwise the rooted host with the most free RAM that fits.
 * @param {NS} ns @param {number} ram @param {string[]} hosts
 * @returns {string | null}
 */
function pickHost(ns, ram, hosts) {
  /** @type {string | null} */
  let best = null;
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

/** @param {NS} ns @param {string[]} hosts */
function biggestHost(ns, hosts) {
  return hosts.reduce((a, b) => (ns.getServerMaxRam(b) > ns.getServerMaxRam(a) ? b : a), "home");
}

/** @param {NS} ns @returns {Promise<ResetFacts>} */
async function probeReset(ns) {
  const pid = ns.exec("/tasks/probe.js", "home", { threads: 1, temporary: true });
  if (pid !== 0) while (ns.isRunning(pid)) await ns.sleep(50);
  return readJson(ns, FILES.reset) ?? { bitnode: 1, sf: {}, lastAugReset: Date.now(), lastNodeReset: Date.now() };
}

/** @param {Record<number, number>} sf */
function fmtSf(sf) {
  const parts = Object.entries(sf).map(([n, l]) => `${n}.${l}`);
  return parts.length ? parts.join(" ") : "none";
}
