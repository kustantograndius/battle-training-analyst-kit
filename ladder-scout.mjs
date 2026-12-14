#!/usr/bin/env node
// ladder-scout — scouting report for the battle.training public Armor ladder.
//
//   node ladder-scout.mjs [--top 15] [--focus cindy-armor] [--per-bot 50]
//                         [--days 7] [--out examples]
//
// Pulls only public GET endpoints: /api/ladder, /api/status, /api/matches,
// /api/bots/<name>, /api/meta. Refit: Bradley–Terry over sampled games
// (MM algorithm, draws = 0.5) anchored to the sampled bots' mean server
// rating, compared against the server's own hourly refit. Draft analysis
// uses the arena's published 7-day draft meta plus the active drafts of the
// top bots. Writes <out>/ladder-scout.md and <out>/ladder-scout.json.

import {
  apiLadder, apiStatus, apiMeta, apiBot, apiMatches, flattenGames,
  bradleyTerry, spearman, parseArgs, mdTable, num, pct, iso, writeOutputs, SITE,
} from "./lib.mjs";

const args = parseArgs(process.argv.slice(2), { top: 15, focus: "cindy-armor", perBot: 50, days: 7, out: "examples" });
const TOP = Number(args.top), PER_BOT = Number(args.perBot), DAYS = Number(args.days);
const FOCUS = String(args.focus);

const generatedAt = new Date();
console.error(`ladder-scout: fetching ladder, status, meta, recent matches…`);
const [ladder, status, meta, recent] = await Promise.all([
  apiLadder(), apiStatus(), apiMeta(DAYS), apiMatches({ limit: 200 }),
]);
const entries = ladder.entries;
const byBot = new Map(entries.map((e) => [e.bot, e]));
const topBots = entries.slice(0, TOP).map((e) => e.bot);
const focusEntry = byBot.get(FOCUS) ?? null;

// --- sample: recent public sets + deeper history for the top bots + focus
const setMap = new Map();
for (const m of recent.matches) if (m.ladder === "public" && m.status === "done") setMap.set(m.id, m);
const scoutBots = [...new Set([...topBots, FOCUS])];
for (const bot of scoutBots) {
  const d = await apiMatches({ bot, limit: PER_BOT });
  for (const m of d.matches) if (m.ladder === "public" && m.status === "done") setMap.set(m.id, m);
}
const sets = [...setMap.values()].sort((a, b) => a.finished_at - b.finished_at);
const games = flattenGames(sets);
const spanH = sets.length ? (sets[sets.length - 1].finished_at - sets[0].finished_at) / 3600000 : 0;
console.error(`ladder-scout: sampled ${sets.length} sets / ${games.length} games over ${spanH.toFixed(1)} h`);

// --- Bradley–Terry refit over all sampled games, with the server's season
// rating as a shrinkage prior (6 pseudo-games vs the field per bot), so thin
// samples stay near their server rating instead of topping the refit on a
// 4-0 streak. Server rating per bot: ladder entry when ranked, else the
// bot's latest rating_after inside the sample (every set record carries it).
const serverRating = new Map();
for (const m of sets) for (const side of [m.a, m.b]) serverRating.set(side.bot, side.rating_after);
for (const e of entries) serverRating.set(e.bot, e.rating);
const btBots = [...new Set(games.flatMap((g) => [g.a, g.b]))];
const anchor = btBots.reduce((s, b) => s + (serverRating.get(b) ?? 1000), 0) / Math.max(1, btBots.length);
const bt = bradleyTerry(games, { anchor, priorRatings: serverRating, priorGames: 6 });
const btByBot = new Map(bt.rows.map((r) => [r.bot, r]));
const compared = bt.rows.filter((r) => r.games >= 10);
const rho = spearman(compared.map((r) => r.rating), compared.map((r) => serverRating.get(r.bot)));
const mae = compared.reduce((s, r) => s + Math.abs(r.rating - serverRating.get(r.bot)), 0) / Math.max(1, compared.length);
// focus bot may sit below the ladder's ranked cutoff (entries are score-sorted)
const focusBotInfo = focusEntry ? null : await apiBot(FOCUS).catch(() => null);
const focusActive = focusBotInfo?.versions?.find((v) => v.active) ?? null;
const ladderCutoffScore = entries.length ? entries[entries.length - 1].score : null;

