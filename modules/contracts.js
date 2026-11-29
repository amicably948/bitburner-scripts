/**
 * Coding contracts: solves every contract that modules/root.js found and submits the answer.
 * Unknown types are skipped (never guessed); by default a contract's last try is never used.
 *
 * RAM ≈ 16.6 GB (getContract is 15 GB), so this waits for a host with that much free RAM — usually
 * a 32 GB cloud server or an upgraded home. Runs on any host.
 * Requirements: the server table from modules/root.ts. Standalone: `run modules/contracts.js`.
 */
import { PORT, peekJson, report } from "/lib/bus.js";
import { getConfig } from "/lib/config.js";
import { solve } from "/lib/contracts/solvers.js";

const NAME = "contracts";

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const managed = ns.args.includes("--managed");
  const cfg = getConfig(ns).contracts;
  /** @type {import("/lib/bus.js").ServerTable | null} */
  const table = peekJson(ns, PORT.SERVERS);
  if (!table) {
    report(ns, NAME, "blocked", "no server table: run modules/root.js first");
    if (!managed) ns.tprint("contracts: no server table yet. Run modules/root.js first.");
    return;
  }

  /** @type {string[]} */
  const solved = [];
  /** @type {string[]} */
  const skipped = [];
  /** @type {string[]} */
  const failed = [];
  for (const s of table.servers) {
    for (const file of s.contracts) {
      let c;
      try {
        c = ns.codingcontract.getContract(file, s.host);
      } catch {
        continue; // gone since the last scan
      }
      const answer = solve(c.type, c.data);
      if (answer === undefined) {
        skipped.push(`${c.type} (no solver)`);
        continue;
      }
      if (cfg.keepLastTry && c.numTriesRemaining() <= 1) {
        skipped.push(`${c.type} (last try)`);
        continue;
      }
      const reward = c.submit(/** @type {never} */ (answer));
      if (reward) solved.push(`${c.type}: ${reward}`);
      else failed.push(`${c.type} on ${s.host} (${file})`);
    }
  }

  const parts = [`${solved.length} solved`];
  if (failed.length) parts.push(`${failed.length} FAILED: ${failed.join("; ")}`);
  if (skipped.length) parts.push(`${skipped.length} skipped: ${skipped.join("; ")}`);
  report(ns, NAME, failed.length ? "error" : "idle", parts.join(", "));
  if (!managed || solved.length || failed.length) {
    for (const r of solved) ns.print(r);
    if (!managed) ns.tprint(parts.join(", "));
  }
}
