/** Worker: one weaken() against args[0] after an optional delay args[1] (ms). args[2] is a unique tag. */
import type { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  await ns.weaken(String(ns.args[0]), { additionalMsec: Number(ns.args[1] ?? 0) });
}
