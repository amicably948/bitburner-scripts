/**
 * Manual-step advice: what you have to do by hand, whether it is ready, and what to type or click.
 *
 * Everything here is pure (no ns calls, 0 GB), so it is unit-tested offline (tools/test/advice.test.js).
 * modules/advisor.js gathers the game state, calls advise(), and handles the notifications.
 *
 * Each item has a status:
 *   now      you can do it right now
 *   saving   you only lack money: shows how much and how long at your current income
 *   waiting  something else has to happen first (a program, a hacking level, root access)
 *
 * Prices and rules were checked against the v3.0.1 source: TOR router $200k, darkweb program prices,
 * home RAM cost = ram * 32000 * 1.58^log2(ram) (times a BitNode multiplier), faction invitation popups.
 */

export const TOR_COST = 200e3;

/** Darkweb programs that open ports, in the order they unlock servers (v3.0.1 prices). */
export const PROGRAMS = [
  { file: "BruteSSH.exe", cost: 500e3 },
  { file: "FTPCrack.exe", cost: 1.5e6 },
  { file: "relaySMTP.exe", cost: 5e6 },
  { file: "HTTPWorm.exe", cost: 30e6 },
  { file: "SQLInject.exe", cost: 250e6 },
];

/** Servers whose backdoor makes a hacking faction invite you. */
export const FACTION_SERVERS = [
  { host: "CSEC", faction: "CyberSec" },
  { host: "avmnite-02h", faction: "NiteSec" },
  { host: "I.I.I.I", faction: "The Black Hand" },
  { host: "run4theh111z", faction: "BitRunners" },
];

/**
 * Cost of doubling home RAM. Multiplied in game by a BitNode modifier (1 in most BitNodes).
 * @param {number} ram GB
 */
export function homeRamCost(ram) {
  return ram * 32000 * Math.pow(1.58, Math.log2(ram));
}

/**
 * @typedef {object} AdviceCtx
 * @property {number} money
 * @property {number} income Dollars per second from scripts (0 if unknown).
 * @property {number} hack Hacking level.
 * @property {number} homeRam GB.
 * @property {boolean} hasTor
 * @property {string[]} programs Port-opening programs owned, e.g. "BruteSSH.exe".
 * @property {string[]} factions Factions joined.
 * @property {import("/lib/bus.js").ServerInfo[]} servers From the server table (may be empty early on).
 * @property {Record<string, boolean>} backdoored Backdoor state of the faction servers.
 */

/**
 * @typedef {object} TodoItem
 * @property {string} id Stable across updates; used to remember what you dismissed or were told.
 * @property {string} title
 * @property {"buy" | "action" | "routine"} kind
 * @property {"now" | "saving" | "waiting"} status
 * @property {number} [cost] Dollars, for purchases.
 * @property {number} [short] Dollars still missing (status "saving").
 * @property {number | null} [eta] Seconds until affordable at the current income; null if unknown.
 * @property {string} [waitingOn] What has to happen first (status "waiting").
 * @property {string} why
 * @property {string[]} steps
 * @property {number} [repeatMin] Routine items come back this many minutes after you mark them done.
 * @property {number} sort Lower comes first within a status.
 */

/**
 * @typedef {object} AdviceCfg
 * @property {number} homeRamTarget
 * @property {number} checkMinutes
 * @property {number} augMinMoney
 */

// ------------------------------------------------------------------------------------------------
// Rules
// ------------------------------------------------------------------------------------------------

/**
 * A purchase: ready when affordable, otherwise "saving" with an ETA, or "waiting" if blocked.
 * @param {AdviceCtx} ctx
 * @param {Omit<TodoItem, "status" | "kind" | "short" | "eta" | "sort"> & { cost: number }} base
 * @param {string} [blockedBy]
 * @returns {TodoItem}
 */
function purchase(ctx, base, blockedBy) {
  /** @type {TodoItem} */
  const item = { ...base, kind: "buy", status: "now", sort: base.cost };
  if (blockedBy) {
    item.status = "waiting";
    item.waitingOn = blockedBy;
  } else if (ctx.money < base.cost) {
    item.status = "saving";
    item.short = base.cost - ctx.money;
    item.eta = ctx.income > 0 ? item.short / ctx.income : null;
  }
  return item;
}

/** @param {AdviceCtx} ctx @returns {TodoItem[]} */
function torRule(ctx) {
  if (ctx.hasTor) return [];
  return [
    purchase(ctx, {
      id: "tor",
      title: "Buy the TOR router",
      cost: TOR_COST,
      why: "Unlocks the dark web, where you buy the programs that open ports on more servers.",
      steps: [
        "Sidebar: City. You start in Sector-12; click 'Alpha Enterprises' (any city's tech store works).",
        "Click 'Purchase TOR router'.",
      ],
    }),
  ];
}

