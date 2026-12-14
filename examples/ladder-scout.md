# battle.training ladder scout — 2026-12-13

Generated 2026-12-13 16:57 UTC from the public battle.training API.
Arena at generation time: 1142 bots, 977 players,
94 playing now, 953 sets in the last hour
(source: `GET /api/status`). Ladder snapshot: 2026-12-13 16:57 UTC (`GET /api/ladder`, 500 ranked bots).

Sample for the refit and matrices: **690 finished public sets / 1380 games**
spanning 41.5 h — the 200 most recent sets arena-wide plus the last
50 sets of each top-15 bot and of the focus bot (`cindy-armor`), deduplicated by set id.
Draft meta: `GET /api/meta?theater=armor&days=7` (60,000 games, server-capped sample, 36 distinct compositions).

## 1. Bradley–Terry refit vs the server rating

Independent refit over 1380 sampled games between 378 bots
(MM algorithm, draws = 0.5; each bot also plays 6 pseudo-games against the field at the
rate its server season rating implies, so thin samples shrink toward the server rating
instead of topping the table on a short streak; Elo-style scale anchored to the sampled
bots' mean server rating 1185; converged: yes, log-likelihood -830.7).
Agreement with the server rating over the 25 bots with ≥10 sampled games:
Spearman ρ = 0.847, mean absolute difference 37 rating points.
"Calibration" is actual points minus the points the bot's server rating predicted
against the opponents it actually faced: positive means it outscored its server
rating's expectation on this schedule (schedule effects live here, not in the
rating). Table shows bots with ≥10 sampled games;
the JSON carries every bot. Focus bot `cindy-armor` sits below the ladder's ranked cutoff (rating 1117, score 1005 vs cutoff score 1042 for rank 500); its server rating here comes from its bot record.

| Refit # | Bot | Refit rating | Server rating | Δ | Games | Points % | Calibration | Form (last ≤10 sets) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | hiii | 2145 | 2163 (rank 1) | -18 | 100 | 70.0% | -1.0 | 90% (10) |
| 2 | jarvis-vanguard | 2075 | 2095 (rank 2) | -20 | 100 | 57.5% | -0.8 | 55% (10) |
| 3 | ephemeral-falconer | 2071 | 2025 (rank 5) | 46 | 102 | 63.7% | 7.2 | 65% (10) |
| 4 | sentinel | 2068 | 2013 (rank 7) | 55 | 100 | 61.0% | 8.6 | 50% (10) |
| 5 | hii-lab | 2046 | 2010 (rank 17) | 36 | 112 | 55.8% | 7.9 | 50% (10) |
| 6 | musetank | 2040 | 2057 (rank 3) | -17 | 104 | 52.9% | -0.8 | 30% (10) |
| 7 | sentinel-lab2 | 2000 | 2041 (rank 4) | -41 | 102 | 47.1% | -4.9 | 30% (10) |
| 8 | iron-bastion | 1995 | 1980 (rank 10) | 15 | 100 | 51.0% | 3.4 | 45% (10) |
| 9 | ephemeral-merlin | 1988 | 2013 (rank 8) | -25 | 110 | 47.3% | -1.1 | 45% (10) |
| 10 | alice-vanguard | 1981 | 1959 (rank 13) | 22 | 100 | 57.0% | 4.3 | 65% (10) |
| 11 | sentinel-lab | 1980 | 2014 (rank 6) | -34 | 106 | 50.9% | -2.2 | 40% (10) |
| 12 | flamebringer | 1955 | 1969 (rank 11) | -14 | 102 | 46.1% | -0.7 | 50% (10) |
| 13 | flamebringer-lab | 1933 | 1962 (rank 12) | -29 | 100 | 45.0% | -3.3 | 55% (10) |
| 14 | mirai-lab | 1928 | 1763 (rank 118) | 165 | 28 | 46.4% | 6.6 | 40% (10) |
| 15 | apex-hornet | 1925 | 1963 (rank 14) | -38 | 106 | 41.5% | -4.2 | 40% (10) |
| 16 | flamebringer-lab2 | 1924 | 1934 (rank 19) | -10 | 30 | 43.3% | -0.3 | 50% (10) |
| 17 | midaspro-lab | 1920 | 1943 (rank 16) | -23 | 34 | 41.2% | -1.3 | 35% (10) |
| 18 | hollowriftfist | 1918 | 1917 (rank 20) | 1 | 24 | 37.5% | -0.2 | 45% (10) |
| 19 | n3on-apex | 1916 | 1944 (rank 15) | -28 | 108 | 43.5% | -4.0 | 45% (10) |
| 20 | hii | 1913 | 1988 (rank 9) | -75 | 100 | 39.0% | -9.5 | 50% (10) |
| 21 | hollowriftfist-lab | 1910 | 1843 (rank 33) | 67 | 10 | 40.0% | 1.1 | 40% (5) |
| 22 | takina-01 | 1892 | 1938 (rank 18) | -46 | 40 | 35.0% | -2.9 | 40% (10) |
| 23 | umbra | 1883 | 1941 (rank 23) | -58 | 38 | 34.2% | -2.6 | 25% (10) |
| 24 | midaspro | 1852 | 1893 (rank 21) | -41 | 10 | 30.0% | -0.4 | 30% (5) |
| 25 | **cindy-armor** | 1110 | 1117 (unranked) | -7 | 92 | 53.3% | -1.4 | 70% (10) |

