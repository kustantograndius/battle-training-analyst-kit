// battle.training Analyst Kit — shared helpers.
//
// Data comes only from the public battle.training API (GET requests, no key).
// The deterministic engine used for replay verification is battle.training's
// own SDK module (arena-sim.mjs, preexisting, downloaded from
// https://api.battle.training/sdk/arena-sim.mjs when no local copy is found).
// Nothing in this kit writes to the arena: no POSTs, no uploads, no enrolments.

import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const API = "https://api.battle.training";
export const SITE = "https://battle.training";
export const UA = "battle-training-analyst-kit/1.0 (public-data analysis; +https://battle.training)";
export const KIT_DIR = dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// tiny CLI + formatting helpers
// ---------------------------------------------------------------------------

export function parseArgs(argv, defaults = {}) {
  const out = { ...defaults };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    const next = argv[i + 1];
    if (next === undefined || next.startsWith("--")) out[key] = true;
    else { out[key] = next; i++; }
  }
  return out;
}

export const num = (x, d = 0) => (x === null || x === undefined || Number.isNaN(x) ? "—" : Number(x).toFixed(d));
export const pct = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? "—" : `${(100 * x).toFixed(d)}%`);
export const iso = (ms) => (ms ? new Date(ms).toISOString().replace("T", " ").slice(0, 16) + " UTC" : "—");
export const esc = (s) => String(s ?? "—").replace(/\|/g, "\\|");

export function mdTable(headers, rows) {
  const head = `| ${headers.map(esc).join(" | ")} |`;
  const sep = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((r) => `| ${r.map(esc).join(" | ")} |`).join("\n");
  return [head, sep, body].join("\n");
}

export function writeOutputs(outDir, base, markdown, jsonObj) {
  mkdirSync(outDir, { recursive: true });
  const mdPath = join(outDir, `${base}.md`);
  const jsonPath = join(outDir, `${base}.json`);
  writeFileSync(mdPath, markdown.endsWith("\n") ? markdown : markdown + "\n");
  writeFileSync(jsonPath, JSON.stringify(jsonObj, null, 2) + "\n");
  return { mdPath, jsonPath };
}

// ---------------------------------------------------------------------------
// public API (GET only, with small retry on transport errors)
// ---------------------------------------------------------------------------

async function fetchRetry(url, { asText = false, tries = 3 } = {}) {
  let lastErr;
  for (let t = 0; t < tries; t++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: asText ? "text/plain" : "application/json" } });
      if (res.status === 429) throw new Error(`429 rate limited by ${url} — stop and retry later`);
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return asText ? await res.text() : await res.json();
    } catch (e) {
      lastErr = e;
      if (String(e.message).includes("429")) throw e;
      await new Promise((r) => setTimeout(r, 400 * (t + 1)));
    }
  }
  throw lastErr;
}

export const getJson = (path) => fetchRetry(path.startsWith("http") ? path : `${API}${path}`);
export const getText = (url) => fetchRetry(url, { asText: true });

export const apiLadder = () => getJson("/api/ladder");
export const apiStatus = () => getJson("/api/status");
export const apiMeta = (days = 7) => getJson(`/api/meta?theater=armor&days=${days}`);
export const apiBot = (name) => getJson(`/api/bots/${encodeURIComponent(name)}`);
export const apiBotHistory = (name) => getJson(`/api/bots/${encodeURIComponent(name)}/history`);
export const apiBotOpponents = (name) => getJson(`/api/bots/${encodeURIComponent(name)}/opponents`);
export const apiMatches = ({ bot = null, limit = 50 } = {}) =>
  getJson(`/api/matches?limit=${Math.min(200, limit)}${bot ? `&bot=${encodeURIComponent(bot)}` : ""}`);
export const apiMatch = (id) => getJson(`/api/matches/${encodeURIComponent(id)}`);
export const apiRules = (version) => getJson(`/api/rules?version=${encodeURIComponent(version)}`);

