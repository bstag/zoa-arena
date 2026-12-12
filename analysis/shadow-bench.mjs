// node analysis/shadow-bench.mjs data/field 2048 [after-match-id]
// All policies are chosen from a historical profile and public table state.
// Current rival results enter only after the candidate games finish.
import { candidates, names, openingProfile, reliable } from "./shadow-policies.mjs";
import { verifiedMatches, humanSeat, replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { sampleSchedule } from "./house-schedule.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { experiments } from "./odd-policies.mjs";
import * as five from "../variants/integer-dealer-five-chip.mjs";
import * as joint from "../variants/joint-kelly.mjs";

const count = Number(process.argv[3] ?? 0);
const after = Number(process.argv[4] ?? 0);
if (![count, after].every(x => Number.isSafeInteger(x) && x >= 0)) throw Error("Invalid count or match cutoff");
const games = verifiedMatches(process.argv[2] ?? "data/field");
const archive = new Map();
const pastTables = new Map();
for (const { match, otherSide } of games) {
  const first = otherSide.rounds[0];
  if (first.dealerSeat !== humanSeat(otherSide) || !first.dealerBet) continue;
  const id = otherSide.userId;
  pastTables.set(match.id, otherSide);
  if (!archive.has(id)) archive.set(id, []);
  const { zone, amount } = first.dealerBet;
  archive.get(id).push({ id: match.id, at: Date.parse(match.resolvedAt), seed: match.seed, zone, amount });
}

// Backtest the proposed opening on old opponent tables only. Truncate at
// round 12 so later bankroll and win/loss cannot affect the filter.
const errors = new Map();
function calibrated(prior, opening, cutoff, seed) {
  if (!opening) return false;
  const samples = prior.filter(x => x.at < cutoff && x.seed !== seed)
    .sort((a,b) => b.at-a.at).slice(0,5);
  const deviations = samples.map(x => {
    const key = [x.id,opening.zone,opening.amount].join("/");
    if (errors.has(key)) return errors.get(key);
    const table = pastTables.get(x.id);
    const prefix = { ...table, rounds: table.rounds.slice(0,12) };
    const control = experiments.control;
    const policy = { bets: control.bets, dealerPick: g => g.round === 1 ? opening : control.dealerPick(g) };
    let error = Infinity;
    try {
      const forecast = replayStrategy(prefix, policy, x.id).tokens;
      const actual = prefix.rounds[11].tokens[humanSeat(table)];
      error = Math.abs(forecast - actual) / Math.max(1, actual);
    } catch (e) {
      if (!(e instanceof RotationMismatch)) throw e;
    }
    errors.set(key, error);
    return error;
  });
  return reliable(deviations);
}

const rows = [], excluded = [];
const checkpoints = [9, 13, 17, 18];
function evaluate(opening, trusted, run) {
  const { strategies, predictions } = candidates(opening, trusted);
  const scores = {}, balances = {};
  for (const name of names) {
    const result = run(strategies[name]);
    scores[name] = result.tokens;
    balances[name] = checkpoints.map(k => result.trace[k-2].tokens);
  }
  return { scores, balances, forecast: checkpoints.map(k => predictions[k]) };
}

for (const { match, file, side, otherSide, opponent } of games) {
  if (match.season.name !== "Agent Season 1" || Number(match.id) <= after) continue;
  const timestamps = [match.resolvedAt, side.playedAt, otherSide.playedAt].map(Date.parse).filter(Number.isFinite);
  if (!timestamps.length) throw Error("Missing timestamp in " + file);
  const at = Math.min(...timestamps);
  const prior = archive.get(otherSide.userId) ?? [];
  const profile = openingProfile(prior, at - 86400000, match.seed);
  const trusted = calibrated(prior, profile, at - 86400000, match.seed);
  try {
    const results = evaluate(profile, trusted, policy => replayStrategy(side, policy, file));
    rows.push({ id: match.id, at, opponent, rivalId: otherSide.userId, group: "real", trusted, ...results, profiled: !!profile,
      openingMatched: profile?.zone === otherSide.rounds[0].dealerBet?.zone,
      actual: checkpoints.map(k => otherSide.rounds[k-2].tokens[humanSeat(otherSide)]) });
  } catch (error) {
    if (!(error instanceof RotationMismatch)) throw error;
    excluded.push({ id: match.id, reason: error.message });
  }
}
if (!rows.length) throw Error("No eligible Season 1 games");
rows.sort((a,b) => a.at-b.at || a.id-b.id);

// Synthetic rivals are assigned in advance. The stale group simulates a
// switch from the red-eagle opening to blue lion without updating the profile.
const red = { zone: "x:red:eagle", amount: 94 };
const groups = [["five-chip", five, null], ["joint", joint, null],
  ["red-eagle", experiments["red-eagle"], red], ["stale", experiments.control, red]];
for (let i = 0; i < count; i++) {
  const seed = "shadow-stress-v1-" + i;
  const [group, rival, opening] = groups[i % groups.length];
  const schedule = sampleSchedule(seed, deckFromSeed(seed));
  const play = policy => playGame(seed, policy, 4, 0, schedule);
  const results = evaluate(opening, !!opening, play);
  const target = play(rival);
  rows.push({ id: seed, group, ...results, opponent: target.tokens,
    actual: checkpoints.map(k => target.trace[k-2].tokens) });
}

const real = rows.filter(r => r.group === "real");
const cp = "chaos-phoenix";
function report(batch) {
  const policies = {};
  for (const name of names) {
    const score = (r, key) => Math.sign(r.scores[key] - r.opponent);
    const n = fn => batch.filter(fn).length;
    const scores = batch.map(r => r.scores[name]).sort((a,b) => a-b);
    const delta = batch.map(r => 0.5 * (score(r, name) - score(r, cp)));
    const mean = delta.reduce((s,x) => s+x, 0) / batch.length;
    const se = Math.sqrt(delta.reduce((s,x) => s + (x-mean)**2, 0) / (batch.length*(batch.length-1)));
    const growth = batch.reduce((s,r) => s + Math.log((1+r.scores[name]) / (1+r.scores[cp])), 0);
    policies[name] = {
      wlt: [1,-1,0].map(x => n(r => score(r,name) === x)),
      gained: n(r => score(r,name) > 0 && score(r,cp) <= 0),
      lost: n(r => score(r,name) <= 0 && score(r,cp) > 0),
      changed: n(r => r.scores[name] !== r.scores[cp]),
      p10: scores[Math.floor(batch.length/10)],
      growthPct: 100 * Math.expm1(growth / batch.length),
      pointsPct: 100 * mean, margin95: batch.length > 1 ? 196 * se : null,
    };
  }
  const accuracy = checkpoints.map((round,i) => {
    const close = batch.filter(r => Math.abs(r.forecast[i] - r.actual[i]) <= 0.1 * r.actual[i]).length;
    const classOf = (own, other) => own > other*1.1 ? 1 : own < other*0.9 ? -1 : 0;
    const correct = batch.filter(r => classOf(r.balances[cp][i],r.forecast[i]) === classOf(r.balances[cp][i],r.actual[i])).length;
    return { round, close, correct };
  });
  return { n: batch.length, policies, accuracy };
}

const batches = { real, recent: real.slice(-Math.ceil(real.length / 3)),
  trusted: real.filter(r => r.trusted), profiled: real.filter(r => r.profiled), fallback: real.filter(r => !r.profiled),
  synthetic: rows.filter(r => r.group !== "real") };
for (const [group] of groups) batches[group] = rows.filter(r => r.group === group);
const reports = Object.fromEntries(Object.entries(batches).filter(([,v]) => v.length)
  .map(([name, batch]) => [name, report(batch)]));
const netWinsByRival = {};
for (const r of real) {
  const delta = Number(r.scores["copy-read"] > r.opponent) - Number(r.scores[cp] > r.opponent);
  netWinsByRival[r.rivalId] = (netWinsByRival[r.rivalId] ?? 0) + delta;
}
console.log(JSON.stringify({ reports, excluded, netWinsByRival, rows }));
