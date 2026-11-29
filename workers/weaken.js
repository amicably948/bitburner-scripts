/** Worker: one weaken() against args[0] after an optional delay args[1] (ms). args[2] is a unique tag. */

/** @param {NS} ns */
export async function main(ns) {
  await ns.weaken(String(ns.args[0]), { additionalMsec: Number(ns.args[1] ?? 0) });
}
