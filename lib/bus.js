/**
 * Shared state between scripts.
 *
 * Why ports: `ns.read`/`ns.write` only see files on the host the script runs on, but modules may run
 * on any rooted server. Ports are global, so they carry live state. Ports are wiped on game reload and
 * on augmentation installs, so the orchestrator (always on home) persists them to /data/*.json and
 * republishes them on start-up.
 *
 * Every function here uses only port handles, read, write, tprint and toast — all 0 GB.
 */

export const PORT = /** @type {const} */ ({
  /** Orchestrator decisions: Plan. Single value, peeked. */
  PLAN: 7001,
  /** Rooted/known servers table written by modules/root.js: ServerTable. Single value, peeked. */
  SERVERS: 7002,
  /** Facts snapshot written by the orchestrator: Facts. Single value, peeked. */
  FACTS: 7003,
  /** Queue of StatusMsg written by modules, drained by the orchestrator. */
  STATUS: 7004,
  /** Effective config (defaults merged with /data/config.json). Single value, peeked. */
  CONFIG: 7005,
  /** The advisor's current list of manual steps: Todo. Single value, peeked. */
  TODO: 7006,
  /** The advisor's memory (dismissed, snoozed, already announced): TodoState. Persisted by the orchestrator. */
  TODO_STATE: 7007,
  /** Commands to the advisor from todo.js: {cmd, id, minutes}. A queue. */
  TODO_CMD: 7008,
});

const EMPTY = "NULL PORT DATA";

/**
 * Replace the single value held on a port.
 * @param {NS} ns @param {number} port @param {unknown} value
 */
export function publish(ns, port, value) {
  const h = ns.getPortHandle(port);
  h.clear();
  h.write(JSON.stringify(value));
}

/**
 * Read the single value held on a port without consuming it.
 * @template T
 * @param {NS} ns @param {number} port
 * @returns {T | null}
 */
export function peekJson(ns, port) {
  const v = ns.getPortHandle(port).peek();
  if (v === EMPTY || typeof v !== "string") return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}

/**
 * Consume every queued message on a port.
 * @template T
 * @param {NS} ns @param {number} port
 * @returns {T[]}
 */
export function drainJson(ns, port) {
  const h = ns.getPortHandle(port);
  /** @type {T[]} */
  const out = [];
  while (!h.empty()) {
    const v = h.read();
    if (typeof v !== "string") continue;
    try {
      out.push(JSON.parse(v));
    } catch {
      /* ignore malformed */
    }
  }
  return out;
}

/**
 * Read a JSON file on the current host (0 GB).
 * @template T
 * @param {NS} ns @param {string} file
 * @returns {T | null}
 */
export function readJson(ns, file) {
  const raw = ns.read(file);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Write a JSON file on the current host (0 GB).
 * @param {NS} ns @param {string} file @param {unknown} value
 */
export function writeJson(ns, file, value) {
  ns.write(file, JSON.stringify(value, null, 1), "w");
}

// ---------------------------------------------------------------------------------------------
// Files on home
// ---------------------------------------------------------------------------------------------

export const FILES = /** @type {const} */ ({
  reset: "/data/reset.json",
  servers: "/data/servers.json",
  status: "/data/status.json",
  shownActions: "/data/actions-shown.json",
  running: "/data/running.json",
  todoState: "/data/todo-state.json",
  manifest: "manifest.txt",
});
export const RESET_FILE = FILES.reset;

// ---------------------------------------------------------------------------------------------
// Shared types (JSDoc; checked by `npm run typecheck`, ignored by the game)
// ---------------------------------------------------------------------------------------------

/**
 * @typedef {object} ResetFacts
 * @property {number} bitnode
 * @property {Record<number, number>} sf
 * @property {number} lastAugReset
 * @property {number} lastNodeReset
 */

/**
 * @typedef {object} ServerInfo
 * @property {string} host
 * @property {boolean} root
 * @property {number} maxRam
 * @property {number} maxMoney
 * @property {number} minSec
 * @property {number} reqHack
 * @property {number} ports
 * @property {boolean} owned Purchased by the player (home, cloud servers).
 * @property {string[]} path Path from home, excluding "home", for manual `connect` instructions.
 * @property {string[]} contracts Coding contract files found on this host.
 */

/**
 * @typedef {object} ServerTable
 * @property {number} t
 * @property {ServerInfo[]} servers
 */

/**
 * @typedef {object} Facts
 * @property {number} t
 * @property {number} bitnode
 * @property {Record<number, number>} sf Source-File levels keyed by BitNode number (active levels).
 * @property {number} hack
 * @property {number} money
 * @property {number} homeRam
 * @property {string[]} programs
 * @property {number} sinceAugReset Milliseconds since the last augmentation install.
 */

/**
 * @typedef {object} Plan
 * @property {number} t
 * @property {Record<string, number>} reserved RAM (GB) the hack manager must leave free on each host, so the orchestrator can start modules.
 * @property {string[]} stop Modules asked to stop; daemons should exit cleanly when they see their name here.
 * @property {number} moneyReserve Money ($) no module may spend below, e.g. while saving for an important purchase.
 */

/** @typedef {"running" | "blocked" | "idle" | "done" | "error"} ModuleState */

/**
 * @typedef {object} ActionNeeded
 * @property {string} id Stable id, used to show each action only once.
 * @property {string} text
 */

/**
 * @typedef {object} StatusMsg
 * @property {string} name
 * @property {ModuleState} state
 * @property {string} msg
 * @property {number} t
 * @property {ActionNeeded[]} [actions]
 */

/**
 * Report this module's status (queued on the STATUS port).
 * @param {NS} ns @param {string} name @param {ModuleState} state @param {string} msg
 * @param {ActionNeeded[]} [actions]
 */
export function report(ns, name, state, msg, actions) {
  /** @type {StatusMsg} */
  const m = { name, state, msg, t: Date.now(), actions };
  ns.getPortHandle(PORT.STATUS).write(JSON.stringify(m));
}

/**
 * True when the orchestrator has asked this module to stop.
 * @param {NS} ns @param {string} name
 */
export function stopRequested(ns, name) {
  /** @type {Plan | null} */
  const plan = peekJson(ns, PORT.PLAN);
  return !!plan && plan.stop.includes(name);
}

/**
 * Money a module may spend right now: (cash - reserve) * fraction.
 * @param {number} cash @param {number} fraction @param {NS} ns
 */
export function spendable(cash, fraction, ns) {
  /** @type {Plan | null} */
  const plan = peekJson(ns, PORT.PLAN);
  const reserve = plan?.moneyReserve ?? 0;
  return Math.max(0, (cash - reserve) * fraction);
}
