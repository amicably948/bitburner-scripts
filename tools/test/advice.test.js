/**
 * Tests for lib/advice.js: what the advisor tells you, and when. Run: npm test
 */
import assert from "node:assert/strict";
import { advise, applyCommand, emptyState, fmtDuration, fmtMoney, formatItem, formatList, homeRamCost, pickReserve, planNotifications, visible } from "../../lib/advice.js";

const CFG = { homeRamTarget: 128, checkMinutes: 30, augMinMoney: 7.5e6, remindMinutes: 15, reserveMaxEtaMinutes: 30, reserveGraceMinutes: 20 };
const MIN = 60_000;

const server = (host, o = {}) => ({ host, root: false, maxRam: 16, maxMoney: 1e6, minSec: 1, reqHack: 1, ports: 0, owned: false, path: [host], contracts: [], ...o });
const NET = [
  server("n00dles", { root: true }),
  server("sigma", { ports: 1 }),
  server("joesguns", { root: true }),
  server("CSEC", { ports: 1, reqHack: 54, path: ["joesguns", "CSEC"] }),
  server("hong", { ports: 2 }),
];

/** A state of the world; override what matters. */
const ctx = (o = {}) => ({ money: 0, income: 0, hack: 1, homeRam: 8, hasTor: false, programs: [], factions: [], servers: NET, backdoored: {}, ...o });
const byId = (items, id) => items.find((i) => i.id === id);

let n = 0;
const test = (name, fn) => {
  fn();
  n++;
  if (process.argv.includes("--verbose")) console.log("ok  " + name);
};

// ---- purchases: what, and when -------------------------------------------------------------------

test("fresh save: nothing is ready; the TOR router is the first thing to save for", () => {
  const items = advise(ctx(), CFG);
  assert.equal(items.filter((i) => i.status === "now").length, 0);
  const tor = byId(items, "tor");
  assert.equal(tor.status, "saving");
  assert.equal(tor.cost, 200e3);
  assert.equal(tor.eta, null); // no income yet
  assert.match(formatItem(tor)[0], /income unknown/);
});

test("saving shows how much is missing and how long it takes", () => {
  const tor = byId(advise(ctx({ money: 50e3, income: 1000 }), CFG), "tor");
  assert.equal(tor.short, 150e3);
  assert.equal(tor.eta, 150);
  assert.match(formatItem(tor)[0], /\$150k more needed, about 3 min/);
});

test("TOR becomes a 'now' step once it is affordable, with steps", () => {
  const tor = byId(advise(ctx({ money: 200e3 }), CFG), "tor");
  assert.equal(tor.status, "now");
  const text = formatItem(tor).join("\n");
  assert.match(text, /NOW +Buy the TOR router \(\$200k\)/);
  assert.match(text, /Alpha Enterprises/);
  assert.match(text, /Purchase TOR router/);
});

test("programs wait for TOR, then become ready in order of price", () => {
  const waiting = byId(advise(ctx({ money: 10e6 }), CFG), "prog-BruteSSH.exe");
  assert.equal(waiting.status, "waiting");
  assert.match(waiting.waitingOn, /TOR/);

  const ready = byId(advise(ctx({ money: 600e3, hasTor: true }), CFG), "prog-BruteSSH.exe");
  assert.equal(ready.status, "now");
  assert.match(ready.steps.join(" "), /buy BruteSSH\.exe/);
  assert.match(ready.why, /2 more servers/); // sigma and CSEC need 1 port and aren't rooted yet; hong needs 2

  const next = advise(ctx({ money: 10e6, hasTor: true, programs: ["BruteSSH.exe"] }), CFG);
  assert.ok(byId(next, "prog-FTPCrack.exe"));
  assert.equal(byId(next, "prog-BruteSSH.exe"), undefined);
  assert.equal(next.filter((i) => i.id.startsWith("prog-")).length, 1); // only the next one is listed
});

test("home RAM: cost formula matches the game, and it stops at the target", () => {
  assert.ok(Math.abs(homeRamCost(8) - 1_009_567) < 2000, `8 GB -> 16 GB should cost about $1.01m, got ${homeRamCost(8)}`);
  assert.ok(Math.abs(homeRamCost(16) - 3_190_000) < 20_000);
  const item = byId(advise(ctx({ money: 1.1e6 }), CFG), "home-ram-16");
  assert.equal(item.status, "now");
  assert.ok(!advise(ctx({ homeRam: 128 }), CFG).some((i) => i.id.startsWith("home-ram")));
});

