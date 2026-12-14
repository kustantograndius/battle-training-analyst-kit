#!/usr/bin/env node
// bot-report — one-bot deep report for battle.training.
//
//   node bot-report.mjs [--bot cindy-armor] [--sets 50] [--details 10]
//                       [--replay-sets 3] [--out examples]
//
// Combines the bot's public record (/api/bots/<name>, /history, /opponents,
// /api/matches), per-set combat stats (/api/matches/<id>), and local
// re-simulation of recent losing replays (arena-sim.mjs) into evidence-backed
// iteration recommendations. Every recommendation cites the numbers behind
// it and names a local test that would falsify it. Writes
// <out>/bot-report-<bot>.md + .json.

import {
  apiBot, apiBotHistory, apiBotOpponents, apiMatches, apiMatch, apiLadder, apiMeta,
  getText, loadArenaSim, verifyReplayText, gameWinnerBot, gameScoreFor, botSeat,
  parseArgs, mdTable, num, pct, iso, writeOutputs, SITE,
} from "./lib.mjs";

const args = parseArgs(process.argv.slice(2), { bot: "cindy-armor", sets: 50, details: 10, replaySets: 3, out: "examples" });
const BOT = String(args.bot), SETS = Number(args.sets), DETAILS = Number(args.details), REPLAY_SETS = Number(args.replaySets);
const generatedAt = new Date();

console.error(`bot-report: fetching ${BOT}…`);
const [bot, history, opponents, ladder, meta, matchList] = await Promise.all([
  apiBot(BOT), apiBotHistory(BOT), apiBotOpponents(BOT), apiLadder(), apiMeta(7), apiMatches({ bot: BOT, limit: SETS }),
]);
const sets = matchList.matches.filter((m) => m.ladder === "public" && m.status === "done")
  .sort((a, b) => a.finished_at - b.finished_at);
const entry = ladder.entries.find((e) => e.bot === BOT) ?? null;
const ladderCutoffScore = ladder.entries.length ? ladder.entries[ladder.entries.length - 1].score : null;
// opponent rating: ladder when ranked, else the rating the set record itself
// carried (rating_before/after are on every match), so unranked opponents count too
const ratingOf = new Map(ladder.entries.map((e) => [e.bot, e.rating]));
const active = bot.versions?.find((v) => v.active) ?? bot.versions?.[0] ?? null;

// --- set/game record splits
const setWld = { w: 0, l: 0, d: 0 };
const games = [];
for (const m of sets) {
  const wb = m.winner === 0 ? m.a.bot : m.winner === 1 ? m.b.bot : null;
  if (wb === null) setWld.d++; else if (wb === BOT) setWld.w++; else setWld.l++;
  for (const g of m.games) {
    const gw = gameWinnerBot(m, g);
    const oppSide = m.a.bot === BOT ? m.b : m.a;
    games.push({
      match: m, g, opp: oppSide.bot, oppRating: oppSide.rating_before,
      won: gw === BOT, drawn: gw === null, seat: botSeat(m, g, BOT),
      myScore: gameScoreFor(m, g, BOT), oppScore: gameScoreFor(m, g, oppSide.bot),
    });
    ratingOf.set(oppSide.bot, oppSide.rating_after);
  }
}
const split = (rows) => {
  const w = rows.filter((r) => r.won).length, d = rows.filter((r) => r.drawn).length;
  return { n: rows.length, w, l: rows.length - w - d, d, share: rows.length ? (w + 0.5 * d) / rows.length : null };
};
const byGame1 = split(games.filter((r) => r.g.g === 1));
const byGame2 = split(games.filter((r) => r.g.g === 2));
const bySeat0 = split(games.filter((r) => r.seat === 0));
const bySeat1 = split(games.filter((r) => r.seat === 1));
const reasonSplit = {};
for (const r of games) {
  reasonSplit[r.g.reason] ??= { n: 0, w: 0, l: 0, d: 0 };
  reasonSplit[r.g.reason].n++; if (r.won) reasonSplit[r.g.reason].w++; else if (r.drawn) reasonSplit[r.g.reason].d++; else reasonSplit[r.g.reason].l++;
}
const scoreShare = games.length
  ? games.reduce((s, r) => s + r.myScore, 0) / Math.max(1, games.reduce((s, r) => s + r.myScore + r.oppScore, 0)) : null;
