// Independent matchups against three known policies on new shared deals.
// node analysis/recovery-stress.mjs 2048
import { playGame } from "../sim/simulate.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { sampleSchedule } from "./house-schedule.mjs";
import { recovery } from "./recovery-policies.mjs";
import { experiments } from "./odd-policies.mjs";
import * as fiveChip from "../variants/integer-dealer-five-chip.mjs";
import * as joint from "../variants/joint-kelly.mjs";

const n = Number(process.argv[2] ?? 2048);
if (!Number.isSafeInteger(n) || n < 1) throw new Error("Invalid deal count");
const policies = { control: experiments.control, ...recovery };
const rivals = { fiveChip, joint, redEagle: experiments["red-eagle"] };
const records = [];
for (let i = 0; i < n; i++) {
  const seed = "round-nine-stress-v1-" + i;
  const schedule = sampleSchedule(seed, deckFromSeed(seed));
  const play = p => playGame(seed, p, 4, 0, schedule).tokens;
  const scores = {}, targets = {};
  // All candidates share the control until round nine and after it, so
  // identical round-nine decisions on one deal have identical final scores.
  let state;
  const control = {
    ...policies.control,
    dealerPick(g) {
      if (g.round === 9) state = g;
      return policies.control.dealerPick(g);
    },
  };
  scores.control = play(control);
  const key = policy => {
    const { zone, amount } = policy.dealerPick(state);
    return zone + "/" + amount;
  };
  const ref = key(control);
  const memo = new Map([[ref, scores.control]]);
  for (const [name, policy] of Object.entries(recovery)) {
    const k = key(policy);
    if (!memo.has(k)) memo.set(k, play(policy));
    scores[name] = memo.get(k);
  }
  for (const [name, policy] of Object.entries(rivals)) targets[name] = play(policy);
  records.push({ seed, scores, targets });
}
const stats = {};
for (const name of Object.keys(policies)) {
  const count = predicate => records.filter(predicate).length;
  const higher = count(r => r.scores[name] > r.scores.control);
  const lower = count(r => r.scores[name] < r.scores.control);
  const log = records.reduce((s, r) => s + Math.log((1+r.scores[name]) / (1+r.scores.control)), 0);
  const p10 = records.map(r => r.scores[name]).sort((a,b) => a-b)[Math.floor(n/10)];
  const versus = {};
  for (const rival of Object.keys(rivals)) {
    const win = (r, who) => r.scores[who] > r.targets[rival];
    versus[rival] = {
      wins: count(r => win(r, name)),
      ties: count(r => r.scores[name] === r.targets[rival]),
      gained: count(r => win(r, name) && !win(r, "control")),
      lost: count(r => !win(r, name) && win(r, "control")),
    };
  }
  stats[name] = { higher, lower, growthPct: 100*Math.expm1(log/n), p10, versus };
}
console.log(JSON.stringify({ n, stats, records }));