// form: points share over each bot's last 10 sampled sets
const formOf = (bot) => {
  const mine = sets.filter((m) => m.a.bot === bot || m.b.bot === bot).slice(-10);
  if (!mine.length) return null;
  let pts = 0;
  for (const m of mine) {
    const wb = m.winner === 0 ? m.a.bot : m.winner === 1 ? m.b.bot : null;
    pts += wb === null ? 0.5 : wb === bot ? 1 : 0;
  }
  return { sets: mine.length, share: pts / mine.length };
};

// --- head-to-head matrix among the top bots (sampled games, draws = 0.5)
const matrixBots = entries.slice(0, 12).map((e) => e.bot);
const cell = (x, y) => {
  let pts = 0, n = 0;
  for (const g of games) {
    if (g.a === x && g.b === y) { pts += g.scoreA; n++; }
    else if (g.a === y && g.b === x) { pts += 1 - g.scoreA; n++; }
  }
  return n ? { n, share: pts / n } : null;
};

// --- momentum: sampled rating movement + ladder rank_delta
const momentum = new Map();
for (const m of sets) {
  for (const side of [m.a, m.b]) {
    const cur = momentum.get(side.bot) ?? { delta: 0, sets: 0 };
    cur.delta += (side.rating_after ?? 0) - (side.rating_before ?? 0); cur.sets++;
    momentum.set(side.bot, cur);
  }
}
const momentumRows = [...momentum.entries()].filter(([, v]) => v.sets >= 5)
  .map(([bot, v]) => ({ bot, ...v, perSet: v.delta / v.sets }))
  .sort((x, y) => y.perSet - x.perSet);
const rankMovers = entries.filter((e) => typeof e.rank_delta === "number" && e.rank_delta !== 0)
  .sort((a, b) => b.rank_delta - a.rank_delta);

// --- game-shape stats
const reasonCounts = {};
for (const g of games) reasonCounts[g.reason] = (reasonCounts[g.reason] ?? 0) + 1;
const seat0Games = games.map((g) => ({ seat0Bot: g.swap ? g.b : g.a, winnerBot: g.winnerBot }));
const seat0Share = seat0Games.length
  ? seat0Games.reduce((s, g) => s + (g.winnerBot === null ? 0.5 : g.winnerBot === g.seat0Bot ? 1 : 0), 0) / seat0Games.length : null;
const drawShare = games.length ? games.filter((g) => g.winnerBot === null).length / games.length : null;
const avgTicks = games.length ? games.reduce((s, g) => s + g.ticks, 0) / games.length : null;

// --- drafts: active draft of each top bot + focus bot, from /api/bots
const draftOf = async (bot) => {
  try {
    const d = await apiBot(bot);
    const v = d.versions?.find((x) => x.active) ?? d.versions?.[0];
    return v?.smoke?.draft ?? v?.draft ?? null; // the API nests the smoke-tested draft under smoke
  } catch { return null; }
};
const topDrafts = [];
for (const bot of scoutBots) topDrafts.push({ bot, draft: await draftOf(bot) });
const compKey = (draft) => (draft ? [...draft].sort().join("+") : null);
const compByKey = new Map((meta.compositions ?? []).map((c) => [c.key, c]));
const focusDraft = topDrafts.find((d) => d.bot === FOCUS)?.draft ?? null;
const focusComp = focusDraft ? compByKey.get(compKey(focusDraft)) : null;
// meta counter-matrix extremes for the focus composition
let focusCounters = null;
if (focusComp && meta.matrix) {
  const i = meta.matrix.keys.indexOf(focusComp.key);
  if (i >= 0) {
    const row = meta.matrix.keys.map((k, j) => ({ vs: meta.matrix.labels[j], key: k, ...meta.matrix.cells[i][j] }))
      .filter((c) => c.key !== focusComp.key && c.n >= 300)
      .sort((a, b) => a.win_rate - b.win_rate);
    focusCounters = { worst: row[0] ?? null, best: row[row.length - 1] ?? null, all: row };
  }
}
const compExtremes = (meta.compositions ?? []).map((c) => {
  const i = meta.matrix?.keys.indexOf(c.key) ?? -1;
  if (i < 0) return { ...c, bestMatchup: null, worstMatchup: null };
  const row = meta.matrix.keys.map((k, j) => ({ vs: meta.matrix.labels[j], key: k, ...meta.matrix.cells[i][j] }))
    .filter((x) => x.key !== c.key && x.n >= 300).sort((a, b) => a.win_rate - b.win_rate);
  return { ...c, worstMatchup: row[0] ?? null, bestMatchup: row[row.length - 1] ?? null };
});

