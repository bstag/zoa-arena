// Offline paired replay. See profile-matchups.md for results and the bot handoff.
// Optional argument: additional replay cache (defaults to the repository's own cache).
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeReplayScores } from "../agent/replay-cache.mjs";
import { MIN_BET } from "../agent/strategy.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import * as base from "../variants/integer-dealer.mjs";
import * as integerPlayer from "../variants/integer-player.mjs";
import { profileGame } from "./profile-game.mjs";
import { humanSeat, recordedActions, replayGroup } from "./replay-round.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const opponents = new Map([[409, "Septian"], [373, "ReviewForge"]]);
const games = new Map();
const date = value => Date.parse(value);
const cardKey = c => c.wild ? "wild" : c.color + "/" + c.shape;

function verify(replay) {
  const deck = deckFromSeed(replay.match.seed).map(cardKey);
  for (const side of [replay.challenger, replay.defender]) {
    if (side.rounds?.length !== 19) throw Error("incomplete table");
    const seat = humanSeat(side);
    let balance = 250;
    for (const [i, rd] of side.rounds.entries()) {
      if (rd.round !== i + 1 || cardKey(rd.card) !== deck[i] || !rd.deltas) throw Error("round or deal mismatch");
      const actions = recordedActions(rd, seat);
      if (actions.reduce((n, a) => n + a.delta, 0) !== (rd.deltas[seat] ?? 0)) throw Error("settlement mismatch");
      balance += rd.deltas[seat] ?? 0;
      if (balance !== rd.tokens?.[seat]) throw Error("balance mismatch");
    }
    if (balance !== side.score) throw Error("final score mismatch");
  }
}

const dirs = [join(root, "data/field"), join(root, "data/matchups"), process.argv[2] ?? join(root, ".replay-cache")];
for (const dir of dirs) {
  if (!existsSync(dir)) continue;
  for (const file of readdirSync(dir).filter(f => /^\d+\.json$/.test(f))) {
    const r = normalizeReplayScores(JSON.parse(readFileSync(join(dir, file), "utf8")));
    if (r.match?.status !== "resolved" || r.match.resolution !== "score" || games.has(r.match.id)) continue;
    if (![r.challenger, r.defender].some(s => opponents.has(s?.userId))) continue;
    try { verify(r); }
    catch (error) { console.warn(`Skipped ${file}: ${error.message}`); continue; }
    games.set(r.match.id, r);
  }
}
if (!games.size) throw Error("No verified target replays");

function earlierProfile(history, game) {
  const played = [game.match.resolvedAt, game.challenger.playedAt, game.defender.playedAt].map(date).filter(Number.isFinite);
  if (!played.length || !Number.isFinite(date(game.match.resolvedAt))) throw Error("Missing match time");
  const cutoff = Math.floor(Math.min(...played) / 86400000) * 86400000;
  const prior = history.filter(p => p.time < cutoff && p.seed !== game.match.seed).slice(-10);
  const bets = prior.flatMap(p => p.sample.betStakes);
  const active = prior.length >= 3 && bets.length > 0 && bets.reduce((a, b) => a + b, 0) / bets.length >= 0.70;
  const openings = prior.map(p => p.opening).filter(Boolean);
  const zones = new Map();
  for (const pick of openings) {
    if (!zones.has(pick.zone)) zones.set(pick.zone, []);
    zones.get(pick.zone).push(pick.amount);
  }
  let opening;
  for (const [zone, stakes] of zones) {
    if (openings.length < 3 || stakes.length * 3 < openings.length * 2) continue;
    stakes.sort((a,b) => a-b);
    const mid = Math.floor(stakes.length / 2);
    opening = { zone, amount: Math.round((stakes[mid] + stakes[Math.floor((stakes.length - 1) / 2)]) / 2) };
  }
  return { active, opening };
}

function earlyDealer(multiplier) {
  return { ...base, dealerPick(g) {
    const pick = base.dealerPick(g);
    if (g.round > 9 || pick.amount < MIN_BET) return pick;
    const stack = g.players[g.you].tokens;
    return { ...pick, amount: Math.min(stack, Math.max(MIN_BET, Math.round(pick.amount * multiplier))) };
  } };
}

const lower = earlyDealer(0.75), higher = earlyDealer(1.25);
const results = [];
for (const [uid, name] of opponents) {
  const cases = [], history = [];
  for (const game of games.values()) {
    const sides = [game.challenger, game.defender];
    const opponent = sides.find(s => s.userId === uid);
    if (!opponent) continue;
    const seat = sides.find(s => s !== opponent);
    const direct = seat.userId === 395;
    cases.push({ game, opponent, seat, direct });
    if (direct) {
      const { sample } = profileGame(game);
      const first = opponent.rounds[0];
      history.push({ sample, seed: game.match.seed, time: date(sample.at),
        opening: first.dealerSeat === humanSeat(opponent) ? first.dealerBet : null });
    }
  }
  history.sort((a,b) => a.time - b.time || a.sample.matchId - b.sample.matchId);
  for (const { game, seat, opponent, direct } of cases) {
    const { active, opening } = earlierProfile(history, game);
    const mirror = { ...base, dealerPick: g => g.round === 1 && opening ? opening : base.dealerPick(g) };
    const policies = { mirror, lower, higher, integerPlayer };
    const group = replayGroup(seat, { baseline: base, ...(active ? policies : {}) }, game.match.id);
    if (!group) continue;
    const scores = { baseline: group.baseline.tokens };
    for (const policy of Object.keys(policies)) scores[policy] = group[policy]?.tokens ?? scores.baseline;
    results.push({ id: game.match.id, name, direct, active, target: opponent.score, scores, season: game.match.season.name });
  }
}

for (const name of opponents.values()) {
  for (const direct of [true, false]) {
    const rows = results.filter(r => r.name === name && r.direct === direct);
    console.log(`\n${name} | ${direct ? "Blackstag" : "field substitute"} | ${rows.length} games | ${rows.filter(r => r.active).length} profile active`);
    console.log("policy            W/L/T       L->W W->L  other flips");
    for (const key of ["baseline", "mirror", "lower", "higher", "integerPlayer"]) {
      const counts = [0,0,0], gains = [], losses = [], other = [];
      for (const r of rows) {
        const b = Math.sign(r.scores.baseline - r.target), v = Math.sign(r.scores[key] - r.target);
        counts[v+1]++;
        if (v === 1 && b === -1) gains.push(r.id);
        else if (v === -1 && b === 1) losses.push(r.id);
        else if (v !== b) other.push(r.id);
      }
      const record = [counts[2], counts[0], counts[1]].join("/");
      console.log(key.padEnd(17), record.padEnd(11), gains.length, losses.length, other.length,
        direct && (gains.length || losses.length || other.length) ? JSON.stringify({ gains, losses, other }) : "");
    }
  }
}
