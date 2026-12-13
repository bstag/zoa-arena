// node analysis/defense-audit.mjs data/field > defense.json
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import { verifiedMatches, replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { recovery } from "./recovery-policies.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import { remaining } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";

const dir = process.argv[2] ?? "data/field";
const forecasts = process.argv[3] ? new Map(JSON.parse(readFileSync(process.argv[3], "utf8")).rows
  .filter(r => r.mode === "adaptive").map(r => [r.id, r])) : null;
const games = verifiedMatches(dir).filter(g => g.match.season.name === "Agent Season 1" &&
  g.match.status === "resolved" && g.match.resolution === "score" &&
  g.side.table.length === 4 && g.side.humanSeat === 0 && g.otherSide.humanSeat === 0);
function pressure(rounds) {
  return { bets: integer.bets, dealerPick(g) {
    const pick = integer.dealerPick(g);
    const stack = g.players[g.you].tokens;
    if (!rounds.includes(g.round) || stack < 15) return pick;
    const risk = Object.entries(remaining(g.history)).some(([zone, count]) => {
      const [, color, shape] = zone.split(":");
      return count && zone !== "wild" && settleDealer(pick, { color, shape }) < 0;
    });
    return risk ? { ...pick, amount: Math.min(stack - 5, Math.max(pick.amount, Math.floor(stack * 0.65))) } : pick;
  } };
}
const policies = { integer, fixed: recovery["chaos-phoenix"], zoneOnly: recovery["controlled-chaos"],
  stakeOnly: recovery.phoenix, press5: pressure([5]), press9: pressure([9]), press13: pressure([13]),
  pressAll: pressure([5, 9, 13]) };
const rows = [];
for (const { match, side, otherSide, file, opponent } of games) {
  const raw = JSON.parse(readFileSync(join(dir, file), "utf8"));
  const role = side.role;
  const won = side.score > opponent;
  assert.equal(won, match.winnerId === 395, file);
  const rawWin = raw[role].score > raw[otherSide.role].score;
  const ratios = side.rounds.map((r, i) => (1 + r.tokens[0]) / (1 + otherSide.rounds[i].tokens[0]));
  const gap = side.score < 0.75 * opponent;
  // First round after which the relative deficit never recovered to 25% or less.
  const index = gap ? 1 + side.rounds.findLastIndex((r, i) => r.tokens[0] >= 0.75 * otherSide.rounds[i].tokens[0]) : -1;
  const rd = side.rounds[index];
  const detail = gap ? {
    round: rd.round, kind: rd.dealerSeat === 0 ? "dealer" : rd.bets.some(b => b.seat === 0) ? "player" : "sit",
    card: rd.card, ours: rd.dealerSeat === 0 ? rd.dealerBet : rd.bets.filter(b => b.seat === 0),
    theirs: otherSide.rounds[index].dealerSeat === 0 ? otherSide.rounds[index].dealerBet :
      otherSide.rounds[index].bets.filter(b => b.seat === 0),
    before: index ? [side.rounds[index - 1].tokens[0], otherSide.rounds[index - 1].tokens[0]] : [250, 250],
    after: [rd.tokens[0], otherSide.rounds[index].tokens[0]],
    largestDrop: ratios.map((x, i) => ({ round: i + 1, multiplier: x / (ratios[i - 1] ?? 1) }))
      .sort((a, b) => a.multiplier - b.multiplier)[0].round,
  } : null;
  let scores = {};
  try {
    for (const [name, policy] of Object.entries(policies)) scores[name] = replayStrategy(side, policy, file).tokens;
    if (forecasts) {
      const forecast = forecasts.get(match.id);
      assert.equal(forecast?.rival, otherSide.userId, "Missing matched forecast for " + match.id);
      const opening = forecast.profile.opening;
      const base = recovery["chaos-phoenix"];
      scores.mirror = replayStrategy(side, { bets: base.bets, dealerPick(g) {
        const pick = base.dealerPick(g);
        return g.round === 1 && opening && opening.zone !== "wild" ? { ...pick, zone: opening.zone } : pick;
      } }, file).tokens;
    }
  } catch (e) {
    if (!(e instanceof RotationMismatch)) throw e;
    scores = null;
  }
  rows.push({ id: match.id, role, rival: otherSide.name, score: side.score, opponent, won, rawWin, detail, scores });
}
function countBy(rows, key) {
  return Object.fromEntries(Object.entries(Object.groupBy(rows, key)).map(([k, xs]) => [k, xs.length]));
}
const summary = {};
for (const [role, group] of Object.entries(Object.groupBy(rows, r => r.role))) {
  const losses = group.filter(r => !r.won);
  const gaps = losses.filter(r => r.detail).sort((a, b) => a.score / a.opponent - b.score / b.opponent);
  const comparable = group.filter(r => r.scores);
  const results = {};
  for (const name of ["score", ...Object.keys(policies), ...(forecasts ? ["mirror"] : [])]) {
    const value = r => name === "score" ? r.score : r.scores[name];
    results[name] = { wins: comparable.filter(r => value(r) > r.opponent).length,
      ties: comparable.filter(r => value(r) === r.opponent).length,
      blowouts: comparable.filter(r => value(r) < 0.75 * r.opponent).length,
      rescued: comparable.filter(r => r.detail && value(r) > r.opponent).length,
      givenBack: comparable.filter(r => r.won && value(r) <= r.opponent).length };
  }
  summary[role] = { n: group.length, wins: group.length - losses.length, losses: losses.length,
    falseLoss: group.filter(r => r.won && !r.rawWin).length, falseWin: group.filter(r => !r.won && r.rawWin).length,
    tight: losses.filter(r => r.score >= 0.97 * r.opponent).length, blowouts: gaps.length,
    lastingGap: countBy(gaps, r => r.detail.round), action: countBy(gaps, r => r.detail.kind),
    largestDrop: countBy(gaps, r => r.detail.largestDrop),
    worst20: gaps.slice(0, 20).map(r => r.id), comparable: comparable.length, results };
}
if (!rows.length) throw Error("No games");
console.log(JSON.stringify({ summary, rows }, null, 2));