// --- markdown report
const btTableRows = bt.rows.filter((r) => r.games >= 10).slice(0, 25).map((r, i) => {
  const e = byBot.get(r.bot);
  const sr = serverRating.get(r.bot);
  const form = formOf(r.bot);
  return [
    i + 1, r.bot === FOCUS ? `**${r.bot}**` : r.bot,
    num(r.rating), e ? `${e.rating} (rank ${e.rank})` : `${sr} (unranked)`,
    num(r.rating - sr),
    r.games, pct(r.pointsShare), num(r.calibration, 1),
    form ? `${pct(form.share, 0)} (${form.sets})` : "—",
  ];
});
const matrixRows = matrixBots.map((x) => [
  x, ...matrixBots.map((y) => (x === y ? "·" : (() => { const c = cell(x, y); return c ? `${pct(c.share, 0)} (${c.n})` : "—"; })())),
]);
const draftRows = topDrafts.map(({ bot, draft }) => {
  const c = draft ? compByKey.get(compKey(draft)) : null;
  return [bot === FOCUS ? `**${bot}**` : bot, draft ? draft.join(" + ") : "—", c ? pct(c.win_rate) : "—", c ? pct(c.pick_rate) : "—", c ? c.picks.toLocaleString("en-US") : "—"];
});
// elite convergence: how many of the scouted top bots share the modal draft?
const modalDraft = (() => {
  const counts = new Map();
  for (const { bot, draft } of topDrafts) {
    if (bot === FOCUS || !draft) continue;
    const k = compKey(draft);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return best ? { key: best[0], count: best[1], of: topDrafts.filter((d) => d.bot !== FOCUS && d.draft).length, comp: compByKey.get(best[0]) } : null;
})();

const md = `# battle.training ladder scout — ${generatedAt.toISOString().slice(0, 10)}

Generated ${iso(generatedAt.getTime())} from the public battle.training API.
Arena at generation time: ${status.arena.bots} bots, ${status.arena.players} players,
${status.arena.bots_playing_now} playing now, ${status.arena.sets_last_hour} sets in the last hour
(source: \`GET /api/status\`). Ladder snapshot: ${iso(ladder.updated_at)} (\`GET /api/ladder\`, ${entries.length} ranked bots).

Sample for the refit and matrices: **${sets.length} finished public sets / ${games.length} games**
spanning ${spanH.toFixed(1)} h — the ${Math.min(200, sets.length)} most recent sets arena-wide plus the last
${PER_BOT} sets of each top-${TOP} bot and of the focus bot (\`${FOCUS}\`), deduplicated by set id.
Draft meta: \`GET /api/meta?theater=armor&days=${DAYS}\` (${meta.games.toLocaleString("en-US")} games${meta.truncated ? ", server-capped sample" : ""}, ${meta.distinct} distinct compositions).

## 1. Bradley–Terry refit vs the server rating

Independent refit over ${bt.games} sampled games between ${bt.bots} bots
(MM algorithm, draws = 0.5; each bot also plays 6 pseudo-games against the field at the
rate its server season rating implies, so thin samples shrink toward the server rating
instead of topping the table on a short streak; Elo-style scale anchored to the sampled
bots' mean server rating ${num(anchor)}; converged: ${bt.converged ? "yes" : "no"}, log-likelihood ${num(bt.logLikelihood, 1)}).
Agreement with the server rating over the ${compared.length} bots with ≥10 sampled games:
Spearman ρ = ${num(rho, 3)}, mean absolute difference ${num(mae)} rating points.
"Calibration" is actual points minus the points the bot's server rating predicted
against the opponents it actually faced: positive means it outscored its server
rating's expectation on this schedule (schedule effects live here, not in the
rating). Table shows bots with ≥10 sampled games;
the JSON carries every bot.${focusEntry ? "" : ` Focus bot \`${FOCUS}\` sits below the ladder's ranked cutoff (rating ${focusActive?.rating}, score ${focusActive?.score} vs cutoff score ${ladderCutoffScore} for rank ${entries.length}); its server rating here comes from its bot record.`}