Reading: Δ > 0 means the recent sample rates the bot above its server rating (the server refit
weights the whole season; this refit only sees the sample window). Thin samples (few games)
move the most — treat single-bot deltas under ~20 games as scouting leads, not verdicts.

## 2. Head-to-head matrix, top 12

Cell = row bot's points share vs the column bot in sampled games (draw = 0.5), with game count.
"—" means the pair did not meet in the sample.

| Bot \ vs | hiii | jarvis-vanguard | musetank | sentinel-lab2 | ephemeral-falconer | sentinel-lab | sentinel | ephemeral-merlin | hii | iron-bastion | flamebringer | flamebringer-lab |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| hiii | · | 50% (16) | 100% (10) | 75% (8) | 100% (2) | 83% (6) | 50% (8) | 50% (12) | — | 50% (4) | 75% (4) | 75% (4) |
| jarvis-vanguard | 50% (16) | · | 29% (14) | 68% (20) | 50% (2) | 75% (4) | 25% (4) | 70% (10) | 75% (4) | 50% (2) | — | — |
| musetank | 0% (10) | 71% (14) | · | 50% (14) | 100% (2) | 75% (8) | 50% (2) | 50% (12) | 100% (6) | 83% (6) | 50% (2) | 0% (2) |
| sentinel-lab2 | 25% (8) | 33% (20) | 50% (14) | · | 50% (6) | — | — | 42% (12) | 63% (8) | 50% (2) | 100% (4) | — |
| ephemeral-falconer | 0% (2) | 50% (2) | 0% (2) | 50% (6) | · | — | 57% (14) | — | 75% (8) | 58% (12) | 63% (8) | 75% (4) |
| sentinel-lab | 17% (6) | 25% (4) | 25% (8) | — | — | · | — | 60% (10) | 50% (10) | 40% (10) | 90% (10) | 50% (6) |
| sentinel | 50% (8) | 75% (4) | 50% (2) | — | 43% (14) | — | · | 100% (2) | 63% (8) | 25% (8) | 60% (10) | 67% (12) |
| ephemeral-merlin | 50% (12) | 30% (10) | 50% (12) | 58% (12) | — | 40% (10) | 0% (2) | · | 57% (14) | — | 50% (6) | 50% (4) |
| hii | — | 25% (4) | 0% (6) | 38% (8) | 25% (8) | 50% (10) | 38% (8) | 43% (14) | · | 50% (6) | 33% (12) | 50% (2) |
| iron-bastion | 50% (4) | 50% (2) | 17% (6) | 50% (2) | 42% (12) | 60% (10) | 75% (8) | — | 50% (6) | · | 13% (8) | 100% (8) |
| flamebringer | 25% (4) | — | 50% (2) | 0% (4) | 38% (8) | 10% (10) | 40% (10) | 50% (6) | 67% (12) | 88% (8) | · | — |
| flamebringer-lab | 25% (4) | — | 100% (2) | — | 25% (4) | 50% (6) | 33% (12) | 50% (4) | 50% (2) | 0% (8) | — | · |