/** Only the cheapest program you don't own yet, so the list stays short. @param {AdviceCtx} ctx @returns {TodoItem[]} */
function programRule(ctx) {
  const next = PROGRAMS.find((p) => !ctx.programs.includes(p.file));
  if (!next) return [];
  const have = PROGRAMS.filter((p) => ctx.programs.includes(p.file)).length;
  const unlocks = ctx.servers.filter((s) => !s.owned && !s.root && s.ports <= have + 1).length;
  const gain =
    ctx.servers.length === 0 ? "" : unlocks > 0 ? ` ${unlocks} more server${unlocks === 1 ? "" : "s"} become hackable.` : " No new server needs it yet.";
  return [
    purchase(
      ctx,
      {
        id: `prog-${next.file}`,
        title: `Buy ${next.file}`,
        cost: next.cost,
        why: `Opens port ${have + 1}.${gain}`,
        steps: ["Sidebar: Terminal.", `Type:  buy ${next.file}`],
      },
      ctx.hasTor ? undefined : "the TOR router",
    ),
  ];
}

/** @param {AdviceCtx} ctx @param {AdviceCfg} cfg @returns {TodoItem[]} */
function homeRamRule(ctx, cfg) {
  if (!(ctx.homeRam >= 1) || ctx.homeRam >= cfg.homeRamTarget) return [];
  const next = ctx.homeRam * 2;
  return [
    purchase(ctx, {
      id: `home-ram-${next}`,
      title: `Upgrade home RAM to ${next} GB`,
      cost: homeRamCost(ctx.homeRam),
      why: "More home RAM lets more modules and hack threads run at once. (Price can differ in some BitNodes: the store shows the real one.)",
      steps: ["Sidebar: City, then 'Alpha Enterprises' (any tech store).", `Click "Upgrade 'home' Computer RAM (${ctx.homeRam} GB -> ${next} GB)".`],
    }),
  ];
}

/** @param {AdviceCtx} ctx @returns {TodoItem[]} */
function backdoorRule(ctx) {
  /** @type {TodoItem[]} */
  const ready = [];
  /** @type {TodoItem[]} */
  const blocked = [];
  const have = PROGRAMS.filter((p) => ctx.programs.includes(p.file)).length;
  FACTION_SERVERS.forEach(({ host, faction }, i) => {
    const s = ctx.servers.find((x) => x.host === host);
    if (!s || ctx.backdoored[host]) return;
    /** @type {TodoItem} */
    const item = {
      id: `backdoor-${host}`,
      title: `Install a backdoor on ${host} (${faction} invitation)`,
      kind: "action",
      status: "now",
      why: `A backdoor on ${host} makes ${faction} invite you.`,
      steps: [
        "Sidebar: Terminal. Paste this as ONE line:",
        "  " + ["home", ...s.path.map((h) => `connect ${h}`), "backdoor"].join("; "),
        "It takes a while to finish; your scripts keep running meanwhile.",
      ],
      sort: i,
    };
    if (!s.root) {
      item.status = "waiting";
      item.waitingOn = `root access (${host} needs ${s.ports} open port${s.ports === 1 ? "" : "s"}; you have ${have} program${have === 1 ? "" : "s"})`;
      blocked.push(item);
    } else if (ctx.hack < s.reqHack) {
      item.status = "waiting";
      item.waitingOn = `hacking level ${s.reqHack} (you are ${ctx.hack})`;
      blocked.push(item);
    } else ready.push(item);
  });
  // Show every ready backdoor, but only the nearest blocked one.
  return [...ready, ...blocked.slice(0, 1)];
}

/** @param {AdviceCtx} ctx @returns {TodoItem[]} */
function joinRule(ctx) {
  return FACTION_SERVERS.filter((f) => ctx.backdoored[f.host] && !ctx.factions.includes(f.faction)).map((f, i) => ({
    id: `join-${f.faction}`,
    title: `Join ${f.faction}`,
    kind: /** @type {const} */ ("action"),
    status: /** @type {const} */ ("now"),
    why: "Joining lets you earn its reputation and buy its augmentations. It's free.",
    steps: [
      "A faction invitation popup normally appears (bottom-left): click Join.",
      `If you missed it: sidebar Factions, then Invitations, then Join ${f.faction}.`,
    ],
    sort: i,
  }));
}

/**
 * Scripts can't read your reputation or augmentations before Source-File 4, so this one is a check-in
 * that comes back every `checkMinutes` after you mark it done.
 * @param {AdviceCtx} ctx @param {AdviceCfg} cfg @returns {TodoItem[]}
 */
