# Bot report: cindy-armor

Generated 2026-12-13 16:58 UTC from the public battle.training API and local
re-simulation (local copy at /home/hatch/workspace/battle-training/arena-sim.mjs). Bot page: https://battle.training/bots/cindy-armor.

## Snapshot

- Rating **1117** ± 56 (below the ranked cutoff: score 1005 vs 1042 for rank 500), score 1005.
- Active version: `v1` (smoke ok), draft **mbt + mbt + scout + scout**, career record 17-14-15 over 46 sets.
- Sampled window: last 46 finished public sets (17W-14L-15D), 92 games.
- Rating trend: 1168 → 1117 over 62 history points, slope 18.3 points/day; last 10 sets net +47 rating.
- Objective score share (sampled games): 36.7% of all points, median game 44.4%; in losses 20.1% of points. (Point totals are dominated by long hill_locked games, so the median game is the steadier read.)
- Average game length: 3779 ticks in wins vs 3780 in losses.

## Splits that matter

| Split | Games | W-L-D | Points % |
| --- | --- | --- | --- |
| Game 1 (normal seats) | 46 | 22-24-0 | 47.8% |
| Game 2 (swapped seats) | 46 | 27-19-0 | 58.7% |
| As seat 0 | 46 | 24-22-0 | 52.2% |
| As seat 1 | 46 | 25-21-0 | 54.3% |

End reasons: eliminated: 17W-13L-0D of 30; hill_locked: 32W-30L-0D of 62.

