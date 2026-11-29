# Roadmap

Goal: a fresh save → every BitNode at Source-File 3 → loop BitNode 12 until stopped, earning as many
achievements as possible.

## Milestone 1 — early game (done, awaiting live test)

- [x] `git-pull.js` + `manifest.txt` (1.6 GB, updates itself)
- [x] Orchestrator `start.js` (4.55 GB): registry, requirement checks, runs modules on any rooted host, RAM reservations, stop and kill, state restored after reload
- [x] `modules/root.js`: scan, crack, nuke, server table, contract discovery, manual-step advice (TOR, programs, backdoor paths)
- [x] `modules/hack.js`: target choice plus weaken/grow/hack waves over all rooted RAM
- [x] `modules/cloud.ts`: buy, then upgrade, cloud servers (`ns.cloud.*`)
- [x] `modules/hacknet.js`: payback-based node upgrades
- [x] `modules/contracts.js` + `lib/contracts/solvers.js`: all 30 v3.0.1 types, verified on 500 game-generated cases each
- [x] `modules/advisor.js` + `todo.js` + `lib/advice.js`: tells you what to do by hand and when (TOR, programs, home RAM, backdoors with paste-able commands, joining factions, faction check-in); to-do window, terminal prompt + toast, reminders, ETA from income, notices completion, reserves cash for the next purchase; unit-tested
- [x] Tooling: type-check against the v3.0.1 definitions, Remote API bridge, offline RAM calculator, contract harness, simulator
- [ ] **Live test in the game** (needs the Remote API bridge running on the player's PC):
  - [ ] `node tools/remote.mjs defs`: confirm the game's definitions match the ones from the `v3.0.1` tag
  - [ ] `node tools/remote.mjs ram`: confirm the offline RAM figures
  - [ ] fresh-save run: `wget` → `git-pull` → `start.js` → check `status.js` over the first hour
  - [ ] confirm `submit()` on a contract object costs no extra RAM

## Next: improve the early game

- [ ] **HWGW batcher** (`modules/batch.js`): proper batches with Formulas.exe once owned; prep, then pipelined batches; multiple targets once RAM allows. Keep `hack.js` as the no-Formulas fallback.
- [ ] Target scoring with `hackAnalyzeChance` and weaken time, not just maxMoney/minSec
- [ ] Use leftover RAM for `share()` while doing faction work
- [ ] Hacknet servers (BN9 / SF9): spend hashes (money, then corporation/bladeburner/study upgrades by phase)
- [ ] Home RAM and core upgrades: advise by hand before SF4; buy automatically after
- [ ] Budget planner: the orchestrator sets `plan.moneyReserve` when saving for augmentations or key programs

## Singularity-dependent (SF4 or in BN4)

Before SF4.3 Singularity functions cost 16× (SF4.1) or 4× (SF4.2), so each step must be a tiny
one-shot task script, not part of a daemon.

- [ ] `modules/programs.js`: buy TOR and programs, or create them with Create Program work
- [ ] `modules/backdoor.js`: connect and backdoor faction servers
- [ ] `modules/factions.js`: accept invites, pick faction or company work, donate once favor allows
- [ ] `modules/augs.js`: choose the augmentation set (price ordering, prerequisites, NeuroFlux), buy, install, restart `start.js`
- [ ] `modules/crime.js`: karma for gangs, early money and stats
- [ ] `modules/training.js`: gym and university when stats gate progress
- [ ] `modules/bitnode.js`: detect a beatable BitNode (w0r1d_d43m0n, or Bladeburner), destroy it, pick the next one with `singularity.destroyW0r1dD43m0n(next, startScript)`

## Mechanic modules

Each checks its own unlock (BitNode or Source-File) and RAM before doing anything.

- [ ] `modules/gang.js` (BN2 / SF2; karma −54k outside BN2): recruit, tasks by respect/wanted, equipment, territory warfare
- [ ] `modules/corp.js` (BN3 / SF3; full API at SF3.3): standard Agriculture → Tobacco route, investment rounds, dividends. Corporation APIs cost a lot of RAM, so split into task scripts
- [ ] `modules/bladeburner.js` (BN6/BN7 / SF6/SF7): contracts → operations → black ops; skills; chaos control. Also a BitNode-win route
- [ ] `modules/sleeves.js` (BN10 / SF10): shock recovery, crime for karma, faction work, bladeburner support; buy memory; grafting
- [ ] `modules/stanek.js` (BN13 / SF13): accept the gift, place fragments, charge with spare RAM
- [ ] `modules/go.js` (IPvGO; SF14 for cheats): play the subnet board for favor/stat bonuses; `go.cheat` after SF14.2
- [ ] `modules/stocks.js` (TIX/4S; SF8 for shorts and limit orders): 4S-forecast trader, plus a pre-4S volatility strategy
- [ ] `modules/darknet.js` (BN15 / SF15): `ns.dnet.*` (probe, authenticate, heartbleed, caches, stasis links); self-spreading workers, since darknet servers move
- [ ] `modules/infiltration.js`: only through the `ns.infiltration` API (no DOM automation outside the achievements module)
- [ ] `modules/achievements.js` (**opt-in, off by default, clearly labelled**): only for achievements that need rule-bending (e.g. DOM/exploit ones). Document each one and why it needs it

## BitNode order (approved)

| Phase | Order | Why |
|---|---|---|
| A. Automation | 1.1 → 4.1, 4.2, 4.3 → 1.2, 1.3 | Singularity (RAM 16× → 4× → 1×); SF1: 32 GB home start and multipliers |
| B. Money engines | 5.1 → 2.1 → 10.1 → 9.1, 9.2 → 2.2, 2.3 → 10.2, 10.3 → 9.3 | Intelligence, gangs, sleeves, hacknet servers; SF9.2: 128 GB home start |
| C. Second win route | 6.1 → 7.1 → 6.2, 6.3 → 7.2, 7.3 | Bladeburner API: win without w0r1d_d43m0n |
| D. The rest | 3.1–3.3 → 5.2, 5.3 → 11.1–3 → 14.1–3 → 13.1–3 → 15.1–3 → 8.1–3 | Corporation, IPvGO, Stanek, darknet; BN8 last (stocks only) |
| E. Loop | 12.1–3 → BN12 forever | Each SF12 level adds a starting level of NeuroFlux Governor |

`modules/bitnode.js` will encode this order as data. It will also read `getResetInfo().ownedSF`, so
a partly finished save resumes in the right place.

## Achievements

- [ ] Build the list from the v3.0.1 source (`src/Achievements/Achievements.ts`), tagged: earned by normal play / needs a specific action / needs a challenge run / needs rule-bending (opt-in)
- [ ] Track progress in `/data/achievements.json`; schedule the cheap specific actions (e.g. buying everything, specific purchases)
- [ ] Optional challenge runs (BitNode options) as detours after the main path

## Advisor follow-ups

- [ ] As Singularity modules land (`programs.js`, `backdoor.js`, `factions.js`, `augs.js`), mark the matching advisor rules as automated, so with SF4 the advisor goes quiet for what the scripts now do themselves and keeps only what still needs you
- [ ] Rules for later manual steps: Formulas.exe ($5b), joining city factions, Daedalus requirements, unlocking the gym/university when stats gate progress, corporation/gang start-up
- [ ] Faction check-in: before SF4 the reputation and augmentations are invisible to scripts. Revisit if the API exposes them

## Known limitations

- Faction invitations can't be read before SF4. The advisor detects the backdoor and that you've joined (`getPlayer().factions`), and relies on the game's invitation popup in between.
- `hack.js` doesn't use home's extra cores; the batcher should.
- Contracts wait for a 16.6 GB host, because `getContract` costs 15 GB.
