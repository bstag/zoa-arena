// node analysis/odd-bench.mjs data/field [synthetic deck count] [policy names...]
import { createHash } from "node:crypto";
import { experiments, followups } from "./odd-policies.mjs";
import { verifiedMatches, replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { remaining } from "../agent/strategy.mjs";

const games = verifiedMatches(process.argv[2] ?? "data/field")
  .filter(x => x.match?.season?.name === "Agent Season 1")
  .sort((a, b) => Date.parse(a.match.resolvedAt) - Date.parse(b.match.resolvedAt) || a.match.id - b.match.id);
if (!games.length) throw new Error("No Season 1 replays");
if (new Set(games.map(x => x.match.seed)).size !== games.length) {
  console.warn("Repeated deals in the archive. Match counts are not independent samples.");
}
const holdout = Math.ceil(games.length / 3);
const synthetic = Number(process.argv[3] ?? 0);
if (!Number.isSafeInteger(synthetic) || synthetic < 0) throw new Error("Invalid synthetic count");

// Approximate seat behavior from Season 0. House randomness is independent of
// shuffle, identical for competing policies, and never passed to a strategy.
function sampleSchedule(index, cards) {
  const random = (i, draw) => createHash("sha256").update(`house-odd-v1/${index}/${i}/${draw}`)
    .digest().readUInt32BE() / 2 ** 32;
  return cards.map((_, i) => {
    const dealerSeat = i % 4;
    if (!dealerSeat) return { dealerSeat };
    const left = remaining(cards.slice(0, i));
    const all = Object.keys(left).filter(z => z !== "wild");
    const live = all.filter(z => left[z]);
    const pool = dealerSeat !== 1 && random(i, 0) < 0.15 ? all : live;
    const zone = live.length ? pool[Math.floor(random(i, 1) * pool.length)] : "wild";
    return { dealerSeat, dealerBet: { zone, amount: 5 } };
  });
}

const policies = { ...experiments, ...followups };
const chosen = process.argv.slice(4);
const names = chosen.length ? [...new Set(["control", ...chosen])] : Object.keys(policies);
for (const name of names) if (!Object.hasOwn(policies, name)) throw new Error("Unknown policy " + name);
const records = [];
for (const [i, { side, opponent, file, match }] of games.entries()) {
  const row = { batch: i < games.length - holdout ? "earlier" : "later", id: match.id, opponent, scores: {} };
  for (const name of names) {
    const policy = policies[name];
    try {
      row.scores[name] = replayStrategy(side, policy, file).tokens;
    } catch (error) {
      if (!(error instanceof RotationMismatch)) throw error;
      row.scores[name] = null;
    }
  }
  records.push(row);
}

for (let i = 0; i < synthetic; i++) {
  const seed = "odd-v1-shuffle-" + i;
  const schedule = sampleSchedule(i, deckFromSeed(seed));
  const scores = {};
  for (const name of names) {
    const policy = policies[name];
    scores[name] = playGame(seed, policy, 4, 0, schedule).tokens;
  }
  records.push({ batch: "synthetic", id: seed, scores });
}

function summary(rows, name) {
  const eligible = rows.filter(r => r.scores.control != null && r.scores[name] != null);
  const scores = eligible.map(r => r.scores[name]).sort((a,b) => a-b);
  const n = eligible.length;
  if (!n) return { n };
  const count = f => eligible.filter(f).length;
  const result = { n, excluded: rows.length - n,
    higher: count(r => r.scores[name] > r.scores.control),
    lower: count(r => r.scores[name] < r.scores.control),
    p10: scores[Math.floor(n * 0.1)], median: (scores[Math.floor((n-1)/2)] + scores[Math.floor(n/2)]) / 2,
    belowMinimum: count(r => r.scores[name] < 5),
    growthPct: +(100 * Math.expm1(eligible.reduce((s,r) =>
      s + Math.log((r.scores[name]+1)/(r.scores.control+1)), 0) / n)).toFixed(3) };
  if (eligible[0].opponent == null) return result;
  const sign = (r, k) => Math.sign(r.scores[k] - r.opponent);
  const record = k => [1, -1, 0].map(v => count(r => sign(r, k) === v));
  return { ...result, record: record(name), base: record("control"),
    gained: count(r => sign(r, name) > 0 && sign(r, "control") <= 0),
    lost: count(r => sign(r, name) <= 0 && sign(r, "control") > 0) };
}

const real = records.filter(r => r.batch !== "synthetic");
const shared = real.filter(r => names.every(name => r.scores[name] != null));
const sets = { real, shared, earlier: shared.filter(r => r.batch === "earlier"),
  later: shared.filter(r => r.batch === "later"), synthetic: records.filter(r => r.batch === "synthetic") };
const reports = Object.fromEntries(Object.entries(sets).map(([key, rows]) =>
  [key, Object.fromEntries(names.map(name => [name, summary(rows, name)]))]));
console.log(JSON.stringify({ reports, records }));