// ---------------------------------------------------------------------------
// match orientation
//
// Server match records orient every score/winner as a-vs-b (winner 0 = a,
// winner 1 = b, winner null = drawn set/game), even in game 2 where the
// seats swap. Replay files orient by seat (header.bots[seat]). All helpers
// below convert to bot names immediately so the two never get mixed up.
// ---------------------------------------------------------------------------

export function gameWinnerBot(match, game) {
  if (game.winner === 0) return match.a.bot;
  if (game.winner === 1) return match.b.bot;
  return null;
}

export function gameScoreFor(match, game, bot) {
  if (bot === match.a.bot) return game.score[0];
  if (bot === match.b.bot) return game.score[1];
  return null;
}

/** seat (0/1 in the replay) a bot played in this game */
export function botSeat(match, game, bot) {
  const seat0Bot = game.swap ? match.b.bot : match.a.bot;
  return bot === seat0Bot ? 0 : 1;
}

/** points share 0..1 (win 1, draw 0.5) for `bot` over a list of games */
export function pointsShare(games, botOf) {
  let pts = 0, n = 0;
  for (const g of games) {
    const w = botOf(g);
    if (w === null) pts += 0.5;
    else if (w === g._bot) pts += 1;
    n++;
  }
  return n ? pts / n : null;
}

export function wld(games, winnerBotOf, bot) {
  let w = 0, l = 0, d = 0;
  for (const g of games) {
    const wb = winnerBotOf(g);
    if (wb === null) d++;
    else if (wb === bot) w++;
    else l++;
  }
  return { w, l, d, n: w + l + d, share: w + l + d ? (w + 0.5 * d) / (w + l + d) : null };
}

