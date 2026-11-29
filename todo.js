/**
 * The manual steps the advisor has worked out for you.
 *
 *   run todo.js                        show what to do now, and what's coming
 *   run todo.js done <id>              dismiss a step (a check-in comes back later); ids are in brackets below
 *   run todo.js snooze <id> [minutes]  hide a step for a while (default 60)
 *   run todo.js undo <id>              bring a dismissed or snoozed step back
 *
 * RAM: 1.6 GB. Reads the advisor's list from a port; commands go to the advisor, which may be running
 * on any server, so they travel by port too.
 */
import { PORT, peekJson } from "/lib/bus.js";
import { formatList } from "/lib/advice.js";

/** @param {NS} ns */
export async function main(ns) {
  const [cmd, id, minutes] = ns.args.map(String);
  /** @type {{ t: number, money: number, income: number, items: import("/lib/advice.js").TodoItem[], reserve: unknown } | null} */
  const todo = peekJson(ns, PORT.TODO);

  if (cmd) {
    if (!["done", "snooze", "undo"].includes(cmd) || !id) {
      ns.tprint("Usage: run todo.js [done <id> | snooze <id> [minutes] | undo <id>]");
      return;
    }
    // Dismissed items aren't in the list, so only warn when the id is unknown AND the list exists.
    if (todo && cmd !== "undo" && !todo.items.some((i) => i.id === id)) {
      ns.tprint(`No step with id '${id}'. Current ids: ${todo.items.map((i) => i.id).join(", ") || "(none)"}`);
      return;
    }
    ns.getPortHandle(PORT.TODO_CMD).write(JSON.stringify({ cmd, id, minutes: minutes ? Number(minutes) : undefined }));
    ns.tprint(`Sent '${cmd} ${id}' to the advisor; it applies within a few seconds.`);
    return;
  }

  if (!todo) {
    ns.tprint("The advisor isn't running yet. Start the orchestrator (run start.js), or run modules/advisor.js --once.");
    return;
  }
  const age = (Date.now() - todo.t) / 1000;
  const lines = formatList(todo);
  // Ids next to each step, for done/snooze.
  const ids = todo.items.filter((i) => i.status === "now").map((i) => i.id);
  if (ids.length) lines.push("", `Step ids: ${ids.join(", ")}   (run todo.js done <id> / snooze <id> 60)`);
  if (age > 60) lines.push("", `Warning: this list is ${Math.round(age)} s old: the advisor may have stopped.`);
  ns.tprint("\n" + lines.join("\n"));
}
