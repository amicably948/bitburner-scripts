/**
 * Settings. Defaults live here; your overrides live in /data/config.json on home, which git-pull never
 * touches. Only the keys you want to change need to be in that file, e.g.
 *   {"modules": {"hacknet": false}, "cloud": {"spendFraction": 0.25}}
 *
 * The orchestrator merges the two and publishes the result on PORT.CONFIG, so modules on other hosts
 * see the same settings. 0 GB.
 */
import type { NS } from "@ns";
import { PORT, peekJson, readJson } from "/lib/bus.ts";

export const CONFIG_FILE = "/data/config.json";

export const DEFAULT_CONFIG = {
  /** Enable or disable modules by name. */
  modules: {
    root: true,
    hack: true,
    cloud: true,
    hacknet: true,
    contracts: true,
    /** Rule-bending achievements. Off unless you opt in. */
    achievements: false,
  } as Record<string, boolean>,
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
};

export type Config = typeof DEFAULT_CONFIG;

function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Deep-merge user overrides onto defaults (objects merged, everything else replaced). */
export function mergeConfig<T>(base: T, over: unknown): T {
  if (!isObj(base) || !isObj(over)) return (over === undefined ? base : (over as T));
  const out: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(over)) out[k] = mergeConfig((base as Record<string, unknown>)[k], v);
  return out as T;
}

/** Config from the CONFIG port, else from /data/config.json on this host, else the defaults. */
export function getConfig(ns: NS): Config {
  const published = peekJson<Config>(ns, PORT.CONFIG);
  if (published) return mergeConfig(DEFAULT_CONFIG, published);
  return mergeConfig(DEFAULT_CONFIG, readJson(ns, CONFIG_FILE) ?? {});
}
