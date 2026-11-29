/**
 * The list of modules the orchestrator knows about, and what each needs before it can run.
 *
 * This file deliberately makes no ns calls: the orchestrator imports it, and anything here that
 * touched ns would add to the orchestrator's RAM. Each module ALSO checks its own requirements when
 * it starts (using the same functions), so it is safe to `run` any module by hand.
 */
import type { Facts, ServerTable } from "/lib/bus.ts";

export interface Requirement {
  /** Why the module can't run yet. */
  reason: string;
  /** What you can do about it, if anything. */
  action?: string;
}

export interface ModuleDef {
  name: string;
  script: string;
  /** daemon: started once, kept alive. periodic: started every intervalMs, does one pass, exits. */
  kind: "daemon" | "periodic";
  intervalMs?: number;
  /** Lower starts first and wins RAM contention. */
  priority: number;
  /** Must run on home (e.g. it reads files only home has). Otherwise any rooted host. */
  homeOnly?: boolean;
  requires: (f: Facts, s: ServerTable | null) => Requirement | null;
}

const none = () => null;

export const MODULES: ModuleDef[] = [
  { name: "root", script: "/modules/root.ts", kind: "periodic", intervalMs: 30_000, priority: 0, requires: none },
  {
    name: "hack",
    script: "/modules/hack.ts",
    kind: "daemon",
    priority: 1,
    requires: (_f, s) => (s && s.servers.some((x) => x.root && !x.owned && x.maxMoney > 0) ? null : { reason: "no rooted target yet (waiting for root)" }),
  },
  { name: "cloud", script: "/modules/cloud.ts", kind: "periodic", intervalMs: 20_000, priority: 2, requires: none },
  { name: "hacknet", script: "/modules/hacknet.ts", kind: "periodic", intervalMs: 20_000, priority: 3, requires: none },
  {
    name: "contracts",
    script: "/modules/contracts.ts",
    kind: "periodic",
    intervalMs: 60_000,
    priority: 4,
    requires: (_f, s) => (s && s.servers.some((x) => x.contracts.length > 0) ? null : { reason: "no contracts found" }),
  },
];

export function moduleByName(name: string): ModuleDef | undefined {
  return MODULES.find((m) => m.name === name);
}

/** Source-File level helper (0 if not owned). The current BitNode counts as owning its SF. */
export function sfLevel(f: Facts, n: number): number {
  return Math.max(f.sf[n] ?? 0, f.bitnode === n ? 1 : 0);
}

/** Whether Singularity functions are usable (in BN4 or with SF4). */
export function hasSingularity(f: Facts): boolean {
  return sfLevel(f, 4) > 0;
}
