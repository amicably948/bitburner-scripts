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
import type { NS } from "@ns";

export const PORT = {
  /** Orchestrator decisions: Plan. Single value, peeked. */
  PLAN: 7001,
  /** Rooted/known servers table written by modules/root.ts: ServerTable. Single value, peeked. */
  SERVERS: 7002,
  /** Facts snapshot written by the orchestrator: Facts. Single value, peeked. */
  FACTS: 7003,
  /** Queue of StatusMsg written by modules, drained by the orchestrator. */
  STATUS: 7004,
  /** Effective config (defaults merged with /data/config.json). Single value, peeked. */
  CONFIG: 7005,
} as const;

const EMPTY = "NULL PORT DATA";

/** Replace the single value held on a port. */
export function publish(ns: NS, port: number, value: unknown): void {
  const h = ns.getPortHandle(port);
  h.clear();
  h.write(JSON.stringify(value));
}

/** Read the single value held on a port without consuming it. */
export function peekJson<T>(ns: NS, port: number): T | null {
  const v = ns.getPortHandle(port).peek();
  if (v === EMPTY || typeof v !== "string") return null;
  try {
    return JSON.parse(v) as T;
  } catch {
    return null;
  }
}

/** Consume every queued message on a port. */
export function drainJson<T>(ns: NS, port: number): T[] {
  const h = ns.getPortHandle(port);
  const out: T[] = [];
  while (!h.empty()) {
    const v = h.read();
    if (typeof v !== "string") continue;
    try {
      out.push(JSON.parse(v) as T);
    } catch {
      /* ignore malformed */
    }
  }
  return out;
}

/** Read a JSON file on the current host (0 GB). */
export function readJson<T>(ns: NS, file: string): T | null {
  const raw = ns.read(file);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Write a JSON file on the current host (0 GB). */
export function writeJson(ns: NS, file: string, value: unknown): void {
  ns.write(file, JSON.stringify(value, null, 1), "w");
}

// ---------------------------------------------------------------------------------------------
// Files on home
// ---------------------------------------------------------------------------------------------

export const FILES = {
  reset: "/data/reset.json",
  servers: "/data/servers.json",
  status: "/data/status.json",
  shownActions: "/data/actions-shown.json",
  running: "/data/running.json",
  manifest: "manifest.txt",
} as const;
export const RESET_FILE = FILES.reset;

export interface ResetFacts {
  bitnode: number;
  sf: Record<number, number>;
  lastAugReset: number;
  lastNodeReset: number;
}

// ---------------------------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------------------------

export interface ServerInfo {
  host: string;
  root: boolean;
  maxRam: number;
  maxMoney: number;
  minSec: number;
  reqHack: number;
  ports: number;
  /** Purchased by the player (home, cloud servers). */
  owned: boolean;
  /** Path from home, excluding "home", for manual `connect` instructions. */
  path: string[];
  /** Coding contract files found on this host. */
  contracts: string[];
}

export interface ServerTable {
  t: number;
  servers: ServerInfo[];
}

export interface Facts {
  t: number;
  bitnode: number;
  /** Source-File levels keyed by BitNode number (active levels). */
  sf: Record<number, number>;
  hack: number;
  money: number;
  homeRam: number;
  programs: string[];
  /** Milliseconds since the last augmentation install. */
  sinceAugReset: number;
}

export interface Plan {
  t: number;
  /** RAM (GB) the hack manager must leave free on each host, so the orchestrator can start modules. */
  reserved: Record<string, number>;
  /** Modules asked to stop; daemons should exit cleanly when they see their name here. */
  stop: string[];
  /** Money ($) no module may spend below, e.g. while saving for an important purchase. */
  moneyReserve: number;
}

export type ModuleState = "running" | "blocked" | "idle" | "done" | "error";

export interface ActionNeeded {
  /** Stable id, used to show each action only once. */
  id: string;
  text: string;
}

export interface StatusMsg {
  name: string;
  state: ModuleState;
  msg: string;
  t: number;
  actions?: ActionNeeded[];
}

/** Report this module's status (queued on the STATUS port; also tprinted when run by hand). */
export function report(ns: NS, name: string, state: ModuleState, msg: string, actions?: ActionNeeded[]): void {
  const m: StatusMsg = { name, state, msg, t: Date.now(), actions };
  ns.getPortHandle(PORT.STATUS).write(JSON.stringify(m));
}

/** True when the orchestrator has asked this module to stop. */
export function stopRequested(ns: NS, name: string): boolean {
  const plan = peekJson<Plan>(ns, PORT.PLAN);
  return !!plan && plan.stop.includes(name);
}

/** Money a module may spend right now: (cash - reserve) * fraction. */
export function spendable(cash: number, fraction: number, ns: NS): number {
  const plan = peekJson<Plan>(ns, PORT.PLAN);
  const reserve = plan?.moneyReserve ?? 0;
  return Math.max(0, (cash - reserve) * fraction);
}
