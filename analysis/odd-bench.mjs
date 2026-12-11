// node analysis/odd-bench.mjs data/field [synthetic deck count] [policy names...]
import { sampleSchedule } from "./house-schedule.mjs";
// Add --recovery to run just the second study, or --season0 for the older archive.
import { experiments, followups } from "./odd-policies.mjs";
import { verifiedMatches, replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";

const options = process.argv.slice(4);
const recoveryMode = options.includes("--recovery");
const season = options.includes("--season0") ? "Agent Season 0" : "Agent Season 1";
const cutoffs = options.filter(x => x.startsWith("--after-id="));
const after = cutoffs.length ? Number(cutoffs[0].slice("--after-id=".length)) : null;
if (cutoffs.length > 1 || (after !== null && (!Number.isSafeInteger(after) || after < 1))) {
  throw new Error("Use --after-id=NUMBER with one positive match ID");
}
const games = verifiedMatches(process.argv[2] ?? "data/field")
  .filter(x => x.match?.season?.name === season && (after === null || Number(x.match.id) > after))
  .sort((a, b) => Date.parse(a.match.resolvedAt) - Date.parse(b.match.resolvedAt) || a.match.id - b.match.id);
if (!games.length) throw new Error("No replays for " + season);
if (new Set(games.map(x => x.match.seed)).size !== games.length) {
  console.warn("Repeated deals in the archive. Match counts are not independent samples.");
}
const holdout = Math.ceil(games.length / 3);
const synthetic = Number(process.argv[3] ?? 0);
if (!Number.isSafeInteger(synthetic) || synthetic < 0) throw new Error("Invalid synthetic count");

const policies = recoveryMode
  ? { control: experiments.control, ...((await import("./recovery-policies.mjs")).recovery),
      "braked-chase": followups["braked-chase"], "reserve-50": followups["reserve-50"] }
  : { ...experiments, ...followups };
const chosen = options.filter(x => x !== "--recovery" && x !== "--season0" && !cutoffs.includes(x));
const names = chosen.length ? [...new Set(["control", ...chosen])] : Object.keys(policies);
for (const name of names) if (!Object.hasOwn(policies, name)) throw new Error("Unknown policy " + name);
const records = [];
function observe(row, name, run) {
  row.scores[name] = run.tokens;
  if (!recoveryMode) return;
  row.after12 ??= {};
  row.after12[name] = run.trace[11].tokens;
  if (name === "control") row.before9 = run.trace[7].tokens;
}
for (const [i, { side, opponent, file, match }] of games.entries()) {
  const row = { batch: i < games.length - holdout ? "earlier" : "later", id: match.id, opponent, scores: {} };
  for (const name of names) {
    const policy = policies[name];
    try {
      observe(row, name, replayStrategy(side, policy, file));
    } catch (error) {
      if (!(error instanceof RotationMismatch)) throw error;
      row.scores[name] = null;
    }
  }
  records.push(row);
}

for (let i = 0; i < synthetic; i++) {
  const seed = (recoveryMode ? "recovery-check-v1-" : "odd-v1-shuffle-") + i;
  const schedule = sampleSchedule(recoveryMode ? "recovery-" + i : i, deckFromSeed(seed));
  const row = { batch: "synthetic", id: seed, scores: {} };
  for (const name of names) {
    const policy = policies[name];
    observe(row, name, playGame(seed, policy, 4, 0, schedule));
  }
  records.push(row);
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
