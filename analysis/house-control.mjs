// node analysis/house-control.mjs [deal count]
// Hold our scores fixed. Only the rival's schedule changes within each pair.
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { sampleSchedule } from "./house-schedule.mjs";
import { adaptiveGame } from "./adaptive-policies.mjs";
import { fixed, futuresGame } from "./parallel-futures.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import * as bridge9 from "../variants/bridge9.mjs";
import * as integerPlayer from "../variants/integer-player.mjs";
import * as finish from "../variants/kelly-finish.mjs";
import * as utility from "../variants/utility-dealer.mjs";
import * as fiveChip from "../variants/integer-dealer-five-chip.mjs";
import * as halfRisk from "../variants/half-risk-dealer.mjs";
import * as logDealer from "../variants/dealer-log.mjs";
import * as lookahead from "../variants/lookahead-dealer.mjs";
import * as joint from "../variants/joint-kelly.mjs";
import * as conviction from "../variants/conviction2.mjs";
import * as cover from "../variants/dealer-cover.mjs";

const alternate = { bets: integer.bets, dealerPick: g => g.round === 1
  ? { zone: "x:green:eagle", amount: 101 } : integer.dealerPick(g) };
const fields = {
  familiar: { bridge9, integerPlayer, finish, utility, alternate, fiveChip, halfRisk, logDealer },
  other: { lookahead, joint, conviction, cover },
};
const genome = { turns: [5, 9, 13], smooth: 0, growthWeight: 0.15, logLoss: 0.02,
  gain: 0.0075, preserveRecovery: true, horizon: 1 };
const n = Number(process.argv[2] ?? 1024);
if (!Number.isSafeInteger(n) || n <= 0 || n % 8) throw Error("Supply a positive multiple of eight");
const results = [];
for (let i = 0; i < n; i++) {
  const seed = "house-control-v1/" + i;
  const deck = deckFromSeed(seed);
  const shared = sampleSchedule(seed, deck);
  const separate = sampleSchedule(seed + "/other", deck);
  const run = (policy, schedule) => playGame(seed, policy, 4, 0, schedule).tokens;
  const scores = { fixed: run(fixed, shared), integer: run(integer, shared),
    repeat: run(adaptiveGame(true).policies["repeat-race"], shared),
    oneDraw: run(futuresGame()(genome), shared) };
  for (const [field, roster] of Object.entries(fields)) {
    const rivals = Object.entries(roster);
    const [name, rival] = rivals[i % rivals.length];
    results.push({ seed, field, name, scores, shared: run(rival, shared), separate: run(rival, separate) });
  }
}
const mean = xs => xs.reduce((s, x) => s + x, 0) / xs.length;
const points = (score, target) => (1 + Math.sign(score - target)) / 2;
for (const [field, rows] of Object.entries(Object.groupBy(results, r => r.field))) {
  for (const name of Object.keys(rows[0].scores)) {
    const score = which => rows.map(r => points(r.scores[name], r[which]));
    const lift = (r, which) => points(r.scores[name], r[which]) - points(r.scores.fixed, r[which]);
    const differences = rows.map(r => lift(r, "shared") - lift(r, "separate"));
    const delta = mean(differences);
    const margin = 1.96 * Math.sqrt(mean(differences.map(x => (x - delta) ** 2)) / (n - 1));
    console.log({ field, name, n, shared: mean(score("shared")), separate: mean(score("separate")),
      changeInLiftPP: 100 * delta, margin95PP: 100 * margin });
  }
}