/** flatten done public sets into game rows: {match, game, a, b, scoreA} */
export function flattenGames(matches) {
  const out = [];
  for (const m of matches) {
    if (m.status !== "done") continue;
    for (const g of m.games ?? []) {
      const wb = gameWinnerBot(m, g);
      out.push({
        matchId: m.id, g: g.g, swap: !!g.swap, reason: g.reason, ticks: g.ticks,
        a: m.a.bot, b: m.b.bot, winnerBot: wb,
        scoreA: wb === null ? 0.5 : wb === m.a.bot ? 1 : 0,
        aScore: g.score[0], bScore: g.score[1],
        finishedAt: m.finished_at, seed: m.seed,
      });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Bradley–Terry refit (MM algorithm, draws count 0.5, weak prior vs the field)
// ---------------------------------------------------------------------------

export function bradleyTerry(games, { iterations = 300, prior = 1.0, anchor = 1000, priorRatings = null, priorGames = 6 } = {}) {
  const bots = [...new Set(games.flatMap((g) => [g.a, g.b]))];
  const idx = new Map(bots.map((b, i) => [b, i]));
  const n = bots.length;
  const wins = new Float64Array(n);      // points scored (win 1, draw 0.5)
  const played = new Float64Array(n);
  const pairN = new Map();               // "i,j" i<j -> games between i and j
  for (const g of games) {
    const i = idx.get(g.a), j = idx.get(g.b);
    wins[i] += g.scoreA; wins[j] += 1 - g.scoreA;
    played[i]++; played[j]++;
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    pairN.set(key, (pairN.get(key) ?? 0) + 1);
  }
  const opponents = Array.from({ length: n }, () => []);
  for (const [key, cnt] of pairN) {
    const [i, j] = key.split(",").map(Number);
    opponents[i].push([j, cnt]); opponents[j].push([i, cnt]);
  }
  // Prior: each bot plays `priorGames` pseudo-games against an opponent of
  // its own prior strength, splitting them evenly. With priorRatings (the
  // server's season rating) this anchors thin samples near the server
  // rating with resistance that grows as the refit tries to move away;
  // without them it is a neutral prior at the anchor.
  const priorStrength = bots.map((b) => {
    const r = priorRatings?.get(b);
    return r === undefined ? 1 : Math.pow(10, (r - anchor) / 400);
  });
  let p = Float64Array.from(priorStrength);
  let converged = false;
  for (let it = 0; it < iterations; it++) {
    const next = new Float64Array(n);
    let maxDelta = 0;
    for (let i = 0; i < n; i++) {
      let denom = priorGames / (p[i] + priorStrength[i]);
      for (const [j, cnt] of opponents[i]) denom += cnt / (p[i] + p[j]);
      next[i] = (wins[i] + 0.5 * priorGames) / denom;
    }
    // normalise geometric mean to 1 so the scale is identified
    const gm = Math.exp(next.reduce((s, x) => s + Math.log(x), 0) / n);
    for (let i = 0; i < n; i++) {
      next[i] /= gm;
      maxDelta = Math.max(maxDelta, Math.abs(Math.log(next[i] / p[i])));
    }
    p = next;
    if (maxDelta < 1e-9) { converged = true; break; }
  }
  // log-likelihood (draws contribute scoreA*log P + (1-scoreA)*log(1-P))
  let ll = 0;
  for (const g of games) {
    const pa = p[idx.get(g.a)] / (p[idx.get(g.a)] + p[idx.get(g.b)]);
    ll += g.scoreA * Math.log(pa) + (1 - g.scoreA) * Math.log(1 - pa);
  }
  const rows = bots.map((bot, i) => {
    let expected = 0, expectedVsPrior = 0;
    for (const [j, cnt] of opponents[i]) {
      expected += cnt * (p[i] / (p[i] + p[j]));
      expectedVsPrior += cnt * (priorStrength[i] / (priorStrength[i] + priorStrength[j]));
    }
    return {
      bot, strength: p[i],
      rating: anchor + 400 * Math.log10(p[i]), // Elo-style scale anchored by caller
      games: played[i], points: wins[i],
      pointsShare: played[i] ? wins[i] / played[i] : null,
      expectedPoints: expected,
      // actual minus points expected under the PRIOR (server) ratings:
      // positive = outscored what its server rating predicted vs this schedule
      calibration: played[i] ? wins[i] - expectedVsPrior : null,
      expectedVsPrior,
    };
  }).sort((x, y) => y.rating - x.rating);
  return { rows, converged, logLikelihood: ll, bots: n, games: games.length };
}

export function spearman(xs, ys) {
  const rank = (v) => {
    const sorted = [...v].map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
    const r = new Array(v.length);
    sorted.forEach(([, i], k) => { r[i] = k; });
    return r;
  };
  const rx = rank(xs), ry = rank(ys);
  const n = xs.length, mx = rx.reduce((a, b) => a + b, 0) / n, my = ry.reduce((a, b) => a + b, 0) / n;
  let cov = 0, vx = 0, vy = 0;
  for (let i = 0; i < n; i++) { cov += (rx[i] - mx) * (ry[i] - my); vx += (rx[i] - mx) ** 2; vy += (ry[i] - my) ** 2; }
  return vx && vy ? cov / Math.sqrt(vx * vy) : null;
}

// ---------------------------------------------------------------------------
// arena-sim (battle.training SDK) loading + rules resolution + replay verify
// ---------------------------------------------------------------------------

const SDK_URL = `${API}/sdk/arena-sim.mjs`;

export async function loadArenaSim({ arenaSim = null } = {}) {
  const candidates = [
    arenaSim,
    process.env.BT_ARENA_SIM,
    join(KIT_DIR, "arena-sim.mjs"),
    join(KIT_DIR, "..", "arena-sim.mjs"),
    join(KIT_DIR, ".cache", "arena-sim.mjs"),
  ].filter(Boolean).map((p) => resolve(p));
  let path = candidates.find((p) => existsSync(p));
  let source = path ? `local copy at ${path}` : null;
  if (!path) {
    const cacheDir = join(KIT_DIR, ".cache");
    mkdirSync(cacheDir, { recursive: true });
    path = join(cacheDir, "arena-sim.mjs");
    writeFileSync(path, await getText(SDK_URL));
    source = `downloaded from ${SDK_URL} to ${path}`;
  }
  const sim = await import(pathToFileURL(path).href);
  for (const fn of ["verifyReplay", "decodeReplay", "rulesFor", "rulesHash"]) {
    if (typeof sim[fn] !== "function") throw new Error(`arena-sim at ${path} does not export ${fn}()`);
  }
  return { sim, path, source };
}

/**
 * Resolve the exact rules a replay was played under.
 * The published SDK's rulesFor() silently falls back to Season 1 for a
 * version it does not know (e.g. s3.0.1, a map-mix patch of s3.0.0). So for
 * unknown versions we fetch the rules table from the API and prove it is
 * the server's exact rules by checking rulesHash(rules) === header.rulesHash.
 */
export async function resolveRules(sim, header) {
  const version = header.rulesVersion;
  if (sim.RULESETS && sim.RULESETS[version]) {
    const rules = sim.rulesFor(version);
    return { rules, source: `SDK RULESETS[${version}]`, hashOk: sim.rulesHash(rules) === header.rulesHash, apiRules: null };
  }
  const api = await apiRules(version);
  const rules = api.rules;
  const hashOk = sim.rulesHash(rules) === header.rulesHash && api.rules_hash === header.rulesHash;
  return { rules, source: `GET /api/rules?version=${version} (version not in local SDK)`, hashOk, apiRules: api };
}

/**
 * Re-simulate one replay and compare it against both the replay's own
 * recorded result and (when given) the server's game record.
 * A game verifies only if: rules hash matches, map hash matches, every
 * per-tick state hash matches, and the re-simulated final tick/winner/
 * reason/score equal the recorded ones.
 */
export async function verifyReplayText(sim, text, { serverGame = null, match = null, keepStates = false } = {}) {
  const replay = sim.decodeReplay(text);
  const { header, result } = replay;
  const resolved = await resolveRules(sim, header);
  let v = sim.verifyReplay(replay, { rules: resolved.rules });
  let terrainNote = null;
  if (!v.ok && v.reason === "map_mismatch") {
    // SDK builds whose TERRAIN_REV table predates this rules version miss
    // the heightClamp terrain flag; the Match constructor lets terrain
    // options override it. Retry once with the flag the s2/s3 line uses.
    const v2 = sim.verifyReplay(replay, { rules: resolved.rules, terrain: { heightClamp: true } });
    if (v2.ok || v2.reason !== "map_mismatch") { v = v2; terrainNote = "terrain heightClamp override (SDK TERRAIN_REV predates this rules version)"; }
  }
  const last = v.states[v.states.length - 1];
  const final = { tick: last.tick, winnerSeat: last.winner, reason: last.reason, score: [...last.score], over: last.over };
  const resultMatch =
    final.tick === result.ticks && final.winnerSeat === result.winner &&
    final.reason === result.reason && final.score[0] === result.score[0] && final.score[1] === result.score[1];
  // map seat-order replay outcome to bot names, then compare with the server record
  const winnerBot = final.winnerSeat === null ? null : header.bots[final.winnerSeat]?.name ?? null;
  const scoreByBot = {};
  header.bots.forEach((b, seat) => { scoreByBot[b.name] = final.score[seat]; });
  let serverMatch = null;
  if (serverGame && match) {
    const serverWinnerBot = gameWinnerBot(match, serverGame);
    serverMatch =
      winnerBot === serverWinnerBot &&
      final.tick === serverGame.ticks &&
      final.reason === serverGame.reason &&
      scoreByBot[match.a.bot] === serverGame.score[0] &&
      scoreByBot[match.b.bot] === serverGame.score[1];
  }
  const family = resolved.rules.urban && typeof sim.urbanFamilyFor === "function"
    ? sim.urbanFamilyFor(header.seed, resolved.rules.urban.families) : null;
  return {
    ok: v.ok && resultMatch && (serverMatch === null || serverMatch),
    engineOk: v.ok, reason: v.reason, firstMismatch: v.firstMismatch,
    rulesVersion: header.rulesVersion, rulesSource: resolved.source, rulesHashOk: resolved.hashOk,
    terrainNote, mapFamily: family,
    header: { seed: header.seed, mapHash: header.mapHash, drafts: header.drafts, bots: header.bots },
    ticksChecked: replay.ticks.length,
    final, recorded: { ticks: result.ticks, winnerSeat: result.winner, reason: result.reason, score: result.score },
    resultMatch, winnerBot, scoreByBot, serverMatch,
    states: keepStates ? v.states : undefined,
  };
}
