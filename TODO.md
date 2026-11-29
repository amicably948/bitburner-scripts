# Roadmap

Goal: a fresh save → every BitNode at Source-File 3 → loop BitNode 12 until stopped, earning as many
achievements as possible.

## Milestone 1 — early game (done, awaiting live test)

- [x] `git-pull.ts` + `manifest.txt` (1.6 GB, updates itself)
- [x] Orchestrator `start.ts` (4.55 GB): registry, requirement checks, runs modules on any rooted host, RAM reservations, stop and kill, state restored after reload
- [x] `modules/root.ts`: scan, crack, nuke, server table, contract discovery, manual-step advice (TOR, programs, backdoor paths)
- [x] `modules/hack.ts`: target choice plus weaken/grow/hack waves over all rooted RAM
- [x] `modules/cloud.ts`: buy, then upgrade, cloud servers (`ns.cloud.*`)
- [x] `modules/hacknet.ts`: payback-based node upgrades
- [x] `modules/contracts.ts` + `lib/contracts/solvers.ts`: all 30 v3.0.1 types, verified on 500 game-generated cases each
- [x] Tooling: type-check against the v3.0.1 definitions, Remote API bridge, offline RAM calculator, contract harness, simulator
- [ ] **Live test in the game** (needs the Remote API bridge running on the player's PC):
  - [ ] `node tools/remote.mjs defs`: confirm the game's definitions match the ones from the `v3.0.1` tag
  - [ ] `node tools/remote.mjs ram`: confirm the offline RAM figures
  - [ ] fresh-save run: `wget` → `git-pull` → `start.ts` → check `status.ts` over the first hour
  - [ ] confirm `submit()` on a contract object costs no extra RAM

## Next: improve the early game

- [ ] **HWGW batcher** (`modules/batch.ts`): proper batches with Formulas.exe once owned; prep, then pipelined batches; multiple targets once RAM allows. Keep `hack.ts` as the no-Formulas fallback.
- [ ] Target scoring with `hackAnalyzeChance` and weaken time, not just maxMoney/minSec
- [ ] Use leftover RAM for `share()` while doing faction work
- [ ] Hacknet servers (BN9 / SF9): spend hashes (money, then corporation/bladeburner/study upgrades by phase)
- [ ] Home RAM and core upgrades: advise by hand before SF4; buy automatically after
- [ ] Budget planner: the orchestrator sets `plan.moneyReserve` when saving for augmentations or key programs

## Singularity-dependent (SF4 or in BN4)

Before SF4.3 Singularity functions cost 16× (SF4.1) or 4× (SF4.2), so each step must be a tiny
one-shot task script, not part of a daemon.

- [ ] `modules/programs.ts`: buy TOR and programs, or create them with Create Program work
- [ ] `modules/backdoor.ts`: connect and backdoor faction servers
- [ ] `modules/factions.ts`: accept invites, pick faction or company work, donate once favor allows
- [ ] `modules/augs.ts`: choose the augmentation set (price ordering, prerequisites, NeuroFlux), buy, install, restart `start.ts`
- [ ] `modules/crime.ts`: karma for gangs, early money and stats
- [ ] `modules/training.ts`: gym and university when stats gate progress
- [ ] `modules/bitnode.ts`: detect a beatable BitNode (w0r1d_d43m0n, or Bladeburner), destroy it, pick the next one with `singularity.destroyW0r1dD43m0n(next, startScript)`

## Mechanic modules

Each checks its own unlock (BitNode or Source-File) and RAM before doing anything.

- [ ] `modules/gang.ts` (BN2 / SF2; karma −54k outside BN2): recruit, tasks by respect/wanted, equipment, territory warfare
- [ ] `modules/corp.ts` (BN3 / SF3; full API at SF3.3): standard Agriculture → Tobacco route, investment rounds, dividends. Corporation APIs cost a lot of RAM, so split into task scripts
- [ ] `modules/bladeburner.ts` (BN6/BN7 / SF6/SF7): contracts → operations → black ops; skills; chaos control. Also a BitNode-win route
- [ ] `modules/sleeves.ts` (BN10 / SF10): shock recovery, crime for karma, faction work, bladeburner support; buy memory; grafting
- [ ] `modules/stanek.ts` (BN13 / SF13): accept the gift, place fragments, charge with spare RAM
- [ ] `modules/go.ts` (IPvGO; SF14 for cheats): play the subnet board for favor/stat bonuses; `go.cheat` after SF14.2
- [ ] `modules/stocks.ts` (TIX/4S; SF8 for shorts and limit orders): 4S-forecast trader, plus a pre-4S volatility strategy
- [ ] `modules/darknet.ts` (BN15 / SF15): `ns.dnet.*` (probe, authenticate, heartbleed, caches, stasis links); self-spreading workers, since darknet servers move
- [ ] `modules/infiltration.ts`: only through the `ns.infiltration` API (no DOM automation outside the achievements module)
- [ ] `modules/achievements.ts` (**opt-in, off by default, clearly labelled**): only for achievements that need rule-bending (e.g. DOM/exploit ones). Document each one and why it needs it

## BitNode order (approved)

| Phase | Order | Why |
|---|---|---|
| A. Automation | 1.1 → 4.1, 4.2, 4.3 → 1.2, 1.3 | Singularity (RAM 16× → 4× → 1×); SF1: 32 GB home start and multipliers |
| B. Money engines | 5.1 → 2.1 → 10.1 → 9.1, 9.2 → 2.2, 2.3 → 10.2, 10.3 → 9.3 | Intelligence, gangs, sleeves, hacknet servers; SF9.2: 128 GB home start |
| C. Second win route | 6.1 → 7.1 → 6.2, 6.3 → 7.2, 7.3 | Bladeburner API: win without w0r1d_d43m0n |
| D. The rest | 3.1–3.3 → 5.2, 5.3 → 11.1–3 → 14.1–3 → 13.1–3 → 15.1–3 → 8.1–3 | Corporation, IPvGO, Stanek, darknet; BN8 last (stocks only) |
| E. Loop | 12.1–3 → BN12 forever | Each SF12 level adds a starting level of NeuroFlux Governor |

`modules/bitnode.ts` will encode this order as data. It will also read `getResetInfo().ownedSF`, so
a partly finished save resumes in the right place.

## Achievements

- [ ] Build the list from the v3.0.1 source (`src/Achievements/Achievements.ts`), tagged: earned by normal play / needs a specific action / needs a challenge run / needs rule-bending (opt-in)
- [ ] Track progress in `/data/achievements.json`; schedule the cheap specific actions (e.g. buying everything, specific purchases)
- [ ] Optional challenge runs (BitNode options) as detours after the main path

## Known limitations

- The orchestrator can't detect whether a backdoor is already installed without `getServer` (2 GB), so backdoor advice says "if you haven't". It is shown once per server.
- `hack.ts` doesn't use home's extra cores; the batcher should.
- Contracts wait for a 16.6 GB host, because `getContract` costs 15 GB.