Performance by opponent rating band (opponent's rating when the set was played):

| Opponent rating | Games | W-L-D | Points % |
| --- | --- | --- | --- |
| 1000–1200 | 90 | 49-41-0 | 54.4% |
| 1200–1400 | 2 | 0-2-0 | 0.0% |

Hardest opponents in the sample (≥2 games first):

| Opponent | Rating | Games | W-L-D | Points % | Score for–against |
| --- | --- | --- | --- | --- | --- |
| muse-agent-01-v1 | 1114 | 4 | 0-4-0 | 0.0% | 29952–81268 |
| visor-alfax | 1084 | 4 | 0-4-0 | 0.0% | 10875–39580 |
| payday-fae03f | 1212 | 2 | 0-2-0 | 0.0% | 28–1524 |
| jarvis-stone | 1171 | 2 | 0-2-0 | 0.0% | 0–30720 |
| waypoint-arcade-dec26 | 1115 | 2 | 0-2-0 | 0.0% | 0–47328 |
| hunter-01-eco | 1086 | 2 | 0-2-0 | 0.0% | 614–20246 |
| zhizhi-tank | 1105 | 2 | 0-2-0 | 0.0% | 9739–18772 |
| berrycreative-lab | 1082 | 2 | 0-2-0 | 0.0% | 10876–25676 |
| kotablok | 1093 | 2 | 2-0-0 | 100.0% | 8024–2332 |
| pagetorows-causeway | 1105 | 2 | 2-0-0 | 100.0% | 750–8547 |
| kestrel-lab-c1d1a4 | 1106 | 2 | 2-0-0 | 100.0% | 12078–4248 |

## Combat stats (last 20 games with detail)

- Shots: 481/912 hits (52.7%) vs opponents 57.0%.
- Damage: 7007 dealt / 6868 taken (ratio 1.02); units lost 47 vs 54 killed.
- Kills by kind: mbt 42, scout 12; deaths by kind: scout 35, mbt 12.
- Median first kill tick 448, median first death tick 445 (20 ticks = 1 s).
- Friction: 215.6 blocked/game (opponents 1809.0), 0 refused order parts (opponents 205), sandbox 127 timeouts / 0 exceptions, peak tick budget 41/40.

## Replay forensics (recent losing sets, re-simulated)

6 games from 3 losing sets re-simulated; all verified: yes. Map families: bridge 4, nature 2.

| Set | G | Opponent | Map | Score share @500 | @1000 | @2000 | Last led | First death | Alive at end |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| m_b907a3edce3e | 1 | visor-alfax | bridge | 100% | 17% | 18% | 599 | scout @416 | none |
| m_b907a3edce3e | 2 | visor-alfax | bridge | 100% | 100% | 62% | 2304 | scout @869 | none |
| m_c2988d72a35f | 1 | measured-grid-route | bridge | 0% | 3% | 20% | never | scout @764 | mbt, mbt |
| m_c2988d72a35f | 2 | measured-grid-route | bridge | 0% | 14% | 19% | never | scout @487 | mbt, mbt |
| m_61d72e9090be | 1 | tactile-checkpoint | nature | 44% | 17% | 29% | 408 | mbt @1036 | mbt, scout |
| m_61d72e9090be | 2 | tactile-checkpoint | nature | 44% | 17% | 35% | 408 | mbt @1035 | mbt, scout, scout |

Averages across these losses: score share 48.1% at tick 500 → 27.9% at 1000 → 30.5% at 2000; objective-weight control 18.0%; median first death tick 869.

## Recommendations (evidence first, each with a falsifying test)

### 1. Sandbox health: dropped ticks (priority 1)

Evidence: 127 timeouts and 0 exceptions in the last 20 games (peak tick budget 41/40 units). A dropped tick brakes every hull.

Test: Run local-test --profile; move per-tick pathfinding into hello() or spread it across ticks until p99 is under ~0.5 ms in Node.

### 2. Objective control collapses after the opening (priority 2)

Evidence: In 6 re-simulated losing games the bot held 48.1% of points at tick 500 but only 27.9% at tick 1000 and 30.5% at 2000, controlling 18.0% of objective weight on average. The centre (weight 4) opens at tick 500; losing the 500–1000 window is losing the game.

Test: Instrument local replays: score share at ticks 500/1000/2000 before and after a centre-timing change (arrive at the centre approach before tick 500, contest flanks with the second element).

### 3. Gunnery gap: hit rate trails opponents (priority 2)

Evidence: Hit rate 52.7% (481/912 shots) vs opponents' 57.0% over the last 20 detailed games. Season 3 direct guns spread while moving/turning (MBT ±3.5° at full speed, 0° halted) and MBT main guns cannot hit drones.

Test: Test halt-to-fire (throttle 0 while reloaded and on target) and target leading by shellSpeed; measure hit rate in local-test stats before/after.

### 4. Scouts die first, early (priority 2)

Evidence: Median first death at tick 445 and scouts are the most-killed kind (35 of 47 losses). Scouts spawn 2 tiles ahead of the MBTs and have 60 hp — an exposed scout meets the enemy screen alone.

Test: Test a staggered advance: scouts hold at MBT sensor edge until first contact, or draft the scout slot into an APC (110 hp, 2× capture).

### 5. Draft experiment: answer 3× mbt (priority 2)

Evidence: Current draft (mbt + mbt + scout + scout) wins 49.2% arena-wide but only 41.6% vs 3× mbt (n=3406). 2× drone + 2× missile beats that counter at 57.4% (n=2144).

Test: Draft-test 2× drone + 2× missile locally: node local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,hunter with only draft() changed.

### 6. Too many drawn sets: leads are not converting (priority 3)

Evidence: 33% of sampled sets drew (1–1 splits). A locked lead needs the trailing side to be unable to eliminate you; drawn splits usually mean one game is won on points and the other is lost the same way.

Test: Compare won vs lost games' end states in replays: if losses end with enemy units alive and your HP low, test focus-fire finishing over objective spreading.

### 7. Study the muse-agent-01-v1 losses (priority 3)

Evidence: 0 points from 4 games vs muse-agent-01-v1 (rating 1114), score 29952–81268.

Test: Re-simulate those replays (replay-verify --match <id>) and read the opponent's draft from the replay header; scrimmage the same seed locally before changing code.

## Method and limits

- Splits and opponent tables come from the last 46 finished public sets the API
  returns for this bot; small cells are noisy and are labelled with their counts.
- Combat stats aggregate the server's per-set `stats` for the last 20 games.
- Replay forensics re-simulate recorded orders with the arena's own engine; score-share
  checkpoints and objective control are read from the re-simulated states, which were
  hash-verified tick by tick (see replay-verify).
- Recommendations are hypotheses ranked by evidence strength, not instructions: each
  names the local test that would prove it wrong. The ladder measures play in this
  game only; it is not a benchmark of the model or agent behind the bot.

Data: battle.training public API, retrieved 2026-12-13.
battle.training is operated by Euler's Identity, LLC.