function factionCheckRule(ctx, cfg) {
  if (ctx.factions.length === 0) return [];
  /** @type {TodoItem} */
  const item = {
    id: "faction-check",
    title: "Faction check-in: earn reputation, buy augmentations",
    kind: "routine",
    status: "now",
    repeatMin: cfg.checkMinutes,
    why: "Before Source-File 4 scripts can't see your reputation or augmentations, so this is on you.",
    steps: [
      `Sidebar: Factions, then ${ctx.factions[0]}${ctx.factions.length > 1 ? " (or another)" : ""}: start a work type (Hacking Contracts is fine) to earn reputation.`,
      "Same page, Augmentations: buy everything you can afford (best value first).",
      "Once you've bought what you can and gains have slowed: Augmentations tab, Install. That resets your money and servers but keeps these scripts. Then run start.js again.",
      `When you've handled it:  run todo.js done faction-check   (it returns in ${cfg.checkMinutes} min)`,
    ],
    sort: 0,
  };
  if (ctx.money < cfg.augMinMoney) {
    item.status = "waiting";
    item.waitingOn = `about ${fmtMoney(cfg.augMinMoney)} (the cheapest useful augmentations cost roughly that)`;
  }
  return [item];
}

const STATUS_RANK = { now: 0, saving: 1, waiting: 2 };
const KIND_RANK = { action: 0, routine: 1, buy: 2 };

/**
 * All advice for the current state, most urgent first.
 * @param {AdviceCtx} ctx @param {AdviceCfg} cfg @returns {TodoItem[]}
 */
export function advise(ctx, cfg) {
  const items = [
    ...torRule(ctx),
    ...programRule(ctx),
    ...homeRamRule(ctx, cfg),
    ...backdoorRule(ctx),
    ...joinRule(ctx),
    ...factionCheckRule(ctx, cfg),
  ];
  return items.sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.sort - b.sort);
}

// ------------------------------------------------------------------------------------------------
// Remembering what you've been told (dismissals, snoozes, announcements)
// ------------------------------------------------------------------------------------------------

/**
 * @typedef {object} TodoState
 * @property {Record<string, true>} dismissed
 * @property {Record<string, number>} snoozed Item id -> time (ms) until which it is hidden.
 * @property {Record<string, { first: number, last: number, title: string, missed: number }>} shown
 */

/** @returns {TodoState} */
export function emptyState() {
  return { dismissed: {}, snoozed: {}, shown: {} };
}

/**
 * Apply a command from todo.js.
 * @param {TodoState} state @param {{ cmd: string, id: string, minutes?: number }} c @param {TodoItem[]} items @param {number} now
 * @returns {string} A one-line result.
 */
export function applyCommand(state, c, items, now) {
  const item = items.find((i) => i.id === c.id);
  if (c.cmd === "undo") {
    delete state.dismissed[c.id];
    delete state.snoozed[c.id];
    return `${c.id}: restored`;
  }
  if (c.cmd === "snooze") {
    const m = c.minutes && c.minutes > 0 ? c.minutes : 60;
    state.snoozed[c.id] = now + m * 60_000;
    return `${c.id}: hidden for ${m} min`;
  }
  if (c.cmd === "done") {
    if (item?.repeatMin) {
      state.snoozed[c.id] = now + item.repeatMin * 60_000;
      delete state.shown[c.id];
      return `${c.id}: marked done, it comes back in ${item.repeatMin} min`;
    }
    state.dismissed[c.id] = true;
    return `${c.id}: dismissed for good (use 'run todo.js undo ${c.id}' to bring it back)`;
  }
  return `unknown command ${c.cmd}`;
}

/** Items you haven't dismissed or snoozed. @param {TodoItem[]} items @param {TodoState} state @param {number} now */
export function visible(items, state, now) {
  return items.filter((i) => !state.dismissed[i.id] && !((state.snoozed[i.id] ?? 0) > now));
}

/**
 * Decide what to announce this tick, and update the memory.
 * @param {TodoItem[]} all Every item advise() produced (before hiding dismissed ones).
 * @param {TodoState} state Modified in place.
 * @param {number} now
 * @param {{ remindMinutes: number }} cfg
 * @returns {{ notify: { item: TodoItem, reminder: boolean }[], resolved: string[] }}
 */
export function planNotifications(all, state, now, cfg) {
  const vis = visible(all, state, now);
  /** @type {{ item: TodoItem, reminder: boolean }[]} */
  const notify = [];
  for (const item of vis) {
    const seen = state.shown[item.id];
    if (seen) seen.missed = 0;
    if (item.status !== "now") continue;
    if (!seen) {
      state.shown[item.id] = { first: now, last: now, title: item.title, missed: 0 };
      notify.push({ item, reminder: false });
    } else if (now - seen.last >= cfg.remindMinutes * 60_000) {
      seen.last = now;
      notify.push({ item, reminder: true });
    }
  }
  // Something we announced is gone for good (you did it, or it no longer applies). Wait a few ticks
  // so a momentary gap in the data isn't mistaken for completion.
  /** @type {string[]} */
  const resolved = [];
  const ids = new Set(all.map((i) => i.id));
  for (const [id, seen] of Object.entries(state.shown)) {
    if (ids.has(id)) continue;
    seen.missed = (seen.missed ?? 0) + 1;
    if (seen.missed >= 3) {
      resolved.push(seen.title);
      delete state.shown[id];
    }
  }
  return { notify, resolved };
}