test("purchases are ordered cheapest first, ready ones before the rest", () => {
  const items = advise(ctx({ money: 1.2e6, hasTor: true }), CFG);
  const order = items.map((i) => i.id);
  assert.deepEqual(order.slice(0, 2), ["prog-BruteSSH.exe", "home-ram-16"]); // both affordable: $500k then $1.01m
  assert.ok(items.slice(0, 2).every((i) => i.status === "now"));
});

// ---- backdoors and factions ----------------------------------------------------------------------

test("backdoor: waits for root, then for hacking level, then is ready with a paste-able command", () => {
  const unrooted = byId(advise(ctx({ hack: 100 }), CFG), "backdoor-CSEC");
  assert.equal(unrooted.status, "waiting");
  assert.match(unrooted.waitingOn, /root access.*1 open port.*0 programs/);

  const servers = NET.map((s) => (s.host === "CSEC" ? { ...s, root: true } : s));
  const low = byId(advise(ctx({ servers, hack: 30 }), CFG), "backdoor-CSEC");
  assert.match(low.waitingOn, /hacking level 54 \(you are 30\)/);

  const ready = byId(advise(ctx({ servers, hack: 54 }), CFG), "backdoor-CSEC");
  assert.equal(ready.status, "now");
  assert.ok(ready.steps.includes("  home; connect joesguns; connect CSEC; backdoor"));
  assert.match(formatItem(ready).join("\n"), /\n {5}home; connect joesguns; connect CSEC; backdoor\n/);
});

test("backdoor installed: the step disappears and 'join the faction' appears; joining ends that", () => {
  const servers = NET.map((s) => (s.host === "CSEC" ? { ...s, root: true } : s));
  const done = advise(ctx({ servers, hack: 60, backdoored: { CSEC: true } }), CFG);
  assert.equal(byId(done, "backdoor-CSEC"), undefined);
  const join = byId(done, "join-CyberSec");
  assert.equal(join.status, "now");
  assert.match(join.steps.join(" "), /Invitations/);

  const joined = advise(ctx({ servers, hack: 60, backdoored: { CSEC: true }, factions: ["CyberSec"] }), CFG);
  assert.equal(byId(joined, "join-CyberSec"), undefined);
});

test("only the nearest blocked backdoor is listed, not all four", () => {
  const servers = [...NET, server("avmnite-02h", { ports: 2, reqHack: 202 }), server("I.I.I.I", { ports: 3, reqHack: 340 })];
  const items = advise(ctx({ servers }), CFG);
  assert.equal(items.filter((i) => i.id.startsWith("backdoor-")).length, 1);
});

test("faction check-in: only once you're in a faction, and only when you could afford augmentations", () => {
  assert.equal(byId(advise(ctx(), CFG), "faction-check"), undefined);
  const poor = byId(advise(ctx({ factions: ["CyberSec"], money: 1e6 }), CFG), "faction-check");
  assert.equal(poor.status, "waiting");
  const rich = byId(advise(ctx({ factions: ["CyberSec"], money: 9e6 }), CFG), "faction-check");
  assert.equal(rich.status, "now");
  assert.equal(rich.kind, "routine");
  assert.match(rich.steps.join(" "), /run start\.js/); // reminds you to restart after installing
});

// ---- notifications: when you get told -----------------------------------------------------------

/** Run the notification planner over time. */
function simulate(stepsAt, cfgOver = {}) {
  const state = emptyState();
  const log = [];
  for (const [minute, items] of stepsAt) {
    const r = planNotifications(items, state, minute * MIN, { remindMinutes: 15, ...cfgOver });
    for (const x of r.notify) log.push({ minute, id: x.item.id, reminder: x.reminder });
    for (const t of r.resolved) log.push({ minute, resolved: t });
  }
  return { log, state };
}
const ready = (id, extra = {}) => ({ id, title: id, kind: "action", status: "now", why: "", steps: [], sort: 0, ...extra });

test("you're told once when a step becomes ready, then reminded every 15 minutes", () => {
  const { log } = simulate([
    [0, [ready("a")]],
    [5, [ready("a")]],
    [14, [ready("a")]],
    [15, [ready("a")]],
    [29, [ready("a")]],
    [30, [ready("a")]],
  ]);
  assert.deepEqual(log, [
    { minute: 0, id: "a", reminder: false },
    { minute: 15, id: "a", reminder: true },
    { minute: 30, id: "a", reminder: true },
  ]);
});

test("steps you can't do yet are not announced until they are ready", () => {
  const saving = { ...ready("tor"), status: "saving" };
  const { log } = simulate([
    [0, [saving]],
    [5, [saving]],
    [10, [ready("tor")]],
  ]);
  assert.deepEqual(log, [{ minute: 10, id: "tor", reminder: false }]);
});