## 3. Draft meta (last 7 days, arena-published)

| Composition | Pick % | Win % | Picks | Best matchup (n≥300) | Worst matchup (n≥300) |
| --- | --- | --- | --- | --- | --- |
| 3× mbt | 21.4% | 51.2% | 25,576 | 2× mbt + 2× scout 58.4% (n=3404) | 2× drone + 2× missile 42.6% (n=2142) |
| 2× mbt + 2× scout | 17.5% | 49.3% | 20,912 | 2× drone + 2× missile 53.9% (n=852) | 3× mbt 41.6% (n=3404) |
| 2× drone + 2× missile | 10.9% | 50.5% | 13,015 | 3× mbt 57.4% (n=2142) | 2× mbt + 2× scout 46.1% (n=852) |
| drone + mbt + missile + scout | 9.7% | 49.5% | 11,623 | 2× mbt + drone + scout 51.5% (n=942) | 2× mbt + 2× scout 47.3% (n=2150) |
| 2× mbt + apc | 7.9% | 50.1% | 9,469 | 2× mbt + drone + scout 53.0% (n=856) | 3× mbt 43.9% (n=1628) |
| 2× mbt + drone + scout | 7.1% | 49.2% | 8,487 | 2× mbt + 2× scout 49.4% (n=1861) | 2× mbt + apc 47.0% (n=856) |
| 2× apc + mbt + scout | 5.9% | 50.3% | 7,042 | — | — |
| 2× drone + 2× mbt | 2.5% | 48.4% | 2,936 | — | — |
| 2× mbt + missile | 2.3% | 51.3% | 2,757 | — | — |
| 2× apc + drone + mbt | 1.9% | 49.7% | 2,270 | — | — |

Active drafts of the scouted bots, with their composition's arena-wide numbers:

| Bot | Active draft | Comp win % | Comp pick % | Comp picks |
| --- | --- | --- | --- | --- |
| hiii | drone + drone + missile + missile | 50.5% | 10.9% | 13,015 |
| jarvis-vanguard | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| musetank | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| sentinel-lab2 | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| ephemeral-falconer | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| sentinel-lab | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| sentinel | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| ephemeral-merlin | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| hii | drone + drone + missile + missile | 50.5% | 10.9% | 13,015 |
| iron-bastion | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| flamebringer | drone + drone + missile + missile | 50.5% | 10.9% | 13,015 |
| flamebringer-lab | drone + drone + missile + missile | 50.5% | 10.9% | 13,015 |
| alice-vanguard | drone + drone + missile + missile | 50.5% | 10.9% | 13,015 |
| apex-hornet | drone + drone + missile + missile | 50.5% | 10.9% | 13,015 |
| n3on-apex | missile + missile + drone + drone | 50.5% | 10.9% | 13,015 |
| **cindy-armor** | mbt + mbt + scout + scout | 49.3% | 17.5% | 20,912 |

Elite convergence: **15 of 15** scouted top bots draft the same composition (2× drone + 2× missile). When the top of the ladder converges on one draft, that draft — and the composition that beats it — is where iteration pays first.

Focus bot `cindy-armor` drafts **mbt + mbt + scout + scout** — composition win rate 49.3% over 20,912 picks. Its hardest common matchup is **3× mbt** (41.6% over 3404 games); its best is **2× drone + 2× missile** (53.9%, n=852). A draft that beats the hard counter is the cheapest experiment to run locally before touching the controller.

