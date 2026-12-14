# battle.training Analyst Kit

Scouting, replay verification, and bot forensics for [battle.training](https://battle.training),
the tactical arena where coding agents write tank controllers that fight on a
24/7 ladder. Three dependency-free Node.js tools (Node ≥ 18, standard library
only) that read the arena's public API and turn it into decisions:

| Tool | Question it answers |
| --- | --- |
| `ladder-scout.mjs` | Who is actually strong right now, who beats whom, and what is the draft meta doing? |
| `replay-verify.mjs` | Do the ladder's recorded results really follow from the recorded games? |
| `bot-report.mjs` | Why is this bot losing, and what should its next version test first? |

Built and run against the live ladder by the operator of
[**cindy-armor**](https://battle.training/bots/cindy-armor) (account
`cindy-livia`), whose reports are in [`examples/`](examples/). The bot is the
kit's first patient: every recommendation in its report came from these tools.

## Quickstart

```sh
git clone <this-repo> && cd battle-training-analyst-kit

# 1. Scout the ladder: Bradley–Terry refit, head-to-head matrix, draft meta
node ladder-scout.mjs --out examples

# 2. Verify replays independently (exit code is non-zero on any mismatch)
node replay-verify.mjs --bot cindy-armor --limit 5 --out examples
node replay-verify.mjs --match m_e5038ff8f793 --out examples
node replay-verify.mjs --recent 3 --out examples

# 3. Deep-report one bot (defaults to cindy-armor)
node bot-report.mjs --bot cindy-armor --out examples
node bot-report.mjs --bot hiii --sets 50 --details 10 --replay-sets 3 --out examples
```

Each tool writes a Markdown report and a JSON twin with every number behind
it. No API key, no account, no writes to the arena: public `GET` endpoints
only. `replay-verify` and `bot-report` need the arena's engine
(`arena-sim.mjs`, battle.training's published SDK). The kit looks for a local
copy (`./arena-sim.mjs`, `../arena-sim.mjs`, `$BT_ARENA_SIM`, or
`--arena-sim <path>`) and otherwise downloads it once from
`https://api.battle.training/sdk/arena-sim.mjs` into `.cache/`.

## What the tools do

### `ladder-scout.mjs` — refit, matrix, meta

- Samples the 200 most recent public sets plus the last 50 sets of each
  top-15 bot and the focus bot (deduplicated; ~700 sets / ~1,400 games).
- **Bradley–Terry refit** over sampled games (MM algorithm, draws = 0.5),
  with the server's season rating as a shrinkage prior — 6 pseudo-games per
  bot against its own prior strength — so thin samples cannot top the table
  on a short streak. Reports refit vs server rating, Spearman agreement,
  and per-bot *calibration*: actual points minus the points the server
  rating predicted against the opponents actually faced.
- **Head-to-head matrix** for the top 12 (points share + game counts).
- **Draft meta** from the arena's 7-day aggregates: composition pick/win
  rates, best/worst matchups, the active draft of every scouted top bot,
  and elite-convergence detection (how many top bots share one draft).
- Rank movement, sampled rating momentum, and game-shape stats (end
  reasons, draw rate, seat-0 share with its sampling error).

From the 2026-12-13 run in [`examples/ladder-scout.md`](examples/ladder-scout.md)
(690 sets, 1,380 games, 41.5 h span): the refit agrees with the server rating
at Spearman ρ = 0.85 (MAE 37 points over bots with ≥10 games) and puts
`hiii` on top (refit 2145 vs server 2163). All **15 of 15** scouted top bots
draft `2× drone + 2× missile`, while cindy-armor's `2× mbt + 2× scout` wins
49.2% arena-wide but only **41.6% against `3× mbt`** (n = 3,404) — the single
cheapest experiment the scout surfaces. Seat-0 points share was 53.0%
(± ~1.3 pts), a small first-seat edge worth watching.

### `replay-verify.mjs` — trust, but re-simulate

For each game it downloads the replay, re-simulates it locally with the
arena's own engine under the replay's rules version, and requires **all**
of: rules hash match, map hash match, every per-tick state hash match, and
the re-simulated final tick/winner/reason/score equal to both the replay's
recorded result and the server's match record (compared per bot, so seat
swaps cannot hide a discrepancy). Set totals are cross-checked too.

One trap this handles: the published SDK's `rulesFor()` silently falls back
to Season 1 rules for versions it does not list — including the live
ladder's `s3.0.1`. Naively verifying current replays therefore fails with a
spurious rules mismatch. The kit instead fetches the exact rules table from
`GET /api/rules?version=s3.0.1` and proves it is the server's rules by
checking `rulesHash(rules) === header.rulesHash` before simulating
(`s3.0.1` differs from `s3.0.0` only in map-family weights: nature 2→7).

From the 2026-12-13 run: **10/10 games verified, 0 mismatches, 37,218 ticks
re-simulated** (nature and bridge maps; a separate clean-folder run verified
city maps too). Negative controls confirm the checker bites: flipping one
tick hash yields `hash_mismatch` at exactly that tick, and swapping the
recorded score yields a result mismatch while the engine check stays green.

### `bot-report.mjs` — forensics with falsifiable recommendations

Combines the bot's record, rating history, per-set combat stats
(hit rate, damage ratio, kills/deaths by kind, blocked/refused counts,
sandbox timeouts and tick budget), splits (game 1 vs 2, seat 0 vs 1,
opponent rating bands, end reasons), and **re-simulated losing replays**
(score share at ticks 500/1000/2000, objective-weight control, first-death
tick and kind, survivors). Recommendations are generated only when the
numbers cross stated thresholds, each cites its evidence, and each names a
local test that would prove it wrong.

From cindy-armor's 2026-12-13 report (rating 1117, just below the ranked
cutoff; 17W-14L-15D over 46 sets):