test("a step you've done is reported as done, but not on a one-tick glitch in the data", () => {
  const { log } = simulate([
    [0, [ready("a")]],
    [1, []],
    [2, [ready("a")]], // data came back: not 'done'
    [3, []],
    [4, []],
    [5, []], // three misses in a row: done
  ]);
  assert.deepEqual(
    log.map((l) => l.resolved ?? l.id),
    ["a", "a"],
  );
  assert.equal(log[1].resolved, "a");
});

test("dismiss and snooze silence a step; done on a routine item brings it back later", () => {
  const items = [ready("a"), ready("faction-check", { kind: "routine", repeatMin: 30 })];
  const state = emptyState();
  const t0 = 1_000_000;
  applyCommand(state, { cmd: "snooze", id: "a", minutes: 10 }, items, t0);
  assert.deepEqual(
    visible(items, state, t0 + 5 * MIN).map((i) => i.id),
    ["faction-check"],
  );
  assert.deepEqual(
    visible(items, state, t0 + 11 * MIN).map((i) => i.id),
    ["a", "faction-check"],
  );
  applyCommand(state, { cmd: "done", id: "faction-check" }, items, t0);
  assert.equal(state.dismissed["faction-check"], undefined, "routine items are snoozed, not dismissed");
  assert.equal(visible(items, state, t0 + 29 * MIN).some((i) => i.id === "faction-check"), false);
  assert.equal(visible(items, state, t0 + 31 * MIN).some((i) => i.id === "faction-check"), true);
  applyCommand(state, { cmd: "done", id: "a" }, items, t0);
  assert.equal(visible(items, state, t0 + 999 * MIN).some((i) => i.id === "a"), false);
  applyCommand(state, { cmd: "undo", id: "a" }, items, t0);
  assert.equal(visible(items, state, t0 + 999 * MIN).some((i) => i.id === "a"), true);
});

// ---- the money reserve ---------------------------------------------------------------------------

test("reserve: cash for the cheapest purchase you can afford or will soon, not for far-off or ignored ones", () => {
  const cfg = { reserveMaxEtaMinutes: 30, reserveGraceMinutes: 20 };
  const state = emptyState();
  const now = 100 * MIN;

  const far = advise(ctx({ money: 0, income: 10 }), CFG); // TOR in 5.5 hours
  assert.equal(pickReserve(far, state, now, cfg), null);

  const soon = advise(ctx({ money: 100e3, income: 500 }), CFG); // TOR in 200 s
  assert.deepEqual(pickReserve(soon, state, now, cfg), { id: "tor", amount: 200e3 });

  const unknown = advise(ctx({ money: 100e3, income: 0 }), CFG);
  assert.equal(pickReserve(unknown, state, now, cfg), null, "no income known: no promise to keep cash for it");

  const affordable = advise(ctx({ money: 300e3 }), CFG);
  state.shown.tor = { first: now - 5 * MIN, last: now, title: "tor", missed: 0 };
  assert.deepEqual(pickReserve(affordable, state, now, cfg), { id: "tor", amount: 200e3 });
  state.shown.tor.first = now - 25 * MIN; // you've ignored it for 25 minutes: let automatic spending resume
  assert.equal(pickReserve(affordable, state, now, cfg), null);
});

// ---- text ----------------------------------------------------------------------------------------

test("formatting", () => {
  assert.equal(fmtMoney(200e3), "$200k");
  assert.equal(fmtMoney(1.5e6), "$1.50m");
  assert.equal(fmtMoney(250e6), "$250m");
  assert.equal(fmtMoney(5e9), "$5.00b");
  assert.equal(fmtMoney(950), "$950");
  assert.equal(fmtDuration(30), "30 s");
  assert.equal(fmtDuration(600), "10 min");
  assert.equal(fmtDuration(7200), "2.0 h");
  const text = formatList({ items: advise(ctx({ money: 250e3, income: 100 }), CFG), money: 250e3, income: 100 }).join("\n");
  assert.match(text, /Cash \$250k, income \$100\/s/);
  assert.match(text, /NOW +Buy the TOR router/);
  assert.match(text, /Coming up:\n/);
  assert.match(text, /LATER +Buy BruteSSH\.exe \(\$500k\): needs the TOR router/);
  assert.match(text, /SOON +Upgrade home RAM to 16 GB \(\$1\.01m\): \$760k more needed, about 2\.1 h/);
});

console.log(`${n} advice tests passed.`);
