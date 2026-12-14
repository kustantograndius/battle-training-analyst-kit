#!/usr/bin/env node
// replay-verify — independent re-simulation of finished battle.training games.
//
//   node replay-verify.mjs [--bot cindy-armor] [--limit 5]
//   node replay-verify.mjs --match m_e5038ff8f793[,m_...]
//   node replay-verify.mjs --recent 3            (most recent public sets)
//   options: --arena-sim <path>  --out examples
//
// For every game it downloads the replay (GET /api/replays/<id>.jsonl?game=N),
// re-simulates it locally with battle.training's own engine (arena-sim.mjs,
// the published SDK), and checks: rules hash, map hash, every per-tick state
// hash, and the final tick/winner/reason/score against both the replay's
// recorded result and the server's match record. Exit code is non-zero if
// any game fails to verify. Writes <out>/replay-verify.md + .json.

import {
  apiMatches, apiMatch, getText, loadArenaSim, verifyReplayText,
  parseArgs, mdTable, num, iso, writeOutputs,
} from "./lib.mjs";

const args = parseArgs(process.argv.slice(2), { bot: "cindy-armor", limit: 5, out: "examples" });
const { sim, source: sdkSource } = await loadArenaSim({ arenaSim: args.arenaSim ?? null });
console.error(`replay-verify: engine ${sdkSource}`);

// --- pick the sets to verify
let matches = [];
if (args.match) {
  for (const id of String(args.match).split(",").map((s) => s.trim()).filter(Boolean)) {
    matches.push(await apiMatch(id));
  }
} else if (args.recent) {
  const d = await apiMatches({ limit: 200 });
  matches = d.matches.filter((m) => m.ladder === "public" && m.status === "done").slice(0, Number(args.recent));
} else {
  const d = await apiMatches({ bot: String(args.bot), limit: Number(args.limit) });
  matches = d.matches.filter((m) => m.ladder === "public" && m.status === "done");
}
if (!matches.length) { console.error("replay-verify: no finished public sets matched"); process.exit(2); }

const generatedAt = new Date();
const results = [];
for (const m of matches) {
  // the list endpoint already carries games[]; refetch detail only if missing
  const detail = m.games ? m : await apiMatch(m.id);
  const gameRows = [];
  for (const g of detail.games) {
    const text = await getText(g.replay_url);
    const t0 = Date.now();
    const v = await verifyReplayText(sim, text, { serverGame: g, match: detail });
    const ms = Date.now() - t0;
    gameRows.push({ g: g.g, swap: g.swap, ms, ...v, states: undefined });
    console.error(`  ${detail.id} game ${g.g}: ${v.ok ? "OK" : "MISMATCH"} (${v.ticksChecked} ticks, ${ms} ms, ${v.mapFamily ?? "?"})`);
  }
  // set-level: per-bot game scores must sum to the server's set score
  const sums = { [detail.a.bot]: 0, [detail.b.bot]: 0 };
  for (const r of gameRows) for (const [bot, s] of Object.entries(r.scoreByBot)) sums[bot] = (sums[bot] ?? 0) + s;
  const setScoreOk = sums[detail.a.bot] === detail.score[0] && sums[detail.b.bot] === detail.score[1];
  results.push({
    id: detail.id, seed: detail.seed, finishedAt: detail.finished_at,
    a: detail.a.bot, b: detail.b.bot, serverScore: detail.score, serverReason: detail.reason,
    games: gameRows, setScoreOk, ok: gameRows.every((r) => r.ok) && setScoreOk,
  });
}

const totalGames = results.reduce((s, r) => s + r.games.length, 0);
const okGames = results.reduce((s, r) => s + r.games.filter((g) => g.ok).length, 0);
const totalTicks = results.reduce((s, r) => s + r.games.reduce((t, g) => t + g.ticksChecked, 0), 0);
const mismatches = results.flatMap((r) => r.games.filter((g) => !g.ok).map((g) => ({ match: r.id, ...g })));
const rulesNotes = [...new Set(results.flatMap((r) => r.games.map((g) => `${g.rulesVersion} via ${g.rulesSource}${g.terrainNote ? `; ${g.terrainNote}` : ""}`)))];