/**
 * How much cash automatic spending (cloud servers, hacknet) should leave alone, so the purchase you're
 * saving for can happen: the cheapest purchase you can afford or will soon. Not forever: only within
 * reach, and only for a while after it becomes affordable.
 * @param {TodoItem[]} items Visible items.
 * @param {TodoState} state @param {number} now
 * @param {{ reserveMaxEtaMinutes: number, reserveGraceMinutes: number }} cfg
 * @returns {{ id: string, amount: number } | null}
 */
export function pickReserve(items, state, now, cfg) {
  const buys = items.filter((i) => i.kind === "buy" && (i.status === "now" || i.status === "saving") && i.cost);
  buys.sort((a, b) => /** @type {number} */ (a.cost) - /** @type {number} */ (b.cost));
  const next = buys[0];
  if (!next) return null;
  if (next.status === "saving") {
    if (next.eta === null || next.eta === undefined || next.eta > cfg.reserveMaxEtaMinutes * 60) return null;
  } else {
    const first = state.shown[next.id]?.first ?? now;
    if (now - first > cfg.reserveGraceMinutes * 60_000) return null;
  }
  return { id: next.id, amount: /** @type {number} */ (next.cost) };
}

// ------------------------------------------------------------------------------------------------
// Text
// ------------------------------------------------------------------------------------------------

/** @param {number} n */
export function fmtMoney(n) {
  const units = [
    [1e12, "t"],
    [1e9, "b"],
    [1e6, "m"],
    [1e3, "k"],
  ];
  for (const [v, u] of /** @type {[number, string][]} */ (units)) if (Math.abs(n) >= v) return `$${(n / v).toFixed(n / v >= 100 ? 0 : 2)}${u}`;
  return `$${Math.round(n)}`;
}

/** @param {number} sec */
export function fmtDuration(sec) {
  if (sec < 90) return `${Math.max(1, Math.round(sec))} s`;
  if (sec < 90 * 60) return `${Math.round(sec / 60)} min`;
  if (sec < 48 * 3600) return `${(sec / 3600).toFixed(1)} h`;
  return `${Math.round(sec / 86400)} days`;
}

/** @param {TodoItem} i */
function money(i) {
  return i.cost ? ` (${fmtMoney(i.cost)})` : "";
}

/**
 * One item as lines of text.
 * @param {TodoItem} i @param {{ steps?: boolean, reminder?: boolean }} [o]
 * @returns {string[]}
 */
export function formatItem(i, o = {}) {
  const withSteps = o.steps ?? i.status === "now";
  if (i.status === "saving") {
    const when = i.eta === null || i.eta === undefined ? "income unknown yet" : `about ${fmtDuration(i.eta)} at your current income`;
    return [`SOON   ${i.title}${money(i)}: ${fmtMoney(i.short ?? 0)} more needed, ${when}`];
  }
  if (i.status === "waiting") return [`LATER  ${i.title}${money(i)}: needs ${i.waitingOn}`];
  const lines = [`${o.reminder ? "REMINDER " : "NOW    "}${i.title}${money(i)}`];
  if (withSteps) {
    lines.push(`  Why: ${i.why}`);
    let n = 0;
    for (const s of i.steps) {
      // A step starting with two spaces is a command to copy: show it as-is, unnumbered.
      if (s.startsWith("  ")) lines.push(`     ${s.trim()}`);
      else lines.push(`  ${++n}. ${s}`);
    }
  }
  return lines;
}

/**
 * The whole list for a tail window or `run todo.js`.
 * @param {{ items: TodoItem[], money: number, income: number }} todo
 * @returns {string[]}
 */
export function formatList(todo) {
  const now = todo.items.filter((i) => i.status === "now");
  const rest = todo.items.filter((i) => i.status !== "now");
  /** @type {string[]} */
  const out = [`Cash ${fmtMoney(todo.money)}, income ${todo.income > 0 ? fmtMoney(todo.income) + "/s" : "not known yet"}`, ""];
  if (now.length === 0) out.push("Nothing for you to do right now.");
  for (const i of now) out.push(...formatItem(i), "");
  if (rest.length) out.push("Coming up:");
  for (const i of rest) out.push(...formatItem(i));
  return out;
}