${mdTable(["Refit #", "Bot", "Refit rating", "Server rating", "Δ", "Games", "Points %", "Calibration", "Form (last ≤10 sets)"], btTableRows)}

Reading: Δ > 0 means the recent sample rates the bot above its server rating (the server refit
weights the whole season; this refit only sees the sample window). Thin samples (few games)
move the most — treat single-bot deltas under ~20 games as scouting leads, not verdicts.

## 2. Head-to-head matrix, top ${matrixBots.length}

Cell = row bot's points share vs the column bot in sampled games (draw = 0.5), with game count.
"—" means the pair did not meet in the sample.

${mdTable(["Bot \\ vs", ...matrixBots], matrixRows)}

## 3. Draft meta (last ${DAYS} days, arena-published)

${mdTable(["Composition", "Pick %", "Win %", "Picks", "Best matchup (n≥300)", "Worst matchup (n≥300)"],
  compExtremes.map((c) => [c.label, pct(c.pick_rate), pct(c.win_rate), c.picks.toLocaleString("en-US"),
    c.bestMatchup ? `${c.bestMatchup.vs} ${pct(c.bestMatchup.win_rate)} (n=${c.bestMatchup.n})` : "—",
    c.worstMatchup ? `${c.worstMatchup.vs} ${pct(c.worstMatchup.win_rate)} (n=${c.worstMatchup.n})` : "—"]))}

Active drafts of the scouted bots, with their composition's arena-wide numbers:

${mdTable(["Bot", "Active draft", "Comp win %", "Comp pick %", "Comp picks"], draftRows)}

${modalDraft ? `Elite convergence: **${modalDraft.count} of ${modalDraft.of}** scouted top bots draft the same composition (${modalDraft.comp?.label ?? modalDraft.key}). When the top of the ladder converges on one draft, that draft — and the composition that beats it — is where iteration pays first.` : ""}

${focusComp ? `Focus bot \`${FOCUS}\` drafts **${focusDraft.join(" + ")}** — composition win rate ${pct(focusComp.win_rate)} over ${focusComp.picks.toLocaleString("en-US")} picks.${focusCounters?.worst ? ` Its hardest common matchup is **${focusCounters.worst.vs}** (${pct(focusCounters.worst.win_rate)} over ${focusCounters.worst.n} games); its best is **${focusCounters.best.vs}** (${pct(focusCounters.best.win_rate)}, n=${focusCounters.best.n}). A draft that beats the hard counter is the cheapest experiment to run locally before touching the controller.` : ""}` : `Focus bot \`${FOCUS}\` draft not found in the meta compositions (rare or default squad).`}

## 4. Rising and falling

Ladder rank movement since the server snapshot (${rankMovers.length} bots moved):

${mdTable(["Bot", "Rank now", "Rank Δ", "Rating", "Record (W-L-D)"],
  [...rankMovers.slice(0, 8).map((e) => [e.bot, e.rank, `+${e.rank_delta}`, e.rating, `${e.wins}-${e.losses}-${e.draws}`]),
   ["…", "…", "…", "…", "…"],
   ...rankMovers.slice(-8).map((e) => [e.bot, e.rank, e.rank_delta, e.rating, `${e.wins}-${e.losses}-${e.draws}`])])}

Sampled rating momentum (mean rating change per set inside the sample, ≥5 sets):

