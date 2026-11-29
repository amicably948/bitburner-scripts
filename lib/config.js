/**
 * Settings. Defaults live here; your overrides live in /data/config.json on home, which git-pull never
 * touches. Only the keys you want to change need to be in that file, e.g.
 *   {"modules": {"hacknet": false}, "cloud": {"spendFraction": 0.25}}
 *
 * The orchestrator merges the two and publishes the result on PORT.CONFIG, so modules on other hosts
 * see the same settings. 0 GB.
 */
import { PORT, peekJson, readJson } from "/lib/bus.js";

export const CONFIG_FILE = "/data/config.json";

export const DEFAULT_CONFIG = {
  /**
   * Enable or disable modules by name.
   * @type {Record<string, boolean>}
   */
  modules: {
    root: true,
    hack: true,
    cloud: true,
    hacknet: true,
    contracts: true,
    /** Tells you which steps you must do by hand, and when. */
    advisor: true,
    /** Rule-bending achievements. Off unless you opt in. */
    achievements: false,
  },
  /** GB of home RAM never given to hack workers, so the orchestrator can start modules there. */
  homeReserveGb: 8,
  hack: {
    /** Fraction of the target's money taken per hack wave. */
    hackFraction: 0.5,
    /** Re-pick the target at most this often (ms). */
    retargetMs: 5 * 60_000,
  },
  cloud: {
    /** Fraction of spare cash the cloud module may spend per pass. */
    spendFraction: 0.5,
    /** Smallest server worth buying (GB). */
    minRam: 8,
    namePrefix: "cloud-",
  },
  hacknet: {
    spendFraction: 0.1,
    /** Only buy an upgrade if it pays for itself within this many hours. */
    maxPaybackHours: 2,
  },
  contracts: {
    /** Never use a contract's last try. */
    keepLastTry: true,
  },
  advisor: {
    /** Keep a live to-do window open (a tail window). */
    tail: true,
    /** Also pop up a toast when a step is ready. */
    toast: true,
    /** Repeat the prompt for a ready step every this many minutes until you do it, dismiss it or snooze it. */
    remindMinutes: 15,
    /** How often the faction/augmentation check-in comes back after you mark it done. */
    checkMinutes: 30,
    /** Stop suggesting home RAM upgrades once home has this much (GB). */
    homeRamTarget: 128,
    /** The faction check-in waits until you have this much cash: the cheapest useful augmentations cost about $7.5m. */
    augMinMoney: 7.5e6,
    /** While saving for your next purchase, automatic spending (cloud servers, hacknet) leaves its price alone,
     * but only if you could afford it within this many minutes at your current income... */
    reserveMaxEtaMinutes: 30,
    /** ...and only for this many minutes after it becomes affordable (so ignoring a prompt can't stall growth). */
    reserveGraceMinutes: 20,
    /** How often the advisor re-checks everything (seconds). */
    tickSeconds: 5,
  },
};

/** @typedef {typeof DEFAULT_CONFIG} Config */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isObj(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Deep-merge user overrides onto defaults (objects merged, everything else replaced).
 * @template T
 * @param {T} base @param {unknown} over
 * @returns {T}
 */
export function mergeConfig(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : /** @type {T} */ (over);
  /** @type {Record<string, unknown>} */
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = mergeConfig(base[k], v);
  return /** @type {T} */ (out);
}

/**
 * Config from the CONFIG port, else from /data/config.json on this host, else the defaults.
 * @param {NS} ns
 * @returns {Config}
 */
export function getConfig(ns) {
  const published = peekJson(ns, PORT.CONFIG);
  if (published) return mergeConfig(DEFAULT_CONFIG, published);
  return mergeConfig(DEFAULT_CONFIG, readJson(ns, CONFIG_FILE) ?? {});
}
