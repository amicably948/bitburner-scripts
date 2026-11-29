/**
 * The list of modules the orchestrator knows about, and what each needs before it can run.
 *
 * This file deliberately makes no ns calls: the orchestrator imports it, and anything here that
 * touched ns would add to the orchestrator's RAM. Each module ALSO checks its own requirements when
 * it starts (using the same functions), so it is safe to `run` any module by hand.
 */

/** @typedef {import("/lib/bus.js").Facts} Facts */
/** @typedef {import("/lib/bus.js").ServerTable} ServerTable */

/**
 * @typedef {object} Requirement
 * @property {string} reason Why the module can't run yet.
 * @property {string} [action] What you can do about it, if anything.
 */

/**
 * @typedef {object} ModuleDef
 * @property {string} name
 * @property {string} script
 * @property {"daemon" | "periodic"} kind daemon: started once, kept alive. periodic: started every intervalMs, does one pass, exits.
 * @property {number} [intervalMs]
 * @property {number} priority Lower starts first and wins RAM contention.
 * @property {boolean} [homeOnly] Must run on home. Otherwise any rooted host.
 * @property {(f: Facts, s: ServerTable | null) => Requirement | null} requires
 */

const none = () => null;

/** @type {ModuleDef[]} */
export const MODULES = [
  { name: "root", script: "/modules/root.js", kind: "periodic", intervalMs: 30_000, priority: 0, requires: none },
  { name: "advisor", script: "/modules/advisor.js", kind: "daemon", priority: 1, requires: none },
  {
    name: "hack",
    script: "/modules/hack.js",
    kind: "daemon",
    priority: 2,
    requires: (_f, s) => (s && s.servers.some((x) => x.root && !x.owned && x.maxMoney > 0) ? null : { reason: "no rooted target yet (waiting for root)" }),
  },
  { name: "cloud", script: "/modules/cloud.js", kind: "periodic", intervalMs: 20_000, priority: 3, requires: none },
  { name: "hacknet", script: "/modules/hacknet.js", kind: "periodic", intervalMs: 20_000, priority: 4, requires: none },
  {
    name: "contracts",
    script: "/modules/contracts.js",
    kind: "periodic",
    intervalMs: 60_000,
    priority: 5,
    requires: (_f, s) => (s && s.servers.some((x) => x.contracts.length > 0) ? null : { reason: "no contracts found" }),
  },
];

/** @param {string} name */
export function moduleByName(name) {
  return MODULES.find((m) => m.name === name);
}

/**
 * Source-File level helper (0 if not owned). The current BitNode counts as owning its SF.
 * @param {Facts} f @param {number} n
 */
export function sfLevel(f, n) {
  return Math.max(f.sf[n] ?? 0, f.bitnode === n ? 1 : 0);
}

/**
 * Whether Singularity functions are usable (in BN4 or with SF4).
 * @param {Facts} f
 */
export function hasSingularity(f) {
  return sfLevel(f, 4) > 0;
}
