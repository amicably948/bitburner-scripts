// Offline smoke test: runs the real scripts against a fake NS on a toy network, from a fresh-save
// state (8 GB home, no programs, $0), on a virtual clock. It is NOT a faithful copy of the game's
// economy; it checks that the scripts start, cooperate, respect RAM limits, copy their files before
// exec, and get through the early game without throwing.
//
// Usage (after build.mjs):
//   node --import ./tools/offline/sim-register.mjs tools/offline/sim.mjs [hours]
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { calculateRamUsage } from "./game-ram.mjs";
import { CodingContractTypes } from "./game-contracts.mjs";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const HOURS = Number(process.argv[2] ?? 3);
const VERBOSE = process.argv.includes("--verbose");

// ------------------------------------------------------------------ virtual clock
let now = 1_700_000_000_000;
const realNow = Date.now;
Date.now = () => now;
const timers = [];
const sleepUntil = (at, proc) => new Promise((resolve) => timers.push({ at, resolve, proc }));
const tick = () => new Promise((r) => setImmediate(r));

// ------------------------------------------------------------------ world
const manifest = readFileSync(path.join(repo, "manifest.txt"), "utf8").split("\n").filter((l) => l && !l.startsWith("#"));
const scriptRam = {};
{
  const scripts = new Map(manifest.map((f) => [f, { filename: f, server: "home", code: readFileSync(path.join(repo, f), "utf8") }]));
  for (const f of manifest) if (!f.startsWith("lib/")) scriptRam[f] = calculateRamUsage(scripts.get(f).code, f, "home", scripts).cost;
}

function server(host, o) {
  return { host, maxRam: 0, root: false, ports: 0, req: 1, maxMoney: 0, money: 0, minSec: 1, sec: 1, links: [], files: new Map(), ...o, sec: o.minSec ?? 1 };
}
const S = {};
const add = (s, parent) => {
  S[s.host] = s;
  if (parent) {
    s.links.push(parent);
    S[parent].links.push(s.host);
  }
};
add(server("home", { maxRam: 8, root: true }));
add(server("n00dles", { maxRam: 4, maxMoney: 1.75e6, money: 70e3, minSec: 1 }), "home");
add(server("foodnstuff", { maxRam: 16, maxMoney: 50e6, money: 2e6, minSec: 3 }), "home");
add(server("sigma-cosmetics", { maxRam: 16, req: 5, maxMoney: 57.5e6, money: 2.3e6, minSec: 3 }), "home");
add(server("joesguns", { maxRam: 16, req: 10, maxMoney: 62.5e6, money: 2.5e6, minSec: 5 }), "home");
add(server("CSEC", { maxRam: 8, req: 54, ports: 1, minSec: 1 }), "joesguns");
add(server("neo-net", { maxRam: 32, req: 50, ports: 1, maxMoney: 125e6, money: 5e6, minSec: 8 }), "n00dles");
for (const f of [...manifest, "manifest.txt"]) S.home.files.set(f, f === "manifest.txt" ? readFileSync(path.join(repo, f), "utf8") : "");

const contracts = new Map(); // "host/file" -> {type, state, tries}
function addContract(host, file, type) {
  const def = CodingContractTypes[type];
  contracts.set(`${host}/${file}`, { type, state: def.generate(), tries: def.numTries ?? 10 });
  S[host].files.set(file, "");
}
addContract("sigma-cosmetics", "contract-1.cct", "Total Ways to Sum");
addContract("neo-net", "contract-2.cct", "Square Root");
addContract("foodnstuff", "contract-3.cct", "Compression III: LZ Compression");

const player = { money: 0, exp: 0, tor: false, factions: [] };
/** Money taken by hack() recently, for getTotalScriptIncome. */
const stolenLog = [];
const level = () => 1 + Math.floor(Math.sqrt(player.exp) * 2);
const hn = [];
const hnProd = (n) => n.level * 1.5 * Math.pow(1.035, n.ram - 1) * ((n.cores + 5) / 6);
const ports = new Map();
const procs = new Map();
let nextPid = 1;
let loading = 0;
const errors = [];
const tprints = [];
const tprintTimes = [];
const stats = { tails: 0, sawReserve: false, execFailNoFile: 0, contractsSolved: 0, contractsFailed: 0, maxHomeUsed: 0 };

