/**
 * Downloads (or updates) every script in this repo into your game. First install, one command:
 *   wget https://raw.githubusercontent.com/amicably948/bitburner-scripts/main/git-pull.js git-pull.js
 * or: nano git-pull.js, paste this file, save. Then:  run git-pull.js
 * After that, `run git-pull.js` updates everything, including itself.
 *
 * Options:
 *   --branch <name>   download from another branch (default main)
 *
 * RAM: 1.6 GB (wget is free), so it runs even next to the orchestrator on an 8 GB home.
 * Your /data/ folder (settings, state) is never touched. Running scripts keep their old code until
 * restarted: kill start.js, then run start.js.
 */

const REPO = "amicably948/bitburner-scripts";

/** @param {NS} ns */
export async function main(ns) {
  const flags = ns.flags([["branch", "main"]]);
  const base = `https://raw.githubusercontent.com/${REPO}/${flags.branch}/`;
  // raw.githubusercontent.com caches files for a few minutes; a changing query string usually skips that.
  const bust = `?t=${Date.now()}`;

  if (!(await ns.wget(base + "manifest.txt" + bust, "manifest.txt"))) {
    ns.tprint(`ERROR: could not download ${base}manifest.txt. Check the repo is public and the branch exists.`);
    return;
  }
  const files = ns
    .read("manifest.txt")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));

  /** @type {string[]} */
  const failed = [];
  for (const file of files) {
    if (!(await ns.wget(base + file + bust, file))) failed.push(file);
  }
  ns.tprint(`git-pull: ${files.length - failed.length}/${files.length} files updated from ${REPO}@${flags.branch}.`);
  if (failed.length) ns.tprint(`ERROR: failed to download: ${failed.join(", ")}`);
  else ns.tprint("Next: run start.js   (if it is already running: kill start.js, then run start.js)");
}
