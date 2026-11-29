# bitburner-scripts

An automation suite for **Bitburner v3.0.1** (Steam). The goal: take a brand-new save through every
BitNode to Source-File level 3, then loop BitNode 12, earning as many achievements as possible along
the way. Everything runs in the game as TypeScript (`.ts`) files, with no build step.

**Status: first milestone.** The orchestrator plus early-game modules: rooting, hacking, cloud
servers, hacknet nodes and coding contracts. Everything else is on the roadmap in [TODO.md](TODO.md).

## Install (in the game)

Enter these commands **one at a time**. Pasting several lines at once joins them into a single
command, and `wget` then fails with "Incorrect usage".

1. In the game's terminal, download the updater:
   ```
   wget https://raw.githubusercontent.com/amicably948/bitburner-scripts/main/git-pull.ts git-pull.ts
   ```
   (Or `nano git-pull.ts`, paste the file's contents, and save.)
2. Download everything else:
   ```
   run git-pull.ts
   ```
3. Start the orchestrator:
   ```
   run start.ts
   ```

To update later, run `kill start.ts`, then `run git-pull.ts`, then `run start.ts`. `git-pull.ts`
updates itself as well. Your settings and state in `/data/` are never touched.

If `git-pull` reports old versions straight after a push, wait a few minutes:
raw.githubusercontent.com caches files briefly.

## What happens

`start.ts` (the orchestrator, 4.55 GB) checks every 2 seconds which modules can run. It starts each
one on home or on any rooted server with free RAM, copying the module and `lib/` there first.

| Module | What it does | RAM | Runs |
|---|---|---|---|
| `modules/root.ts` | Scans the network, opens ports, nukes everything possible, finds contracts | 3.10 GB | every 30 s |
| `modules/hack.ts` | Picks the best target; runs weaken/grow/hack waves across all rooted RAM | 5.60 GB | always |
| `modules/cloud.ts` | Buys cloud servers, then doubles the smallest one's RAM | 5.75 GB | every 20 s |
| `modules/hacknet.ts` | Buys the hacknet upgrade with the fastest payback (≤ 2 h) | 7.95 GB | every 20 s |
| `modules/contracts.ts` | Solves all 30 contract types; never guesses, never uses a contract's last try | 16.60 GB | every 60 s |

On a fresh save, home has only 8 GB, so the orchestrator runs on home and the other modules move to
servers like `foodnstuff` (16 GB) once they are rooted. Contracts need a 16.6 GB host, so they start
once you have a 32 GB cloud server or more home RAM.

### Things you do by hand (until Source-File 4)

Without Singularity, scripts can't buy TOR, buy programs, install backdoors, join factions or
install augmentations. When one of these is worth doing, the orchestrator prints it once:

```
ACTION NEEDED (root): Buy the TOR router ($200k) at a tech store (City → Alpha Enterprises in Sector-12), ...
ACTION NEEDED (root): Type `buy BruteSSH.exe` in the terminal ($500k).
ACTION NEEDED (root): Backdoor CSEC (CyberSec) if you haven't: paste  home; connect joesguns; connect CSEC; backdoor
```

`run status.ts` shows every module's state and the current list of actions.

### Settings

Create `/data/config.json` on home with only the keys you want to change. Defaults are in
[lib/config.ts](lib/config.ts). For example:

```json
{ "modules": { "hacknet": false }, "cloud": { "spendFraction": 0.25 }, "homeReserveGb": 16 }
```

The orchestrator rereads the file every pass. Disabling a module stops it: it is asked to stop first,
then killed after 30 s.

### Running a module on its own

Every module checks its own requirements and can be run by hand, e.g. `run modules/root.ts` or
`run modules/hack.ts --target n00dles`. A module that can't run prints why and exits.

## How it fits together

- **`lib/` makes no ns calls.** The game charges RAM for every ns function a script references,
  including through imports, so shared code stays free to import.
- **Shared state lives on ports, backed by files.** `ns.read` only sees files on the host a script runs
  on, but modules run on any server. Live state is therefore on ports, which every host can see
  ([lib/bus.ts](lib/bus.ts)): the server table, facts, the plan and a status queue. The orchestrator
  saves these to `/data/*.json` on home and restores them after a reload or augmentation install.
- **The registry** ([lib/registry.ts](lib/registry.ts)) lists each module with its script, kind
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
npm run check        # type-check against the v3.0.1 definitions, manifest up to date, contract tests
```

`npm run manifest` regenerates `manifest.txt` after adding or removing files. `git-pull.ts`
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
