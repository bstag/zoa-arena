// Forecast opposing stacks from prior openings and our own observed house calls.
import { verifiedMatches, humanSeat } from "./replay-round.mjs";
import { openingProfile } from "./shadow-policies.mjs";
import { sampleSchedule } from "./house-schedule.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { fixed } from "./parallel-futures.mjs";
import { remaining } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import * as five from "../variants/integer-dealer-five-chip.mjs";
import * as joint from "../variants/joint-kelly.mjs";
import * as cover from "../variants/dealer-cover.mjs";
import * as half from "../variants/half-risk-dealer.mjs";

const models = { integer, five, joint, cover, half };
const rounds = [8, 12, 16, 19];
const error = (x, y) => Math.abs(Math.log2((x + 1) / (y + 1)));
const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
const median = xs => xs.slice().sort((a, b) => a - b)[Math.floor(xs.length / 2)];
const archive = new Map(), rows = [];
const games = verifiedMatches(process.argv[2] ?? "data/field")
  .sort((a, b) => Date.parse(a.match.resolvedAt) - Date.parse(b.match.resolvedAt));
const skipped = { format: 0, rotation: 0, deck: 0 };
for (const { match, side, otherSide } of games) {
  if (match.season.name !== "Agent Season 1") continue;
  if ([side, otherSide].some(s => humanSeat(s) !== 0 || s.table.length !== 4)) {
    skipped.format++;
    continue;
  }
  if (side.rounds.some((r, i) => r.dealerSeat !== i % 4)) {
    skipped.rotation++;
    continue;
  }
  const deck = deckFromSeed(match.seed);
  if (!deck.every((c, i) => {
    const actual = side.rounds[i].card;
    return c.wild ? actual.wild : c.color === actual.color && c.shape === actual.shape;
  })) {
    skipped.deck++;
    continue;
  }
  const prior = archive.get(otherSide.userId) ?? [];
  const resolved = Date.parse(match.resolvedAt);
  const cutoff = Math.min(...[resolved, Date.parse(side.playedAt), Date.parse(otherSide.playedAt)]
    .filter(Number.isFinite)) - 86400000;
  const opening = openingProfile(prior, cutoff, match.seed);
  const past = prior.filter(p => p.at < cutoff && p.seed !== match.seed).slice(-5);
  // Only feed a house wager to a player when it is visible on that turn.
  const shared = side.rounds.map(({ dealerSeat, dealerBet }) =>
    dealerSeat ? { dealerSeat, dealerBet } : { dealerSeat });
  function predict(model, schedule) {
    const policy = { bets: model.bets, dealerPick: g =>
      opening && g.round === 1 ? opening : model.dealerPick(g) };
    const { trace } = playGame(match.seed, policy, 4, 0, schedule);
    return rounds.map(r => trace[r - 1].tokens);
  }
  const predictions = Object.fromEntries(Object.entries(models).map(([name, model]) =>
    [name, predict(model, shared)]));
  const separate = Array.from({ length: 5 }, (_, i) =>
    predict(integer, sampleSchedule("shadow-control/" + match.id + "/" + i, deck)));
  const baseline = rounds.map((_, i) => median(separate.map(x => x[i])));
  const fitted = rounds.map((_, i) => {
    if (past.length < 3) return predictions.integer[i];
    const loss = name => mean(past.map(p => error(p.actual[i], p.predictions[name][i])));
    const best = Object.keys(models).sort((a, b) => loss(a) - loss(b))[0];
    return predictions[best][i];
  });
  // Use only the estimate after eight cards. Compare against the simulated
  // policy's own balance, which can differ from Blackstag's recorded stack.
  const control = playGame(match.seed, fixed, 4, 0, shared);
  const stack = control.trace[7].tokens;
  const ratio = (stack + 1) / (fitted[0] + 1);
  const action = ratio >= 1.5 ? "protect" : ratio <= 1 / 1.5 ? "raise" : "keep";
  const candidate = { bets: fixed.bets, dealerPick(g) {
    const pick = fixed.dealerPick(g);
    if (g.round !== 9 || action === "keep" || stack < 15) return pick;
    const risky = Object.entries(remaining(g.history)).some(([zone, count]) => {
      const [, color, shape] = zone.split(":");
      return count > 0 && zone !== "wild" && settleDealer(pick, { color, shape }) < 0;
    });
    if (!risky) return pick;
    const amount = action === "protect" ? Math.max(5, Math.floor(0.75 * pick.amount))
      : Math.min(stack - 5, Math.max(pick.amount, Math.floor(0.65 * stack)));
    return { ...pick, amount };
  } };
  const trial = action === "keep" ? control : playGame(match.seed, candidate, 4, 0, shared);
  const actual = rounds.map(r => otherSide.rounds[r - 1].tokens[0]);
  const ours = rounds.map(r => side.rounds[r - 1].tokens[0]);
  rows.push({ actual, ours, profiled: !!opening, baseline, shared: predictions.integer, fitted,
    action, stack, original: control.tokens, trial: trial.tokens });
  const { zone, amount } = otherSide.rounds[0].dealerBet;
  prior.push({ at: resolved, seed: match.seed, zone, amount, actual, predictions });
  archive.set(otherSide.userId, prior);
}
if (!rows.length) throw Error("No usable Season 1 replays");
console.log({ n: rows.length, skipped, profiled: rows.filter(r => r.profiled).length });
for (const [action, batch] of Object.entries(Object.groupBy(rows, r => r.action))) {
  const points = key => batch.reduce((sum, r) => sum + (1 + Math.sign(r[key] - r.actual[3])) / 2, 0);
  console.log({ action, games: batch.length, ahead: batch.filter(r => r.stack > r.actual[0]).length,
    behind: batch.filter(r => r.stack < r.actual[0]).length, changed: batch.filter(r => r.trial !== r.original).length,
    control: points("original"), trial: points("trial") });
}
for (const [i, round] of rounds.entries()) {
  const decisive = rows.filter(r => r.actual[i] !== r.ours[i]);
  const ahead = decisive.filter(r => r.ours[i] > r.actual[i]).length;
  console.log(round, "always predict majority", Math.max(ahead, decisive.length - ahead), "/", decisive.length);
  for (const direction of [1, -1]) {
    const calls = decisive.filter(r => direction * Math.log((r.ours[i] + 1) / (r.fitted[i] + 1)) >= Math.log(1.5));
    console.log(round, direction === 1 ? "predict ahead" : "predict behind",
      calls.filter(r => direction * (r.ours[i] - r.actual[i]) > 0).length, "/", calls.length);
  }
  for (const name of ["baseline", "shared", "fitted"]) {
    const errors = rows.map(r => error(r[name][i], r.actual[i]));
    const lead = decisive.map(r => (1 + Math.sign(r.ours[i] - r[name][i]) *
      Math.sign(r.ours[i] - r.actual[i])) / 2);
    console.log(round, name, "median factor", (2 ** median(errors)).toFixed(3),
      "within 10%", rows.filter(r => Math.abs(r[name][i] - r.actual[i]) <= 0.1 * r.actual[i]).length,
      "lead accuracy", mean(lead).toFixed(3), "decisive", decisive.length);
  }
}