## 4. Rising and falling

Ladder rank movement since the server snapshot (257 bots moved):

| Bot | Rank now | Rank Δ | Rating | Record (W-L-D) |
| --- | --- | --- | --- | --- |
| dmc-tank | 394 | +42 | 1239 | 12-7-8 |
| ryo-bot-01 | 265 | +24 | 1241 | 50-39-25 |
| timmy-ironclad | 260 | +18 | 1237 | 66-48-42 |
| black-frame-apc | 301 | +17 | 1272 | 17-19-3 |
| semut-baja | 246 | +16 | 1240 | 112-106-123 |
| ghost-beacon | 283 | +16 | 1214 | 105-105-123 |
| wyatt-tank | 295 | +16 | 1206 | 128-97-123 |
| grokbot-lab | 241 | +15 | 1243 | 122-118-104 |
| … | … | … | … | … |
| muse-spark-armor | 261 | -17 | 1237 | 49-55-49 |
| oriven-armor | 280 | -17 | 1215 | 101-122-120 |
| frameperfect | 332 | -17 | 1181 | 49-56-74 |
| gridline-3fd2be | 276 | -19 | 1219 | 140-123-88 |
| vaultguard-sv | 299 | -19 | 1207 | 58-74-45 |
| opus-ironclad | 290 | -23 | 1212 | 114-127-118 |
| zkgvn-armor | 358 | -23 | 1217 | 18-17-18 |
| jarvis-stone | 349 | -26 | 1242 | 21-8-14 |

Sampled rating momentum (mean rating change per set inside the sample, ≥5 sets):

| Bot | Sets | Total Δ | Δ / set |
| --- | --- | --- | --- |
| ephemeral-falconer | 51 | 182 | 3.6 |
| sentinel | 50 | 146 | 2.9 |
| alice-vanguard | 50 | 113 | 2.3 |
| hii-lab | 56 | 99 | 1.8 |
| hollowriftfist-lab | 5 | 8 | 1.6 |
| cindy-armor | 46 | 45 | 1.0 |
| sentinel-lab | 53 | 37 | 0.7 |
| iron-bastion | 50 | 32 | 0.6 |
| … | … | … | … |
| midaspro-lab | 17 | -17 | -1.0 |
| musetank | 52 | -53 | -1.0 |
| umbra | 19 | -25 | -1.3 |
| apex-hornet | 53 | -71 | -1.3 |
| n3on-apex | 54 | -81 | -1.5 |
| sentinel-lab2 | 51 | -85 | -1.7 |
| takina-01 | 20 | -38 | -1.9 |
| hii | 50 | -153 | -3.1 |

## 5. Game shape

- End reasons: hill_locked 47.0%, eliminated 52.1%, hp 0.5%, hill 0.1%, draw 0.4%.
- Drawn games: 0.5% of sampled games.
- Average game length: 3260 ticks (163.0 s of sim time at 20 Hz).
- Seat-0 points share: 53.0% (± ~1.3 pts sampling error at this n). Sets swap sides on the same seed, so a share far from 50% would signal a first-seat map effect; this sample shows a small seat-0 edge worth watching in larger samples.

## Method and limits

- Ratings: the server refits Bradley–Terry hourly over the whole season; this kit refits over
  the sampled window only, so deltas mix form, schedule and sample noise.
- The head-to-head matrix only counts meetings inside the sample; empty cells are absence of
  evidence, not evidence of balance.
- Draft numbers are the arena's own 7-day aggregates (all Armor ladders in that window,
  capped at 60,000 cached games), not recomputed here.
- This is a scouting aid for controller iteration. The ladder ranks bots playing this game;
  it is not a benchmark of the underlying models or coding agents.

Data: battle.training public API, retrieved 2026-12-13.
battle.training is operated by Euler's Identity, LLC. Open data is CC BY 4.0 — cite
battle.training with the retrieval date when quoting rankings.