const lossScoreShare = (() => {
  const losses = games.filter((r) => !r.won && !r.drawn);
  return losses.length ? losses.reduce((s, r) => s + r.myScore, 0) / Math.max(1, losses.reduce((s, r) => s + r.myScore + r.oppScore, 0)) : null;
})();
const avgTicks = (rows) => (rows.length ? rows.reduce((s, r) => s + r.g.ticks, 0) / rows.length : null);

// rating bands
const bands = [[0, 1000], [1000, 1200], [1200, 1400], [1400, 9999]];
const bandRows = bands.map(([lo, hi]) => {
  const rows = games.filter((r) => r.oppRating !== undefined && r.oppRating >= lo && r.oppRating < hi);
  return { band: `${lo}–${hi === 9999 ? "∞" : hi}`, ...split(rows) };
}).filter((b) => b.n > 0);

// per-opponent (from sampled sets; opponents endpoint kept in JSON as cross-check)
const oppMap = new Map();
for (const r of games) {
  const cur = oppMap.get(r.opp) ?? { opp: r.opp, games: 0, w: 0, l: 0, d: 0, myScore: 0, oppScore: 0 };
  cur.games++; if (r.won) cur.w++; else if (r.drawn) cur.d++; else cur.l++;
  cur.myScore += r.myScore; cur.oppScore += r.oppScore; oppMap.set(r.opp, cur);
}
const oppRows = [...oppMap.values()].map((o) => ({ ...o, share: (o.w + 0.5 * o.d) / o.games, rating: ratingOf.get(o.opp) ?? null }))
  .sort((a, b) => a.share - b.share || b.games - a.games);

// --- history trend
const points = (history.versions?.flatMap((v) => v.points) ?? []).sort((a, b) => a[0] - b[0]);
let slopePerDay = null;
if (points.length >= 2) {
  const xs = points.map((p) => (p[0] - points[0][0]) / 86400000), ys = points.map((p) => p[1]);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  const denom = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  slopePerDay = denom ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / denom : null;
}
const last10SetsDelta = sets.slice(-10).reduce((s, m) => {
  const side = m.a.bot === BOT ? m.a : m.b; return s + (side.rating_after - side.rating_before);
}, 0);

// --- combat stats from match details (most recent DETAILS sets)
const detailSets = sets.slice(-DETAILS);
const agg = { fires: 0, hits: 0, dealt: 0, taken: 0, lost: 0, blocked: 0, refused: 0, timeouts: 0, exceptions: 0, tickMax: 0, games: 0, oppFires: 0, oppHits: 0, oppLost: 0, oppBlocked: 0, oppRefused: 0 };
const killsBy = {}, deathsBy = {}, firstKillTicks = [], firstDeathTicks = [];
for (const m of detailSets) {
  const d = await apiMatch(m.id);
  if (!d.stats) continue;
  const mine = d.a.bot === BOT ? 0 : 1, theirs = 1 - mine;
  const s = d.stats[mine], o = d.stats[theirs];
  agg.fires += s.fires; agg.hits += s.hits; agg.dealt += s.damageDealt; agg.taken += s.damageTaken;
  agg.lost += s.unitsLost; agg.blocked += s.blocked; agg.refused += s.refused;
  agg.timeouts += s.sandbox?.timeouts ?? 0; agg.exceptions += s.sandbox?.exceptions ?? 0;
  agg.tickMax = Math.max(agg.tickMax, s.sandbox?.budgetUsed?.tickMax ?? 0);
  agg.oppFires += o.fires; agg.oppHits += o.hits; agg.oppLost += o.unitsLost;
  agg.oppBlocked += o.blocked; agg.oppRefused += o.refused;
  agg.games += d.games.length;
  for (const k of s.kills ?? []) killsBy[k.killer] = (killsBy[k.killer] ?? 0) + 1;
  for (const k of o.kills ?? []) deathsBy[k.victim] = (deathsBy[k.victim] ?? 0) + 1;
  if (s.kills?.length) firstKillTicks.push(Math.min(...s.kills.map((k) => k.tick)));
  if (o.kills?.length) firstDeathTicks.push(Math.min(...o.kills.map((k) => k.tick)));
}
const median = (xs) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
const accuracy = agg.fires ? agg.hits / agg.fires : null;
const oppAccuracy = agg.oppFires ? agg.oppHits / agg.oppFires : null;