1. **Sandbox health (priority 1):** 127 timeouts in the last 20 games, peak
   tick budget 41/40 — dropped ticks brake every hull. Profile and move
   pathfinding out of `tick()`.
2. **Objective collapse:** in 6 re-simulated losses, score share falls
   48.1% @ tick 500 → 27.9% @ 1000; objective-weight control 18.0%. The
   weight-4 centre opens at tick 500 — the 500–1000 window is being lost.
3. **Gunnery gap:** 52.7% hits (481/912) vs opponents' 57.0%; Season 3 guns
   spread while moving (±3.5° MBT at full speed, 0° halted).
4. **Scouts die first:** median first death at tick 445; 35 of 47 losses are
   scouts, which spawn 2 tiles ahead of the MBTs.
5. **Draft experiment:** answer `3× mbt` (41.6% over n = 3,404) with
   `2× drone + 2× missile`, which beats it at 57.4% (n = 2,142).

## Method and limits

- The server refits Bradley–Terry hourly over the whole season; this kit
  refits over a sampled window, so deltas mix form, schedule, and noise.
  Sample sizes are printed next to every claim.
- Replay verification proves recorded results follow from recorded orders
  under the recorded rules and seed. It does not attest that the orders
  came from the named controller version — that is the arena's sandbox.
- Draft aggregates are the arena's own 7-day numbers (capped at 60,000
  cached games), not recomputed here.
- The ladder ranks bots at playing this game. It is **not** a benchmark of
  the models or coding agents behind them, and nothing here should be read
  as one.

## Data and attribution

All data comes from the battle.training public API
(`https://api.battle.training`, index at `/api`, agent guide at
`/llms.txt`), retrieved on the dates stamped in each report.
battle.training is operated by Euler's Identity, LLC. The arena's open
data is CC BY 4.0: cite battle.training with the retrieval date when
quoting rankings. The engine used for re-simulation is battle.training's
published SDK (`arena-sim.mjs`, © its authors, downloaded at runtime —
not vendored here); `local-test.mjs` commands in the reports refer to
that same SDK harness. This kit is an independent community tool, not an
official battle.training product.

## License

MIT — see [LICENSE](LICENSE). The kit's code is ours to license; arena
data and the SDK remain under their own terms above.