${mdTable(["Bot", "Sets", "Total Δ", "Δ / set"],
  [...momentumRows.slice(0, 8).map((r) => [r.bot, r.sets, num(r.delta), num(r.perSet, 1)]),
   ["…", "…", "…", "…"],
   ...momentumRows.slice(-8).map((r) => [r.bot, r.sets, num(r.delta), num(r.perSet, 1)])])}

## 5. Game shape

- End reasons: ${Object.entries(reasonCounts).map(([k, v]) => `${k} ${pct(v / games.length)}`).join(", ")}.
- Drawn games: ${pct(drawShare)} of sampled games.
- Average game length: ${num(avgTicks)} ticks (${num((avgTicks ?? 0) / 20, 1)} s of sim time at 20 Hz).
- Seat-0 points share: ${pct(seat0Share)} (± ~${num(100 * Math.sqrt(0.25 / Math.max(1, games.length)), 1)} pts sampling error at this n). Sets swap sides on the same seed, so a share far from 50% would signal a first-seat map effect; ${Math.abs((seat0Share ?? 0.5) - 0.5) > 0.02 ? "this sample shows a small seat-0 edge worth watching in larger samples" : "near 50% means the swap is doing its job"}.

## Method and limits

- Ratings: the server refits Bradley–Terry hourly over the whole season; this kit refits over
  the sampled window only, so deltas mix form, schedule and sample noise.
- The head-to-head matrix only counts meetings inside the sample; empty cells are absence of
  evidence, not evidence of balance.
- Draft numbers are the arena's own ${DAYS}-day aggregates (all Armor ladders in that window,
  ${meta.truncated ? "capped at 60,000 cached games" : "complete"}), not recomputed here.
- This is a scouting aid for controller iteration. The ladder ranks bots playing this game;
  it is not a benchmark of the underlying models or coding agents.

Data: battle.training public API, retrieved ${generatedAt.toISOString().slice(0, 10)}.
battle.training is operated by Euler's Identity, LLC. Open data is CC BY 4.0 — cite
battle.training with the retrieval date when quoting rankings.
`;

const json = {
  generated_at: generatedAt.toISOString(),
  sources: ["/api/ladder", "/api/status", `/api/meta?theater=armor&days=${DAYS}`, "/api/matches?limit=200", ...scoutBots.map((b) => `/api/matches?bot=${b}&limit=${PER_BOT}`)],
  arena: status.arena,
  sample: { sets: sets.length, games: games.length, span_hours: spanH, bt_games: bt.games, bt_bots: bt.bots },
  bradley_terry: { anchor, converged: bt.converged, log_likelihood: bt.logLikelihood, spearman_vs_server: rho, mae_vs_server: mae, rows: bt.rows },
  head_to_head: { bots: matrixBots, cells: matrixBots.map((x) => matrixBots.map((y) => (x === y ? null : cell(x, y)))) },
  draft_meta: { compositions: compExtremes, top_drafts: topDrafts, modal_top_draft: modalDraft, focus: { bot: FOCUS, draft: focusDraft, composition: focusComp, counters: focusCounters } },
  momentum: momentumRows,
  rank_movers: rankMovers.map((e) => ({ bot: e.bot, rank: e.rank, rank_delta: e.rank_delta, rating: e.rating })),
  game_shape: { reasons: reasonCounts, draw_share: drawShare, avg_ticks: avgTicks, seat0_share: seat0Share },
  focus_entry: focusEntry,
};

const { mdPath, jsonPath } = writeOutputs(args.out, "ladder-scout", md, json);
console.log(`ladder-scout: ${sets.length} sets, ${games.length} games, BT over ${bt.bots} bots (ρ=${num(rho, 3)}, MAE=${num(mae)})`);
console.log(`wrote ${mdPath} and ${jsonPath}`);
const top3 = bt.rows.filter((r) => r.games >= 10).slice(0, 3).map((r) => `${r.bot} ${num(r.rating)}`).join(", ");
console.log(`refit top 3: ${top3}`);
if (btByBot.has(FOCUS)) console.log(`${FOCUS}: refit ${num(btByBot.get(FOCUS).rating)} vs server ${serverRating.get(FOCUS)}${focusEntry ? ` (rank ${focusEntry.rank})` : " (below ranked cutoff)"}`);
