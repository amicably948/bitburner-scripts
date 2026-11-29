/**
 * Kills every running script on every server, including the orchestrator, then reports what it did.
 *
 *   run kill-all-scripts.js             kill everything
 *   run kill-all-scripts.js --dry-run   only list what would be killed
 *
 * It scans outward from home, so it reaches every server you can connect to: the starter network,
 * cloud servers and hacknet servers. Home is done first, which stops the orchestrator (start.js)
 * before it can start anything again. This script itself is spared. Your files and settings are not
 * touched: run start.js to start everything again.
 *
 * RAM: 2.5 GB. If it says there isn't enough RAM (an 8 GB home with other things running), run
 * `kill start.js` first, then this.
 */

/** @param {NS} ns */
export async function main(ns) {
  const flags = ns.flags([["dry-run", false]]);
  const dryRun = flags["dry-run"] === true;

  // Every server reachable from home, nearest first (so home comes first).
  /** @type {string[]} */
  const hosts = ["home"];
  for (let i = 0; i < hosts.length; i++) {
    for (const next of ns.scan(hosts[i])) if (!hosts.includes(next)) hosts.push(next);
  }

  let scripts = 0;
  let servers = 0;
  /** @type {string[]} */
  const lines = [];
  for (const host of hosts) {
    const running = ns.ps(host).filter((p) => p.pid !== ns.pid);
    if (running.length === 0) continue;
    // Several instances of one script count as one name in the list, with a multiplier.
    /** @type {Map<string, number>} */
    const byName = new Map();
    for (const p of running) byName.set(p.filename, (byName.get(p.filename) ?? 0) + 1);
    const names = [...byName].map(([name, n]) => (n > 1 ? `${name} x${n}` : name)).join(", ");
    lines.push(`  ${host}: ${running.length} (${names})`);
    scripts += running.length;
    servers++;
    if (!dryRun) ns.killall(host, true);
  }

  if (scripts === 0) {
    ns.tprint(`No other scripts are running on any of the ${hosts.length} servers.`);
    return;
  }
  if (dryRun) {
    ns.tprint(`Dry run: would kill ${scripts} script${scripts === 1 ? "" : "s"} on ${servers} server${servers === 1 ? "" : "s"}:\n${lines.join("\n")}`);
    return;
  }

  // Check, in case something started in between (e.g. a script that launches others).
  let left = 0;
  for (const host of hosts) left += ns.ps(host).filter((p) => p.pid !== ns.pid).length;
  ns.tprint(`Killed ${scripts} script${scripts === 1 ? "" : "s"} on ${servers} server${servers === 1 ? "" : "s"}:\n${lines.join("\n")}`);
  if (left > 0) ns.tprint(`WARNING: ${left} script${left === 1 ? " is" : "s are"} still running. Run kill-all-scripts.js again.`);
  else ns.tprint("Nothing is running now. To start again: run start.js");
}