const usedRam = (host) => [...procs.values()].filter((p) => p.host === host).reduce((n, p) => n + p.ram * p.threads, 0);
const norm = (f) => String(f).replace(/^\//, "");
const hackTime = (h) => 2000 + 400 * S[h].sec * Math.max(1, S[h].req / 10);
const cloudCost = (ram) => 55_000 * ram;
const hnCosts = {
  node: () => 1000 * Math.pow(1.85, hn.length),
  level: (n) => 500 * Math.pow(1.04, n.level),
  ram: (n) => 30_000 * n.ram * 1.28,
  core: (n) => 500_000 * Math.pow(1.48, n.cores - 1),
};

class Killed extends Error {}

// ------------------------------------------------------------------ fake NS
function makeNs(proc) {
  const alive = () => {
    if (proc.killed) throw new Killed();
  };
  const sv = (h) => {
    const s = S[h ?? proc.host];
    if (!s) throw new Error(`invalid hostname ${h}`);
    return s;
  };
  const port = (n) => {
    if (!ports.has(n)) ports.set(n, []);
    const q = ports.get(n);
    return {
      write: (v) => (q.push(v), q.length > 50 ? q.shift() : null),
      tryWrite: (v) => (q.length >= 50 ? false : (q.push(v), true)),
      read: () => (q.length ? q.shift() : "NULL PORT DATA"),
      peek: () => (q.length ? q[0] : "NULL PORT DATA"),
      clear: () => void (q.length = 0),
      empty: () => q.length === 0,
      full: () => q.length >= 50,
    };
  };
  const hgw = (kind) => async (target, opts = {}) => {
    alive();
    const t = sv(target);
    const time = (kind === "hack" ? 1 : kind === "grow" ? 3.2 : 4) * hackTime(target) + (opts.additionalMsec ?? 0);
    await sleepUntil(now + time, proc);
    alive();
    const th = proc.threads;
    player.exp += th * 0.05;
    if (kind === "hack") {
      const stolen = Math.min(t.money, t.money * 0.005 * th);
      t.money -= stolen;
      player.money += stolen;
      stolenLog.push({ t: now, amount: stolen });
      t.sec += 0.002 * th;
      return stolen;
    }
    if (kind === "grow") {
      t.money = Math.min(t.maxMoney, (t.money + th) * Math.pow(1.002, th));
      t.sec += 0.004 * th;
      return 1;
    }
    t.sec = Math.max(t.minSec, t.sec - 0.05 * th);
    return 0.05 * th;
  };
  const crack = (n) => (h) => {
    alive();
    if (!S.home.files.has(n)) return false;
    sv(h).opened = (sv(h).opened ?? 0) + 1;
    return true;
  };
  const exec = (script, host, opts, ...args) => {
    alive();
    const f = norm(script);
    const threads = typeof opts === "number" ? opts : (opts?.threads ?? 1);
    const s = sv(host);
    if (!s.files.has(f)) {
      stats.execFailNoFile++;
      errors.push(`exec ${f} on ${host}: file not on that host (missing scp?)`);
      return 0;
    }
    if (!s.root) return 0;
    const ram = scriptRam[f];
    if (ram === undefined) throw new Error(`no RAM cost for ${f}`);
    if (usedRam(host) + ram * threads > s.maxRam + 1e-9) return 0;
    return startProc(f, host, threads, args);
  };
  const ns = {
    args: proc.args,
    pid: proc.pid,
    flags: (schema) => {
      const out = Object.fromEntries(schema);
      out._ = [];
      for (let i = 0; i < proc.args.length; i++) {
        const a = String(proc.args[i]);
        const key = a.replace(/^--?/, "");
        if (a.startsWith("-") && key in out) {
          if (typeof out[key] === "boolean") out[key] = true;
          else out[key] = proc.args[++i];
        } else out._.push(proc.args[i]);
      }
      return out;
    },
    sleep: async (ms) => {
      alive();
      await sleepUntil(now + ms, proc);
      alive();
      return true;
    },
    disableLog: () => {},
    print: (...a) => VERBOSE && console.log(`  [${proc.script}@${proc.host}]`, ...a),
    tprint: (...a) => {
      tprints.push(a.join(" "));
      tprintTimes.push(now);
      if (VERBOSE) console.log(`  TPRINT ${a.join(" ")}`);
    },
    toast: () => {},
    read: (f) => sv().files.get(norm(f)) ?? "",
    write: (f, data, mode) => {
      const k = norm(f);
      sv().files.set(k, (mode === "a" ? (sv().files.get(k) ?? "") : "") + data);
    },
    getPortHandle: port,
    exec,
    run: (script, opts, ...args) => exec(script, proc.host, opts, ...args),
    isRunning: (script, host, ...args) => [...procs.values()].some((p) => (typeof script === "number" ? p.pid === script : p.script === norm(script) && p.host === (host ?? proc.host) && JSON.stringify(p.args) === JSON.stringify(args))),
    kill: (script, host, ...args) => {
      for (const p of procs.values()) {
        if (typeof script === "number" ? p.pid === script : p.script === norm(script) && p.host === (host ?? proc.host) && (args.length === 0 || JSON.stringify(p.args) === JSON.stringify(args))) {
          p.killed = true;
          procs.delete(p.pid);
          return true;
        }
      }
      return false;
    },
    scp: (files, dest, src = proc.host) => {
      alive();
      let ok = true;
      for (const f of [files].flat()) {
        const k = norm(f);
        if (!sv(src).files.has(k)) ok = false;
        else sv(dest).files.set(k, sv(src).files.get(k));
      }
      return ok;
    },
    ls: (h, sub = "") => [...sv(h).files.keys()].filter((f) => f.includes(sub)).sort(),
    fileExists: (f, h) => sv(h).files.has(norm(f)),
    getScriptRam: (f, h) => (sv(h).files.has(norm(f)) ? (scriptRam[norm(f)] ?? 0) : 0),
    scan: (h) => [...sv(h).links],
    ps: (h) => [...procs.values()].filter((p) => p.host === (h ?? proc.host)).map((p) => ({ pid: p.pid, filename: p.script, threads: p.threads, args: p.args, temporary: true })),
    killall: (h, safety = true) => {
      let any = false;
      for (const p of [...procs.values()]) {
        if (p.host !== (h ?? proc.host) || (safety && p.pid === proc.pid)) continue;
        p.killed = true;
        procs.delete(p.pid);
        any = true;
      }
      return any;
    },
    hasRootAccess: (h) => sv(h).root,
    getServerNumPortsRequired: (h) => sv(h).ports,
    brutessh: crack("BruteSSH.exe"),
    ftpcrack: crack("FTPCrack.exe"),
    relaysmtp: crack("relaySMTP.exe"),
    httpworm: crack("HTTPWorm.exe"),
    sqlinject: crack("SQLInject.exe"),
    nuke: (h) => {
      const s = sv(h);
      if ((s.opened ?? 0) >= s.ports) s.root = true;
      return s.root;
    },
    hasTorRouter: () => player.tor,
    getHackingLevel: () => level(),
    getServerMaxRam: (h) => sv(h).maxRam,
    getServerUsedRam: (h) => usedRam(h ?? proc.host),
    getServerMoneyAvailable: (h) => (h === "home" ? player.money : sv(h).money),
    getServerMaxMoney: (h) => sv(h).maxMoney,
    getServerMinSecurityLevel: (h) => sv(h).minSec,
    getServerSecurityLevel: (h) => sv(h).sec,
    getServerRequiredHackingLevel: (h) => sv(h).req,
    getWeakenTime: (h) => 4 * hackTime(h),
    hackAnalyze: (h) => (level() >= sv(h).req ? 0.005 : 0),
    hack: hgw("hack"),
    grow: hgw("grow"),
    weaken: hgw("weaken"),
    getPlayer: () => ({ money: player.money, factions: [...player.factions] }),
    getServer: (h) => ({ backdoorInstalled: !!sv(h).backdoor }),
    getTotalScriptIncome: () => {
      // $/s over the last five virtual minutes of hack() income.
      while (stolenLog.length && stolenLog[0].t < now - 300_000) stolenLog.shift();
      return [stolenLog.reduce((n, x) => n + x.amount, 0) / 300, 0];
    },
    clearLog: () => {},
    ui: { openTail: () => void stats.tails++, setTailTitle: () => {} },
    getResetInfo: () => ({ currentNode: 1, ownedSF: new Map(), lastAugReset: now - 1000, lastNodeReset: now - 1000 }),
    getHacknetMultipliers: () => ({ production: 1 }),
    format: {
      number: (n) => (Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(2) + "m" : Math.abs(n) >= 1e3 ? (n / 1e3).toFixed(2) + "k" : n.toFixed(2)),
      ram: (n) => `${n}GB`,
      time: (ms) => `${(ms / 1000).toFixed(0)} seconds`,
      percent: (n) => `${(n * 100).toFixed(2)}%`,
    },
    cloud: {
      getServerLimit: () => 25,
      getRamLimit: () => 2 ** 20,
      getServerCost: cloudCost,
      getServerUpgradeCost: (h, ram) => cloudCost(ram) - cloudCost(sv(h).maxRam),
      getServerNames: () => Object.keys(S).filter((h) => S[h].cloud),
      purchaseServer: (name, ram) => {
        if (S[name] || player.money < cloudCost(ram)) return "";
        player.money -= cloudCost(ram);
        add(server(name, { maxRam: ram, root: true, cloud: true }), "home");
        return name;
      },
      upgradeServer: (h, ram) => {
        const c = cloudCost(ram) - cloudCost(sv(h).maxRam);
        if (player.money < c || ram <= sv(h).maxRam) return false;
        player.money -= c;
        sv(h).maxRam = ram;
        return true;
      },
    },
    hacknet: {
      numNodes: () => hn.length,
      maxNumNodes: () => Infinity,
      getPurchaseNodeCost: () => hnCosts.node(),
      purchaseNode: () => {
        const c = hnCosts.node();
        if (player.money < c) return -1;
        player.money -= c;
        hn.push({ level: 1, ram: 1, cores: 1 });
        return hn.length - 1;
      },
      getNodeStats: (i) => ({ name: `hacknet-node-${i}`, ...hn[i], production: hnProd(hn[i]), timeOnline: 0, totalProduction: 0 }),
      getLevelUpgradeCost: (i) => (hn[i].level >= 200 ? Infinity : hnCosts.level(hn[i])),
      getRamUpgradeCost: (i) => (hn[i].ram >= 64 ? Infinity : hnCosts.ram(hn[i])),
      getCoreUpgradeCost: (i) => (hn[i].cores >= 16 ? Infinity : hnCosts.core(hn[i])),
      ...Object.fromEntries(
        [
          ["upgradeLevel", "level", (n) => n.level++],
          ["upgradeRam", "ram", (n) => (n.ram *= 2)],
          ["upgradeCore", "core", (n) => n.cores++],
        ].map(([fn, k, apply]) => [
          fn,
          (i) => {
            const c = hnCosts[k](hn[i]);
            if (player.money < c) return false;
            player.money -= c;
            apply(hn[i]);
            return true;
          },
        ]),
      ),
    },
    codingcontract: {
      getContract: (file, host) => {
        const key = `${host}/${file}`;
        const c = contracts.get(key);
        if (!c) throw new Error(`no contract ${key}`);
        const def = CodingContractTypes[c.type];
        return {
          type: c.type,
          data: def.getData ? def.getData(c.state) : structuredClone(c.state),
          numTriesRemaining: () => c.tries,
          submit: (ans) => {
            let a = ans;
            if (typeof a === "string") a = def.convertAnswer(a);
            if (def.validateAnswer(a) && def.solver(c.state, a)) {
              contracts.delete(key);
              S[host].files.delete(file);
              stats.contractsSolved++;
              return "Gained 1 reputation";
            }
            stats.contractsFailed++;
            c.tries--;
            return "";
          },
        };
      },
    },
  };
  return ns;
}

function startProc(script, host, threads, args) {
  const proc = { pid: nextPid++, script, host, threads, args, ram: scriptRam[script], killed: false };
  procs.set(proc.pid, proc);
  const url = pathToFileURL(path.join(repo, script)).href;
  loading++;
  (async () => {
    try {
      let mod;
      try {
        mod = await import(url);
      } finally {
        loading--;
      }
      await mod.main(makeNs(proc));
    } catch (e) {
      if (!(e instanceof Killed)) errors.push(`${script}@${host}: ${e?.stack ?? e}`);
    } finally {
      procs.delete(proc.pid);
    }
  })();
  return proc.pid;
}

// ------------------------------------------------------------------ run
const t0 = now;
const end = t0 + HOURS * 3600_000;
// The simulated player does what the advisor tells them, once it has been shown (and ignores FTPCrack on
// purpose, to check that the reminders keep coming and that nothing is announced twice).
const prompted = (word) => tprints.some((t) => /^(NOW|REMINDER) /m.test(t) && t.includes(word));
const events = [
  { when: () => prompted("Buy the TOR router") && !player.tor, do: () => ((player.tor = true), (player.money -= 200e3)), label: "bought TOR (as advised)" },
  { when: () => prompted("Buy BruteSSH.exe") && !S.home.files.has("BruteSSH.exe"), do: () => (S.home.files.set("BruteSSH.exe", ""), (player.money -= 500e3)), label: "bought BruteSSH.exe (as advised)" },
  { when: () => prompted("Upgrade home RAM to 16 GB") && S.home.maxRam === 8, do: () => ((player.money -= 1.01e6), (S.home.maxRam = 16)), label: "upgraded home RAM to 16 GB (as advised)" },
  { when: () => prompted("connect joesguns; connect CSEC; backdoor") && !S.CSEC.backdoor, do: () => (S.CSEC.backdoor = true), label: "installed the CSEC backdoor (as advised)" },
  { when: () => prompted("Join CyberSec") && !player.factions.includes("CyberSec"), do: () => player.factions.push("CyberSec"), label: "joined CyberSec (as advised)" },
];
const log = [];
async function runUntil(endAt) {
  let lastNow = now;
  while (now < endAt) {
    for (let i = 0; i < 5; i++) await tick();
    const dt = (now - lastNow) / 1000; // hacknet income for elapsed time
    player.money += hn.reduce((n, x) => n + hnProd(x), 0) * dt;
    lastNow = now;
    stats.maxHomeUsed = Math.max(stats.maxHomeUsed, usedRam("home"));
    try {
      const plan = JSON.parse(ports.get(7001)?.[0] ?? "null");
      if (plan && plan.moneyReserve > 0) stats.sawReserve = true;
    } catch {}
    for (const e of events) if (!e.done && e.when()) ((e.done = true), e.do(), log.push(`${((now - t0) / 60000).toFixed(1)} min: player ${e.label}`));
    // Scripts being imported haven't queued a timer yet: give the event loop time to load them.
    for (let i = 0; i < 2000 && (loading > 0 || !timers.length); i++) await new Promise((r) => setTimeout(r, i < 20 ? 0 : 5));
    timers.sort((a, b) => a.at - b.at);
    const next = timers.shift();
    if (!next) break;
    if (next.proc?.killed) continue;
    now = Math.max(now, next.at);
    next.resolve();
  }
}
startProc("start.js", "home", 1, []);
await runUntil(end);

// Phase 2: simulate a game reload (scripts killed, ports wiped), then restart the orchestrator.
for (const p of procs.values()) p.killed = true;
procs.clear();
ports.clear();
timers.length = 0;
const reloadAt = now;
startProc("start.js", "home", 1, []);
await runUntil(now + 10 * 60_000);
const instances = (script) => [...procs.values()].filter((p) => p.script === script).length;
const afterReload = JSON.parse(S.home.files.get("data/status.json") ?? "{}");
const hackAfterReload = instances("modules/hack.js");
const startAfterReload = instances("start.js");

// Phase 3: the player disables the hack module in /data/config.json; the orchestrator must stop it.
S.home.files.set("data/config.json", JSON.stringify({ modules: { hack: false } }));
await runUntil(now + 2 * 60_000);
const hackAfterDisable = instances("modules/hack.js");

// Phase 4: kill-all-scripts.js. A dry run must not kill anything; the real run must stop every script on
// every server (including the orchestrator, which would otherwise restart things) and leave nothing.
S.home.files.set("data/config.json", "{}"); // hack back on, so workers are spread over many servers
await runUntil(now + 5 * 60_000);
const hostsWithScripts = new Set([...procs.values()].map((p) => p.host));
const tprintsBefore = tprints.length;
startProc("kill-all-scripts.js", "home", 1, ["--dry-run"]);
await runUntil(now + 5_000);
const survivedDryRun = instances("start.js") === 1 && instances("modules/hack.js") === 1; // worker counts churn, so check the long-lived ones
const dryRunText = tprints.slice(tprintsBefore).join("\n");
const tprintsMid = tprints.length;
startProc("kill-all-scripts.js", "home", 1, []);
await runUntil(now + 60_000);
const runningAfterKill = procs.size;
const killText = tprints.slice(tprintsMid).join("\n");
Date.now = realNow;

// ------------------------------------------------------------------ report
const status = JSON.parse(S.home.files.get("data/status.json") ?? "{}");
const owned = Object.values(S).filter((s) => s.cloud);
const rooted = Object.values(S).filter((s) => s.root && !s.cloud && s.host !== "home").map((s) => s.host);
console.log(`Simulated ${HOURS} h. Player: $${(player.money / 1e6).toFixed(2)}m, hacking level ${level()}.`);
for (const l of log) console.log("  " + l);
console.log(`Rooted: ${rooted.join(", ")}`);
console.log(`Cloud servers: ${owned.length} (${owned.map((s) => s.maxRam + "GB").join(" ")}); hacknet nodes: ${hn.length}`);
console.log(`Contracts: ${stats.contractsSolved} solved, ${stats.contractsFailed} failed, ${contracts.size} left`);
console.log(`Peak home RAM used: ${stats.maxHomeUsed.toFixed(2)} / ${S.home.maxRam} GB`);
console.log("Module status:");
for (const s of Object.values(status)) console.log(`  ${s.name.padEnd(10)} ${s.state.padEnd(8)} ${s.msg}`);
const announcements = tprints.filter((t) => /^(NOW|REMINDER) /m.test(t));
console.log(`Advisor prompts: ${announcements.length}`);
for (const a of announcements.slice(0, 12)) console.log("  " + a.trim().split("\n")[0]);
const count = (re) => tprints.filter((t) => re.test(t)).length;
const firstPromptAfterReload = tprints.filter((t, i) => tprintTimes[i] > reloadAt && /^NOW /m.test(t));

const checks = [
  ["no script errors", errors.length === 0],
  ["all non-port servers rooted", ["n00dles", "foodnstuff", "sigma-cosmetics", "joesguns"].every((h) => S[h].root)],
  ["1-port servers rooted after BruteSSH", S.CSEC.root && S["neo-net"].root],
  ["made money", player.money > 1e6 || owned.length > 0],
  ["bought cloud servers", owned.length > 0],
  ["bought hacknet nodes", hn.length > 0],
  ["solved all contracts", contracts.size === 0 && stats.contractsFailed === 0],
  ["advisor: told the player to buy TOR", count(/^NOW +Buy the TOR router/m) === 1],
  ["advisor: the TOR prompt came with steps", tprints.some((t) => /Purchase TOR router/.test(t))],
  ["advisor: backdoor prompt has a paste-able command", count(/home; connect joesguns; connect CSEC; backdoor/) >= 1],
  ["advisor: join prompt came after the backdoor", count(/^NOW +Join CyberSec/m) === 1],
  ["advisor: the faction check-in came once in the faction", count(/^NOW +Faction check-in/m) >= 1],
  ["advisor: an ignored step is announced once, then only reminded", count(/^NOW +Buy FTPCrack/m) === 1 && count(/^REMINDER +Buy FTPCrack/m) >= 2],
  ["advisor: told when something was done", count(/^Done: Buy the TOR router/m) === 1],
  ["advisor: nothing re-announced as new after the reload", firstPromptAfterReload.length === 0],
  ["advisor: kept cash for the next purchase while saving", stats.sawReserve],
  ["advisor: opened its to-do window", stats.tails >= 1],
  ["advisor: shows in module status", status.advisor?.state === "running"],
  ["home RAM never exceeded", stats.maxHomeUsed <= S.home.maxRam + 1e-9],
  ["after reload: hack daemon restarted exactly once", hackAfterReload === 1],
  ["after reload: orchestrator running once", startAfterReload === 1],
  ["disabling a module in config stops it", hackAfterDisable === 0],
  ["kill-all: a dry run lists scripts and leaves the orchestrator and hack running", survivedDryRun && /Dry run: would kill \d+ scripts? on \d+ servers?/.test(dryRunText) && dryRunText.includes("start.js")],
  ["kill-all: ran with scripts on several servers", hostsWithScripts.size >= 3],
  ["kill-all: nothing is left running anywhere afterwards", runningAfterKill === 0],
  ["kill-all: says what it killed and that nothing is left", /Killed \d+ scripts? on \d+ servers?/.test(killText) && /Nothing is running now/.test(killText) && !/WARNING/.test(killText)],
  ["after reload: modules reported fresh status", Object.values(afterReload).filter((x) => x.t > reloadAt).length >= 3],
];
let failed = 0;
for (const [name, ok] of checks) {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`);
}
for (const e of errors.slice(0, 10)) console.log("ERROR " + e);
process.exit(failed ? 1 : 0);