const rows = results.flatMap((r) => r.games.map((g) => [
  r.id, g.g, g.swap ? "swapped" : "normal", g.mapFamily ?? "—",
  `${r.a} vs ${r.b}`, g.winnerBot ?? "draw", g.final.reason,
  `${g.scoreByBot[r.a]}–${g.scoreByBot[r.b]}`,
  g.ticksChecked.toLocaleString("en-US"), g.ok ? "✓ verified" : `✗ ${g.reason}`,
]));

const md = `# Replay verification — ${generatedAt.toISOString().slice(0, 10)}

Generated ${iso(generatedAt.getTime())}. Engine: battle.training's published SDK
(\`arena-sim.mjs\`, ${sdkSource}). Method: each replay was re-simulated from its
recorded orders under its own rules version; a game counts as verified only if the
rules hash and map hash match the replay header, **every** per-tick state hash
matches, and the re-simulated final tick, winner, end reason and score equal both
the replay's recorded result and the server's match record (compared per bot, so
seat swaps cannot hide a discrepancy).

**Result: ${okGames}/${totalGames} games verified, ${mismatches.length} mismatches,
${totalTicks.toLocaleString("en-US")} ticks re-simulated across ${results.length} sets.**

Rules resolution: ${rulesNotes.join("; ")}.
${rulesNotes.some((n) => n.includes("not in local SDK")) ? "Note: the published SDK's `rulesFor()` silently falls back to Season 1 rules for versions it does not list (the live ladder's s3.0.1 is one). This kit instead fetches the exact rules table from `GET /api/rules?version=…` and proves it is the server's rules by checking `rulesHash(rules) === header.rulesHash` before simulating — without that step, current-ladder replays fail with a spurious rules mismatch." : ""}

${mdTable(["Set", "Game", "Seats", "Map", "Bots (a vs b)", "Winner", "End reason", "Score (a–b)", "Ticks checked", "Verdict"], rows)}

Set totals: ${results.map((r) => `${r.id} ${r.setScoreOk ? "✓ game scores sum to the server set score" : "✗ set score mismatch"}`).join("; ")}.

${mismatches.length ? `## Mismatches\n\n${mismatches.map((g) => `- ${g.match} game ${g.g}: engine=${g.reason} firstMismatch=${g.firstMismatch} resultMatch=${g.resultMatch} serverMatch=${g.serverMatch}`).join("\n")}` : "No mismatches: every sampled game re-simulates bit-for-bit to the result the server recorded. That is the ladder's determinism claim, checked independently rather than trusted."}

Scope: this verifies that recorded results follow from recorded orders under the
recorded rules and seed. It does not verify that the orders came from the named
controller version (that is the arena's sandbox attestation), and it says nothing
about whether the ladder is a good benchmark of anything beyond playing this game.

Data: battle.training public API, retrieved ${generatedAt.toISOString().slice(0, 10)}.
battle.training is operated by Euler's Identity, LLC.
`;

const json = {
  generated_at: generatedAt.toISOString(), sdk: sdkSource,
  summary: { sets: results.length, games: totalGames, verified: okGames, mismatches: mismatches.length, ticks: totalTicks },
  rules_resolution: rulesNotes,
  sets: results,
};
const { mdPath, jsonPath } = writeOutputs(args.out, "replay-verify", md, json);
console.log(`replay-verify: ${okGames}/${totalGames} games verified, ${mismatches.length} mismatches, ${totalTicks.toLocaleString("en-US")} ticks`);
console.log(`wrote ${mdPath} and ${jsonPath}`);
process.exit(mismatches.length || results.some((r) => !r.setScoreOk) ? 1 : 0);
