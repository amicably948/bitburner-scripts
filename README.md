# bitburner-scripts

An automation suite for **Bitburner v3.0.1** (Steam). The goal: take a brand-new save through every
BitNode to Source-File level 3, then loop BitNode 12, earning as many achievements as possible along
the way. Everything runs in the game as plain JavaScript (`.js`) files, with no build step. Types live in
JSDoc comments (`/** @param {NS} ns */`), which the game ignores and `npm run check` verifies.

**Status: first milestone.** The orchestrator plus early-game modules: rooting, hacking, cloud
servers, hacknet nodes and coding contracts. Everything else is on the roadmap in [TODO.md](TODO.md).

## Install (in the game)

Enter these commands **one at a time**. Pasting several lines at once joins them into a single
command, and `wget` then fails with "Incorrect usage".

1. In the game's terminal, download the updater:
   ```
   wget https://raw.githubusercontent.com/amicably948/bitburner-scripts/main/git-pull.js git-pull.js
   ```
   (Or `nano git-pull.js`, paste the file's contents, and save.)
2. Download everything else:
   ```
   run git-pull.js
   ```
3. Start the orchestrator:
   ```
   run start.js
   ```

To update later, run `kill start.js`, then `run git-pull.js`, then `run start.js`. `git-pull.js`
updates itself as well. Your settings and state in `/data/` are never touched.

If `git-pull` reports old versions straight after a push, wait a few minutes:
raw.githubusercontent.com caches files briefly.

## What happens

`start.js` (the orchestrator, 4.55 GB) checks every 2 seconds which modules can run. It starts each
one on home or on any rooted server with free RAM, copying the module and `lib/` there first.

| Module | What it does | RAM | Runs |
|---|---|---|---|
| `modules/advisor.js` | Tells you what to do by hand, and when (see below); keeps a to-do window | 4.65 GB | always |
| `modules/root.js` | Scans the network, opens ports, nukes everything possible, finds contracts | 3.10 GB | every 30 s |
| `modules/hack.js` | Picks the best target; runs weaken/grow/hack waves across all rooted RAM | 5.60 GB | always |
| `modules/cloud.ts` | Buys cloud servers, then doubles the smallest one's RAM | 5.75 GB | every 20 s |
| `modules/hacknet.js` | Buys the hacknet upgrade with the fastest payback (≤ 2 h) | 7.95 GB | every 20 s |
| `modules/contracts.js` | Solves all 30 contract types; never guesses, never uses a contract's last try | 16.60 GB | every 60 s |

On a fresh save, home has only 8 GB, so the orchestrator runs on home and the other modules move to
servers like `foodnstuff` (16 GB) once they are rooted. Contracts need a 16.6 GB host, so they start
once you have a 32 GB cloud server or more home RAM.

### Things you do by hand (until Source-File 4)

Without Singularity, scripts can't buy TOR or programs, install backdoors, join factions, or buy and
install augmentations. The **advisor** (`modules/advisor.js`) works out which of these you need to do,
whether you can do it yet, and exactly what to type or click.

- **A to-do window** (a tail window titled "To do (by hand)") stays open. It lists what's ready **now**,
  what's **soon** (with how much cash is missing and how long that takes at your current income), and
  what's **later** (and what it waits for: a program, root access, a hacking level).
- **A prompt in the terminal, and a toast, the moment a step is ready**, with the steps:

  ```
  NOW    Buy the TOR router ($200k)
    Why: Unlocks the dark web, where you buy the programs that open ports on more servers.
    1. Sidebar: City. You start in Sector-12; click 'Alpha Enterprises' (any city's tech store works).
    2. Click 'Purchase TOR router'.
    Not doing this? run todo.js done tor   (or: snooze tor 60)
  ```
- **Reminders** every 15 minutes while a step is ready and you haven't done it.
- **It notices when you've done it** (bought a program, installed a backdoor, joined a faction) and
  prints `Done: ...`. Nothing to tick off.
- **It keeps cash for your next purchase.** While you're saving for it and could afford it within about
  30 minutes, cloud servers and hacknet leave that amount alone (for at most 20 minutes after it becomes
  affordable, so ignoring a prompt never stalls growth).

What it covers: the TOR router, port-opening programs (cheapest next), home RAM upgrades, faction
backdoors (with the exact terminal line to paste), joining the factions that invite you, and a
**faction check-in** every 30 minutes (work for reputation, buy augmentations, install). That last one
can't be detected by scripts before Source-File 4, so you tell it when you've handled it.

`run todo.js` shows the list on demand. Other commands:

```
run todo.js done <id>            dismiss a step (the check-in comes back after 30 min)
run todo.js snooze <id> [min]    hide a step for a while (default 60)
run todo.js undo <id>            bring one back
```

`run status.js` shows every module's state and how many steps are waiting for you. After you install
augmentations the game resets and scripts stop, so run `start.js` again (the check-in step tells you this before you install).

### Settings

Create `/data/config.json` on home with only the keys you want to change. Defaults are in
[lib/config.js](lib/config.js). For example:

```json
{ "modules": { "hacknet": false }, "cloud": { "spendFraction": 0.25 }, "advisor": { "tail": false, "remindMinutes": 30 } }
```

The orchestrator rereads the file every pass. Disabling a module stops it: it is asked to stop first,
then killed after 30 s.

### Running a module on its own

Every module checks its own requirements and can be run by hand, e.g. `run modules/root.js` or
`run modules/hack.js --target n00dles`. A module that can't run prints why and exits.

### Stopping everything

```
run kill-all-scripts.js            kill every running script on every server
run kill-all-scripts.js --dry-run  just list what would be killed
```

It scans outward from `home` (starter network, cloud servers, hacknet servers), stops the orchestrator
first so it can't start anything again, and tells you what it killed. Your files and settings stay;
`run start.js` starts everything again. It needs 2.5 GB: if an 8 GB home is too full for it, run
`kill start.js` first.

## How it fits together

- **`lib/` makes no ns calls.** The game charges RAM for every ns function a script references,
  including through imports, so shared code stays free to import.
- **Shared state lives on ports, backed by files.** `ns.read` only sees files on the host a script runs
  on, but modules run on any server. Live state is therefore on ports, which every host can see
  ([lib/bus.js](lib/bus.js)): the server table, facts, the plan and a status queue. The orchestrator
  saves these to `/data/*.json` on home and restores them after a reload or augmentation install.
- **The registry** ([lib/registry.js](lib/registry.js)) lists each module with its script, kind
  (daemon or periodic), priority and requirements. The orchestrator reads it without importing any
  module, so it never pays a module's RAM.
- **RAM reservations.** If a module doesn't fit anywhere, the orchestrator reserves space on the
  biggest host that could fit it. The hack manager leaves that space free, so the module starts once
  current workers finish.
- **Rules.** Everything plays legitimately. Anything that bends the rules (DOM access, exploit
  achievements) will go only into an opt-in `achievements` module, which is off by default. The
  type-check excludes DOM types, so accidental `document`/`window` use fails it.

## Development

Needs Node 22+.

```bash
npm install
npm run check        # JSDoc type-check against the v3.0.1 definitions, plain-JS check, manifest, contract tests
```

Write types as JSDoc, not TypeScript syntax: the game runs `.js` files exactly as written, and
`npm run check` fails if any in-game file isn't plain JavaScript.

`npm run manifest` regenerates `manifest.txt` after adding or removing files. `git-pull.js`
downloads exactly what it lists.

### Pushing straight into a running game (Remote API)

On the computer running the game:

```bash
node tools/remote.mjs serve --watch
```

In the game, open **Options → Remote API**, set hostname `localhost` and port `12525`, then click
**Connect**. `--watch` pushes every saved change. Other commands, run from a second terminal:

```bash
node tools/remote.mjs push     # push everything in manifest.txt
node tools/remote.mjs defs     # refresh types/NetscriptDefinitions.d.ts from the game
node tools/remote.mjs ram      # the game's own calculateRam for every script
node tools/remote.mjs get data/status.json
```

### Offline checks using the game's own source

`tools/offline/` bundles parts of the official v3.0.1 source, so we can check our scripts without
the game:

```bash
git clone --depth 1 --branch v3.0.1 https://github.com/bitburner-official/bitburner-src ../bitburner-src
npm run offline:setup   # installs esbuild etc. into tools/offline, bundles the game code
npm run ram             # RAM per script from the game's calculator, plus the 8 GB start-up budget
npm run contracts:full  # 500 game-generated cases per contract type, checked by the game's checker
npm run sim             # runs the real scripts on a fake NS / toy network from a fresh 8 GB save
```

The simulator checks behaviour, not the game's economy: scripts start, respect RAM, copy files
before `exec`, recover from a reload, and stop when disabled.