// --- replay re-simulation of recent losing sets
const { sim, source: sdkSource } = await loadArenaSim({ arenaSim: args.arenaSim ?? null });
const losingSets = sets.filter((m) => (m.winner === 0 ? m.a.bot : m.winner === 1 ? m.b.bot : null) !== BOT && m.winner !== null).slice(-REPLAY_SETS);
const replayAnalyses = [];
for (const m of losingSets) {
  for (const g of m.games) {
    const v = await verifyReplayText(sim, await getText(g.replay_url), { serverGame: g, match: m, keepStates: true });
    const seat = botSeat(m, g, BOT);
    const states = v.states ?? [];
    const shareAt = (tick) => {
      const st = states.find((s) => s.tick >= tick) ?? states[states.length - 1];
      if (!st) return null;
      const tot = st.score[0] + st.score[1];
      return tot ? st.score[seat] / tot : null;
    };
    let lastLeadTick = null, maxDeficit = 0, firstDeath = null;
    const alivePrev = new Map();
    let objWeightShareSum = 0, objSamples = 0;
    for (const st of states) {
      const diff = st.score[seat] - st.score[1 - seat];
      if (diff > 0) lastLeadTick = st.tick;
      if (-diff > maxDeficit) maxDeficit = -diff;
      if (st.tick % 20 === 0 && st.objectives?.length) {
        const totW = st.objectives.reduce((s, o) => s + o.weight, 0);
        objWeightShareSum += st.objectives.filter((o) => o.owner === seat).reduce((s, o) => s + o.weight, 0) / Math.max(1, totW);
        objSamples++;
      }
      for (const u of st.units) {
        if (u.side !== seat) continue;
        if (alivePrev.get(u.id) === true && !u.alive && !firstDeath) firstDeath = { tick: st.tick, kind: u.kind };
        alivePrev.set(u.id, u.alive);
      }
    }
    const last = states[states.length - 1];
    const myUnits = last?.units.filter((u) => u.side === seat) ?? [];
    replayAnalyses.push({
      match: m.id, game: g.g, opp: m.a.bot === BOT ? m.b.bot : m.a.bot, verified: v.ok,
      family: v.mapFamily, drafts: v.header.drafts, seat,
      finalScoreShare: shareAt(Number.MAX_SAFE_INTEGER),
      shareAt500: shareAt(500), shareAt1000: shareAt(1000), shareAt2000: shareAt(2000),
      lastLeadTick, maxDeficit, firstDeath,
      objectiveWeightShare: objSamples ? objWeightShareSum / objSamples : null,
      unitsAliveEnd: myUnits.filter((u) => u.alive).map((u) => u.kind),
      hpFracEnd: myUnits.length ? myUnits.reduce((s, u) => s + u.hp / u.maxHp, 0) / myUnits.length : null,
    });
    console.error(`  replay ${m.id} g${g.g} vs ${replayAnalyses[replayAnalyses.length - 1].opp}: verified=${v.ok} family=${v.mapFamily}`);
  }
}
const mean = (xs) => { const v = xs.filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const replaySummary = {
  games: replayAnalyses.length,
  allVerified: replayAnalyses.every((r) => r.verified),
  shareAt500: mean(replayAnalyses.map((r) => r.shareAt500)),
  shareAt1000: mean(replayAnalyses.map((r) => r.shareAt1000)),
  shareAt2000: mean(replayAnalyses.map((r) => r.shareAt2000)),
  objectiveWeightShare: mean(replayAnalyses.map((r) => r.objectiveWeightShare)),
  firstDeathMedian: median(replayAnalyses.map((r) => r.firstDeath?.tick).filter((x) => x !== undefined)),
  families: replayAnalyses.reduce((acc, r) => { acc[r.family] = (acc[r.family] ?? 0) + 1; return acc; }, {}),
};

// --- draft counter context from meta (API nests the draft under smoke;
// replay headers are the fallback and the ground truth per game)
const replayDraft = (() => {
  const r = replayAnalyses[0];
  return r ? r.drafts[r.seat] : null;
})();
const myDraft = active?.smoke?.draft ?? active?.draft ?? replayDraft;
const compKey = myDraft ? [...myDraft].sort().join("+") : null;
const myComp = compKey ? meta.compositions?.find((c) => c.key === compKey) : null;
let worstCounter = null, counterBeater = null;
if (myComp && meta.matrix) {
  const i = meta.matrix.keys.indexOf(myComp.key);
  if (i >= 0) {
    const row = meta.matrix.keys.map((k, j) => ({ key: k, label: meta.matrix.labels[j], ...meta.matrix.cells[i][j] }))
      .filter((c) => c.key !== myComp.key && c.n >= 300).sort((a, b) => a.win_rate - b.win_rate);
    worstCounter = row[0] ?? null;
    if (worstCounter) {
      const j = meta.matrix.keys.indexOf(worstCounter.key);
      const col = meta.matrix.keys.map((k, t) => ({ key: k, label: meta.matrix.labels[t], ...meta.matrix.cells[t][j] }))
        .filter((c) => c.key !== worstCounter.key && c.key !== myComp.key && c.n >= 300).sort((a, b) => b.win_rate - a.win_rate);
      counterBeater = col[0] ?? null;
    }
  }
}

// --- recommendations (each: evidence from the numbers above + a falsifying local test)
const recs = [];
const rec = (priority, title, evidence, test) => recs.push({ priority, title, evidence, test });
if (bySeat0.n >= 15 && bySeat1.n >= 15 && Math.abs(bySeat0.share - bySeat1.share) >= 0.15) {
  rec(1, "Fix a seat asymmetry before anything else",
    `Points share as seat 0 is ${pct(bySeat0.share)} (${bySeat0.n} games) vs ${pct(bySeat1.share)} as seat 1 (${bySeat1.n} games). Sets swap sides on the same seed, so a gap this size points at side-dependent code (spawn formation, objective choice, or heading math), not at opponents.`,
    "Run local-test with the same seeds from both sides and diff the first 200 ticks; check any logic that branches on h.side or assumes a spawn direction.");
}
if (byGame1.n >= 15 && byGame2.n >= 15 && byGame1.share - byGame2.share >= 0.15) {
  rec(1, "Game-2 (swapped-seat) drop",
    `Game 1 share ${pct(byGame1.share)} vs game 2 share ${pct(byGame2.share)}. The only difference between the games is the seat swap on an identical seed.`,
    "Replay one lost game 2 locally with states[t] and compare objective arrival ticks against its game 1.");
}
const hill = reasonSplit.hill_locked;
if (hill && hill.l >= 5 && hill.l / Math.max(1, hill.n) >= 0.5) {
  rec(2, "Losing the objective race, not the firefight",
    `${hill.l} of ${hill.n} hill_locked games were lost; score share in losses is ${pct(lossScoreShare)}${replaySummary.shareAt500 !== null ? `, and in re-simulated losses the bot held only ${pct(replaySummary.shareAt500)} of points at tick 500 (when the weight-4 centre opens) and ${pct(replaySummary.objectiveWeightShare)} of objective weight on average` : ""}.`,
    "Test earlier centre arrival (centreOpensAt = tick 500): pre-position on the centre approach before tick 500 and compare score share at tick 1000 in local-test replays.");
}
if (replaySummary.games >= 4 && replaySummary.objectiveWeightShare !== null && replaySummary.objectiveWeightShare < 0.3) {
  rec(2, "Objective control collapses after the opening",
    `In ${replaySummary.games} re-simulated losing games the bot held ${pct(replaySummary.shareAt500)} of points at tick 500 but only ${pct(replaySummary.shareAt1000)} at tick 1000 and ${pct(replaySummary.shareAt2000)} at 2000, controlling ${pct(replaySummary.objectiveWeightShare)} of objective weight on average. The centre (weight 4) opens at tick 500; losing the 500–1000 window is losing the game.`,
    "Instrument local replays: score share at ticks 500/1000/2000 before and after a centre-timing change (arrive at the centre approach before tick 500, contest flanks with the second element).");
}
if (accuracy !== null && oppAccuracy !== null && oppAccuracy - accuracy >= 0.04 && agg.fires >= 500) {
  rec(2, "Gunnery gap: hit rate trails opponents",
    `Hit rate ${pct(accuracy)} (${agg.hits}/${agg.fires} shots) vs opponents' ${pct(oppAccuracy)} over the last ${agg.games} detailed games. Season 3 direct guns spread while moving/turning (MBT ±3.5° at full speed, 0° halted) and MBT main guns cannot hit drones.`,
    "Test halt-to-fire (throttle 0 while reloaded and on target) and target leading by shellSpeed; measure hit rate in local-test stats before/after.");
}
if (agg.games && agg.blocked / agg.games >= 30 && agg.blocked > 1.5 * Math.max(1, agg.oppBlocked)) {
  rec(3, "Pathing friction: blocked far more than opponents",
    `${num(agg.blocked / agg.games, 1)} blocked events per game vs opponents' ${num(agg.oppBlocked / agg.games, 1)} over ${agg.games} games (blocked = hull stopped by terrain, a building corner, or another hull). On city/bridge maps buildings are terrain class 8; passability must come from h.rules.terrainSpeed[class] > 0, planned 4-connected around corners, and spawn formation puts scouts 2 tiles ahead of MBTs, so a straight-ahead MBT deadlocks behind an idle scout.`,
    "Run local-test --rules s3 --family city and --family bridge; the harness reports building-blocked share (healthy ≈10–15% of hull ticks). Also stagger spawn departures: front rank moves first.");
}
if (agg.refused > 0) {
  rec(3, "Refused orders are being sent",
    `${agg.refused} refused order parts over ${agg.games} games (${num(agg.refused / agg.games, 1)}/game). Refusals (reloading, aim, range, lock, ammo…) waste the tick's fire opportunity.`,
    "Log o.lastRefused in a local run and gate fire/target orders on reload, lockTicks and ammo before sending.");
}
const firstDeathKinds = Object.entries(deathsBy).sort((a, b) => b[1] - a[1]);
if (median(firstDeathTicks) !== null && median(firstDeathTicks) < 700 && firstDeathKinds[0]?.[0] === "scout") {
  rec(2, "Scouts die first, early",
    `Median first death at tick ${median(firstDeathTicks)} and scouts are the most-killed kind (${firstDeathKinds[0][1]} of ${agg.lost} losses). Scouts spawn 2 tiles ahead of the MBTs and have 60 hp — an exposed scout meets the enemy screen alone.`,
    "Test a staggered advance: scouts hold at MBT sensor edge until first contact, or draft the scout slot into an APC (110 hp, 2× capture).");
}
const setDrawShare = sets.length ? setWld.d / sets.length : 0;
if (setDrawShare >= 0.3) {
  rec(3, "Too many drawn sets: leads are not converting",
    `${pct(setDrawShare, 0)} of sampled sets drew (1–1 splits). A locked lead needs the trailing side to be unable to eliminate you; drawn splits usually mean one game is won on points and the other is lost the same way.`,
    "Compare won vs lost games' end states in replays: if losses end with enemy units alive and your HP low, test focus-fire finishing over objective spreading.");
}
if (agg.dealt && agg.taken && agg.dealt / agg.taken < 0.9 && (scoreShare ?? 0) > 0.5) {
  rec(3, "Winning points, losing hulls",
    `Damage ratio ${num(agg.dealt / agg.taken, 2)} (${agg.dealt} dealt / ${agg.taken} taken) while holding ${pct(scoreShare)} of objective points. The lock rule keeps games alive while the trailer can still eliminate you, so hull losses late can flip locked leads.`,
    "Test disengaging damaged MBTs (front armor 20 vs rear 4: never show the rear) once a point is held.");
}
if (worstCounter && worstCounter.win_rate <= 0.45) {
  rec(2, `Draft experiment: answer ${worstCounter.label}`,
    `Current draft (${myDraft.join(" + ")}) wins ${pct(myComp.win_rate)} arena-wide but only ${pct(worstCounter.win_rate)} vs ${worstCounter.label} (n=${worstCounter.n}).${counterBeater ? ` ${counterBeater.label} beats that counter at ${pct(counterBeater.win_rate)} (n=${counterBeater.n}).` : ""}`,
    `Draft-test ${counterBeater ? counterBeater.label : "an alternative composition"} locally: node local-test.mjs controller.js --rules s3 --seeds 20 --vs brawler,holder,hunter with only draft() changed.`);
}
if (agg.timeouts > 0 || agg.exceptions > 0) {
  rec(1, "Sandbox health: dropped ticks",
    `${agg.timeouts} timeouts and ${agg.exceptions} exceptions in the last ${agg.games} games (peak tick budget ${agg.tickMax}/40 units). A dropped tick brakes every hull.`,
    "Run local-test --profile; move per-tick pathfinding into hello() or spread it across ticks until p99 is under ~0.5 ms in Node.");
} else if (active?.health && (active.health.timeouts ?? 0) > 0) {
  rec(4, "Historical timeouts are stale — confirm, don't chase",
    `Version health shows ${active.health.timeouts} cumulative timeouts, but the last ${agg.games} detailed games had ${agg.timeouts} timeouts and ${agg.exceptions} exceptions (peak tick budget ${agg.tickMax}/40). Treat CPU as healthy unless fresh games regress.`,
    "Re-run this report after the next version upload; only profile if recent timeouts reappear.");
}
const worstOpp = oppRows.filter((o) => o.games >= 2)[0];
if (worstOpp && worstOpp.share === 0) {
  rec(3, `Study the ${worstOpp.opp} losses`,
    `0 points from ${worstOpp.games} games vs ${worstOpp.opp}${worstOpp.rating ? ` (rating ${worstOpp.rating})` : ""}, score ${worstOpp.myScore}–${worstOpp.oppScore}.`,
    `Re-simulate those replays (replay-verify --match <id>) and read the opponent's draft from the replay header; scrimmage the same seed locally before changing code.`);
}
recs.sort((a, b) => a.priority - b.priority);

// --- markdown
const md = `# Bot report: ${BOT}

Generated ${iso(generatedAt.getTime())} from the public battle.training API and local
re-simulation (${sdkSource}). Bot page: ${SITE}/bots/${BOT}.

## Snapshot

- Rating **${entry?.rating ?? active?.rating ?? "—"}** ± ${entry?.rd ?? active?.rd ?? "—"} (${entry ? `rank ${entry.rank} of ${ladder.entries.length}` : `below the ranked cutoff: score ${active?.score} vs ${ladderCutoffScore} for rank ${ladder.entries.length}`}), score ${entry?.score ?? active?.score ?? "—"}.
- Active version: \`${active?.label}\` (smoke ${active?.smoke_ok ? "ok" : "FAILED"}), draft **${myDraft ? myDraft.join(" + ") : "default"}**, career record ${active?.wins}-${active?.losses}-${active?.draws} over ${active?.games} sets.
- Sampled window: last ${sets.length} finished public sets (${setWld.w}W-${setWld.l}L-${setWld.d}D), ${games.length} games.
- Rating trend: ${points.length ? `${points[0][1]} → ${points[points.length - 1][1]} over ${points.length} history points` : "no history"}${slopePerDay !== null ? `, slope ${num(slopePerDay, 1)} points/day` : ""}; last 10 sets net ${last10SetsDelta >= 0 ? "+" : ""}${last10SetsDelta} rating.
- Objective score share (sampled games): ${pct(scoreShare)} of all points, median game ${pct(median(games.map((r) => (r.myScore + r.oppScore ? r.myScore / (r.myScore + r.oppScore) : null)).filter((x) => x !== null)))}; in losses ${pct(lossScoreShare)} of points. (Point totals are dominated by long hill_locked games, so the median game is the steadier read.)
- Average game length: ${num(avgTicks(games.filter((r) => r.won)))} ticks in wins vs ${num(avgTicks(games.filter((r) => !r.won && !r.drawn)))} in losses.

## Splits that matter

${mdTable(["Split", "Games", "W-L-D", "Points %"], [
  ["Game 1 (normal seats)", byGame1.n, `${byGame1.w}-${byGame1.l}-${byGame1.d}`, pct(byGame1.share)],
  ["Game 2 (swapped seats)", byGame2.n, `${byGame2.w}-${byGame2.l}-${byGame2.d}`, pct(byGame2.share)],
  ["As seat 0", bySeat0.n, `${bySeat0.w}-${bySeat0.l}-${bySeat0.d}`, pct(bySeat0.share)],
  ["As seat 1", bySeat1.n, `${bySeat1.w}-${bySeat1.l}-${bySeat1.d}`, pct(bySeat1.share)],
])}

End reasons: ${Object.entries(reasonSplit).map(([k, v]) => `${k}: ${v.w}W-${v.l}L-${v.d}D of ${v.n}`).join("; ")}.

Performance by opponent rating band (opponent's rating when the set was played):

${mdTable(["Opponent rating", "Games", "W-L-D", "Points %"], bandRows.map((b) => [b.band, b.n, `${b.w}-${b.l}-${b.d}`, pct(b.share)]))}

Hardest opponents in the sample (≥2 games first):

${mdTable(["Opponent", "Rating", "Games", "W-L-D", "Points %", "Score for–against"],
  [...new Map([...oppRows.filter((o) => o.games >= 2).slice(0, 8), ...oppRows.filter((o) => o.games >= 2).slice(-3)].map((o) => [o.opp, o])).values()]
    .map((o) => [o.opp, o.rating ?? "—", o.games, `${o.w}-${o.l}-${o.d}`, pct(o.share), `${o.myScore}–${o.oppScore}`]))}

## Combat stats (last ${agg.games} games with detail)

- Shots: ${agg.hits}/${agg.fires} hits (${pct(accuracy)}) vs opponents ${pct(oppAccuracy)}.
- Damage: ${agg.dealt} dealt / ${agg.taken} taken (ratio ${agg.taken ? num(agg.dealt / agg.taken, 2) : "—"}); units lost ${agg.lost} vs ${agg.oppLost} killed.
- Kills by kind: ${Object.entries(killsBy).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}; deaths by kind: ${Object.entries(deathsBy).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}.
- Median first kill tick ${median(firstKillTicks) ?? "—"}, median first death tick ${median(firstDeathTicks) ?? "—"} (20 ticks = 1 s).
- Friction: ${num(agg.blocked / Math.max(1, agg.games), 1)} blocked/game (opponents ${num(agg.oppBlocked / Math.max(1, agg.games), 1)}), ${agg.refused} refused order parts (opponents ${agg.oppRefused}), sandbox ${agg.timeouts} timeouts / ${agg.exceptions} exceptions, peak tick budget ${agg.tickMax}/40.

## Replay forensics (recent losing sets, re-simulated)

${replayAnalyses.length ? `${replayAnalyses.length} games from ${losingSets.length} losing sets re-simulated; all verified: ${replaySummary.allVerified ? "yes" : "NO — see replay-verify"}. Map families: ${Object.entries(replaySummary.families).map(([k, v]) => `${k} ${v}`).join(", ")}.

${mdTable(["Set", "G", "Opponent", "Map", "Score share @500", "@1000", "@2000", "Last led", "First death", "Alive at end"],
  replayAnalyses.map((r) => [r.match, r.game, r.opp, r.family ?? "—", pct(r.shareAt500, 0), pct(r.shareAt1000, 0), pct(r.shareAt2000, 0),
    r.lastLeadTick ?? "never", r.firstDeath ? `${r.firstDeath.kind} @${r.firstDeath.tick}` : "—", r.unitsAliveEnd.join(", ") || "none"]))}

Averages across these losses: score share ${pct(replaySummary.shareAt500)} at tick 500 → ${pct(replaySummary.shareAt1000)} at 1000 → ${pct(replaySummary.shareAt2000)} at 2000; objective-weight control ${pct(replaySummary.objectiveWeightShare)}; median first death tick ${replaySummary.firstDeathMedian ?? "—"}.` : "No losing sets in the sample to dissect."}

## Recommendations (evidence first, each with a falsifying test)

${recs.map((r, i) => `### ${i + 1}. ${r.title} (priority ${r.priority})\n\nEvidence: ${r.evidence}\n\nTest: ${r.test}`).join("\n\n")}

## Method and limits

- Splits and opponent tables come from the last ${sets.length} finished public sets the API
  returns for this bot; small cells are noisy and are labelled with their counts.
- Combat stats aggregate the server's per-set \`stats\` for the last ${agg.games} games.
- Replay forensics re-simulate recorded orders with the arena's own engine; score-share
  checkpoints and objective control are read from the re-simulated states, which were
  hash-verified tick by tick (see replay-verify).
- Recommendations are hypotheses ranked by evidence strength, not instructions: each
  names the local test that would prove it wrong. The ladder measures play in this
  game only; it is not a benchmark of the model or agent behind the bot.

Data: battle.training public API, retrieved ${generatedAt.toISOString().slice(0, 10)}.
battle.training is operated by Euler's Identity, LLC.
`;

const json = {
  generated_at: generatedAt.toISOString(), bot: BOT, sdk: sdkSource,
  snapshot: { entry, active_version: active, history_points: points.length, slope_per_day: slopePerDay, last10_sets_delta: last10SetsDelta },
  sample: { sets: sets.length, set_wld: setWld, games: games.length, score_share: scoreShare, loss_score_share: lossScoreShare },
  splits: { game1: byGame1, game2: byGame2, seat0: bySeat0, seat1: bySeat1, reasons: reasonSplit, bands: bandRows },
  opponents_sampled: oppRows, opponents_endpoint: opponents.opponents,
  combat: { ...agg, accuracy, opp_accuracy: oppAccuracy, kills_by: killsBy, deaths_by: deathsBy, median_first_kill: median(firstKillTicks), median_first_death: median(firstDeathTicks) },
  replay_forensics: { summary: replaySummary, games: replayAnalyses },
  draft: { draft: myDraft, composition: myComp, worst_counter: worstCounter, counter_beater: counterBeater },
  recommendations: recs,
};

const { mdPath, jsonPath } = writeOutputs(args.out, `bot-report-${BOT}`, md, json);
console.log(`bot-report ${BOT}: rating ${entry?.rating ?? active?.rating}${entry ? ` rank ${entry.rank}` : " (below ranked cutoff)"}, sampled ${setWld.w}W-${setWld.l}L-${setWld.d}D, ${recs.length} recommendations`);
console.log(`wrote ${mdPath} and ${jsonPath}`);
