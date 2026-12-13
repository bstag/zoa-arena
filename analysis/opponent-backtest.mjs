// node analysis/opponent-backtest.mjs actions.json seat-results.json data/field
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { playGame } from "../sim/simulate.mjs";
import { buildProfile, reconstruct } from "./opponent-model.mjs";
import { adjust } from "./field-seat-trial.mjs";
import { fixed } from "./parallel-futures.mjs";
import { replayStrategy, RotationMismatch } from "./replay-round.mjs";

const read = path => JSON.parse(readFileSync(path, "utf8"));
const games = read(process.argv[2]);
const seats = read(process.argv[3]);
const targets = new Map(seats.filter(r => r.blackstag && r.rival !== 395).map(r => [r.id, r]));
const history = new Map(), rows = [];
const modes = ["baseline", "static", "adaptive"];
const checkpoints = [5, 9, 13, 17, 20];
const seen = new Set();
for (const { id, seed, start, at, sides } of games) {
  if (seen.has(id)) throw Error("Duplicate game " + id);
  seen.add(id);
  const target = targets.get(id);
  if (target) {
    const replay = read(join(process.argv[4], id + ".json"));
    const ours = replay[target.role];
    const opponent = replay[target.role === "challenger" ? "defender" : "challenger"];
    const schedule = ours.rounds.map(({ dealerSeat, dealerBet }) => dealerSeat ? { dealerSeat, dealerBet } : { dealerSeat });
    for (const mode of modes) {
      const profile = buildProfile(history.get(target.rival) ?? [], start, seed, mode);
      const { trace } = playGame(seed, reconstruct(profile), 4, 0, schedule);
      const opening = opponent.rounds[0].dealerBet;
      const metrics = checkpoints.map(round => {
        const i = round - 2;
        const stack = ours.rounds[i].tokens[0], actual = opponent.rounds[i].tokens[0];
        const estimate = trace[i].tokens;
        const call = opponent.rounds[i + 1];
        return { round, within: Math.abs(estimate - actual) <= 0.1 * actual,
          error: Math.abs(Math.log2((estimate + 1) / (actual + 1))),
          lead: stack === actual ? null : (1 + Math.sign(stack - estimate) * Math.sign(stack - actual)) / 2,
          zone: call?.dealerSeat === 0 ? trace[i + 1].dealerBet.zone === call.dealerBet.zone : null };
      });
      let score = target.scores.fixed;
      if (profile.opening) {
        try {
          score = replayStrategy(ours, { bets: fixed.bets, dealerPick(g) {
            const pick = fixed.dealerPick(g);
            if (![5, 9, 13].includes(g.round)) return pick;
            const shadow = { stack: trace[g.round - 2].tokens, pick: trace[g.round - 1].dealerBet };
            return adjust(g, pick, shadow, false);
          } }, id).tokens;
        } catch (e) {
          if (!(e instanceof RotationMismatch)) throw e;
          score = null;
        }
      }
      rows.push({ id, rival: target.rival, season: target.season, mode, profile, metrics,
        score, fixed: target.scores.fixed, target: target.target, priorAlign: target.scores.align,
        exact: trace[0].dealerBet.zone === opening.zone && trace[0].dealerBet.amount === opening.amount });
    }
  }
  for (const sample of sides) {
    if (!history.has(sample.id)) history.set(sample.id, []);
    history.get(sample.id).push({ ...sample, at, seed, matchId: id });
  }
}
if (!targets.size || rows.length !== targets.size * modes.length) throw Error("Incomplete backtest");
const alerts = rows.filter(r => r.mode === "adaptive" && (r.profile.openingStatus === "switch" ||
  Object.values(r.profile.parts).some(p => p.status === "switch")));
const flagged = new Set(alerts.map(r => r.id));
const sum = values => values.reduce((s, x) => s + Number(x), 0);
function report(batch) {
  return Object.fromEntries(modes.map(mode => {
    const group = batch.filter(r => r.mode === mode);
    const stats = checkpoints.map((round, i) => {
      const data = group.map(r => r.metrics[i]);
      const decisive = data.filter(r => r.lead !== null);
      return { round, within: sum(data.map(x => x.within)), correct: sum(decisive.map(x => x.lead)),
        decisive: decisive.length, callHits: sum(data.map(x => x.zone)), calls: data.filter(x => x.zone !== null).length,
        meanLogError: sum(data.map(x => x.error)) / data.length };
    });
    return [mode, { n: group.length, exact: sum(group.map(r => r.exact)), stats }];
  }));
}
const reports = { all: report(rows), season1: report(rows.filter(r => r.season === "Agent Season 1")),
  switch: report(rows.filter(r => flagged.has(r.id))) };
console.log(JSON.stringify({ reports, rows }));
