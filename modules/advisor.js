/**
 * Advisor: tells you which steps you have to do by hand, and when they become possible.
 *
 *  - Prints a prompt in the terminal (and a toast) the moment a step is ready, with exact steps.
 *  - Repeats it every few minutes until you do it, dismiss it or snooze it.
 *  - Keeps a live to-do window (a tail window) showing what's ready now, what's coming and when.
 *  - Notices when you've done something (bought a program, installed a backdoor, joined a faction).
 *  - While you save for your next purchase, tells the orchestrator to keep automatic spending (cloud
 *    servers, hacknet) from eating that money, but only briefly, so ignoring a prompt can't stall you.
 *
 * Commands:  run todo.js   run todo.js done <id>   run todo.js snooze <id> [minutes]   run todo.js undo <id>
 * Standalone: `run modules/advisor.js --once` prints the list and exits.
 * Requirements: none. RAM ≈ 4.5 GB; runs on any host. Settings: "advisor" in /data/config.json.
 */
import { PORT, drainJson, peekJson, publish, report, stopRequested } from "/lib/bus.js";
import { getConfig } from "/lib/config.js";
import { PROGRAMS, FACTION_SERVERS, advise, applyCommand, emptyState, formatItem, formatList, pickReserve, planNotifications, visible } from "/lib/advice.js";

const NAME = "advisor";

/** @typedef {import("/lib/advice.js").TodoItem} TodoItem */
/** @typedef {import("/lib/advice.js").TodoState} TodoState */
/** @typedef {import("/lib/bus.js").ServerTable} ServerTable */

/** @param {NS} ns */
export async function main(ns) {
  ns.disableLog("ALL");
  const flags = ns.flags([
    ["managed", false],
    ["once", false],
  ]);
  /** @type {TodoState} */
  const state = { ...emptyState(), ...(peekJson(ns, PORT.TODO_STATE) ?? {}) };
  let income = 0;
  let tailOpened = false;

  while (true) {
    if (stopRequested(ns, NAME)) {
      report(ns, NAME, "idle", "stopped by orchestrator");
      return;
    }
    const cfg = getConfig(ns);
    const adv = cfg.advisor;
    const now = Date.now();

    // Gather the facts the rules need.
    /** @type {ServerTable | null} */
    const table = peekJson(ns, PORT.SERVERS);
    const servers = table?.servers ?? [];
    const raw = ns.getTotalScriptIncome()[0];
    income = income === 0 ? raw : income * 0.8 + raw * 0.2; // smooth out wave-to-wave noise
    /** @type {Record<string, boolean>} */
    const backdoored = {};
    for (const f of FACTION_SERVERS) {
      const s = servers.find((x) => x.host === f.host);
      if (s?.root) backdoored[f.host] = ns.getServer(f.host).backdoorInstalled === true;
    }
    const ctx = {
      money: ns.getServerMoneyAvailable("home"),
      income,
      hack: ns.getHackingLevel(),
      homeRam: ns.getServerMaxRam("home"),
      hasTor: ns.hasTorRouter(),
      programs: PROGRAMS.filter((p) => ns.fileExists(p.file, "home")).map((p) => p.file),
      factions: /** @type {string[]} */ (ns.getPlayer().factions),
      servers,
      backdoored,
    };
    const all = advise(ctx, adv);

    // Commands from todo.js.
    for (const c of /** @type {{ cmd: string, id: string, minutes?: number }[]} */ (drainJson(ns, PORT.TODO_CMD))) {
      ns.print(applyCommand(state, c, all, now));
    }

    // Announce, remember, and publish.
    const { notify, resolved } = planNotifications(all, state, now, adv);
    for (const { item, reminder } of notify) announce(ns, item, reminder, adv.toast);
    for (const title of resolved) ns.tprint(`Done: ${title}`);
    const items = visible(all, state, now);
    const reserve = pickReserve(items, state, now, adv);
    publish(ns, PORT.TODO, { t: now, money: ctx.money, income, items, reserve });
    publish(ns, PORT.TODO_STATE, state);

    const ready = items.filter((i) => i.status === "now").length;
    report(ns, NAME, "running", ready ? `${ready} step${ready === 1 ? "" : "s"} for you: run todo.js` : "nothing for you to do right now");

    if (flags.once) {
      ns.tprint(formatList({ items, money: ctx.money, income }).join("\n"));
      return;
    }
    if (adv.tail) {
      if (!tailOpened) {
        ns.ui.openTail();
        ns.ui.setTailTitle("To do (by hand)");
        tailOpened = true;
      }
      ns.clearLog();
      for (const line of formatList({ items, money: ctx.money, income })) ns.print(line);
    }
    await ns.sleep(Math.max(1, adv.tickSeconds) * 1000);
  }
}

/**
 * Print a prompt in the terminal, and pop a toast.
 * @param {NS} ns @param {TodoItem} item @param {boolean} reminder @param {boolean} toast
 */
function announce(ns, item, reminder, toast) {
  const lines = formatItem(item, { steps: true, reminder });
  const tail = item.kind === "routine" ? `  Handled it? run todo.js done ${item.id}` : `  Not doing this? run todo.js done ${item.id}   (or: snooze ${item.id} 60)`;
  ns.tprint(["", ...lines, tail].join("\n"));
  if (toast) ns.toast(`${reminder ? "Reminder: " : "To do: "}${item.title}`, "warning", 12_000);
}
