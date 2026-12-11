// Test independent shuffles with house-call patterns learned from Season 0.
// Only the current round's previously revealed cards enter its call mapping.
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { challengers } from "./challengers.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { remaining } from "../agent/strategy.mjs";
import { humanSeat, replayGroup, verifiedMatches } from "./replay-round.mjs";
import * as dealerCover from "../variants/dealer-cover.mjs";
import * as twoCard from "../variants/two-card-floor.mjs";
import * as kelly from "../variants/joint-kelly.mjs";
import * as hybrid from "../variants/kelly-finish.mjs";
import * as conviction from "../variants/conviction.mjs";

// Additional module paths select a paired challenger test against Joint Kelly.
const options = process.argv.slice(4);
const field = options.includes("--field");
const specs = options.filter((v) => v !== "--field");
const strategies = specs.length ? await challengers(specs) : { dealerCover, twoCard, kelly, hybrid };
const baselineName = Object.keys(strategies)[0];
const games = verifiedMatches(resolve(process.argv[2] ?? ".replay-cache"));
const training = games.filter((g) => g.match.season.name === "Agent Season 0");
const validation = games.filter((g) => g.match.season.name === "Agent Season 1");
if (!training.length || !validation.length) throw new Error("Supply replays from both seasons.");
for (const g of [...training, ...validation]) {
  if (humanSeat(g.side) !== 0 || Object.keys(g.side.table).length !== 4) throw new Error("This model expects the recorded four-seat, human-first ladder format.");
}
const buckets = new Map();

// Rank exact calls by remaining cards matching their color or shape.
// Keep called cards that are already out of the deck in a separate pool.
function order(left, available) {
  const exacts = Object.keys(left).filter((z) => z !== "wild");
  const colors = {}, shapes = {};
  for (const z of exacts) {
    const [, c, s] = z.split(":");
    colors[c] = (colors[c] ?? 0) + left[z];
    shapes[s] = (shapes[s] ?? 0) + left[z];
  }
  const weight = (z) => { const [, c, s] = z.split(":"); return colors[c] + shapes[s]; };
  return exacts.filter((z) => Boolean(left[z]) === available).sort((a, b) => weight(b) - weight(a));
}

for (const { side } of training) {
  const history = [];
  for (const rd of side.rounds) {
    if (rd.dealerSeat !== 0) {
      const left = remaining(history);
      const zone = rd.dealerBet.zone;
      const available = Boolean(left[zone]);
      const pool = order(left, available);
      const action = { wild: zone === "wild", available, quantile: (pool.indexOf(zone) + 0.5) / Math.max(1, pool.length) };
      const key = `${rd.round}/${rd.dealerSeat}`;
      for (const k of [key, key + "/" + left.wild]) {
        if (!buckets.has(k)) buckets.set(k, []);
        buckets.get(k).push(action);
      }
    }
    history.push(rd.card);
  }
}

function schedule(seed, salt) {
  const deck = deckFromSeed(seed);
  // One prior seat rotation per hand preserves the observed frequency of
  // skipped dealer turns. This does not simulate house players' bankrolls.
  const hash = (n) => createHash("sha256").update(`${seed}/${salt}/${n}`).digest().readUInt32BE();
  const template = training[hash(0) % training.length].side;
  return deck.map((_, i) => {
    const dealerSeat = template.rounds[i].dealerSeat;
    if (dealerSeat === 0) return { dealerSeat };
    const left = remaining(deck.slice(0, i));
    const key = `${i + 1}/${dealerSeat}`;
    const bucket = buckets.get(key + "/" + left.wild) ?? buckets.get(key);
    const action = bucket[hash(i + 1) % bucket.length];
    let zone = "wild";
    if (!action.wild || !left.wild) {
      let pool = order(left, action.available);
      if (!pool.length && !(action.available && left.wild)) pool = order(left, !action.available);
      if (pool.length) zone = pool[Math.max(0, Math.floor(action.quantile * pool.length))];
    }
    return { dealerSeat, dealerBet: { zone, amount: 5 } };
  });
}

const median = (xs) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return (sorted[Math.floor((xs.length - 1) / 2)] + sorted[Math.floor(xs.length / 2)]) / 2;
};
const paired = validation.map(game => ({ ...game, scores: replayGroup(game.side, strategies, game.file) }))
  .filter(game => game.scores);
if (!paired.length) throw new Error("No compatible validation hands");
console.log(`Calibration: ${training.length} training hands, ${paired.length}/${validation.length} compatible later validation hands.`);
const reps = 16;
for (const [name, strategy] of Object.entries(strategies)) {
  let fixedAgreement = 0, modelAgreement = 0;
  const fixedError = [], modelError = [];
  for (const { match, opponent, scores } of paired) {
    const truth = scores[name].tokens;
    const fixed = playGame(match.seed, strategy, 4, 0).tokens;
    const modeled = median(Array.from({ length: reps }, (_, r) =>
      playGame(match.seed, strategy, 4, 0, schedule(match.seed, r)).tokens));
    const result = (x) => Math.sign(x - opponent);
    fixedAgreement += Number(result(fixed) === result(truth));
    modelAgreement += Number(result(modeled) === result(truth));
    fixedError.push(Math.abs(Math.log2((fixed + 5) / (truth + 5))));
    modelError.push(Math.abs(Math.log2((modeled + 5) / (truth + 5))));
  }
  console.log(`${name}: outcome agreements fixed/template-median ${fixedAgreement}/${modelAgreement}; median absolute log2 score errors ${median(fixedError).toFixed(3)}/${median(modelError).toFixed(3)}`);
}

const count = Number(process.argv[3] ?? 4096);
if (!Number.isSafeInteger(count) || count < 1) throw new Error("Deck count must be a positive integer");
const stats = Object.fromEntries(Object.keys(strategies).map((s) => [s, { higher: 0, lower: 0, tied: 0, scores: [] }]));
const opponents = field ? { conviction, "dealer-cover": dealerCover } : {};
const headToHead = Object.fromEntries(Object.keys(strategies).map((s) => [
  s, Object.fromEntries(Object.keys(opponents).map((o) => [o, [0, 0, 0]])),
]));
for (let i = 0; i < count; i++) {
  const seed = field ? `zoa-field-check-v1-${i}` : `zoa-season0-template-stress-v1-${i}`;
  const house = schedule(seed, "stress");
  const targets = Object.entries(opponents).map(([name, policy]) =>
    [name, playGame(seed, policy, 4, 0, house).tokens]);
  let baseline;
  for (const [name, strategy] of Object.entries(strategies)) {
    const score = playGame(seed, strategy, 4, 0, house).tokens;
    if (name === baselineName) baseline = score;
    const row = stats[name];
    row[score > baseline ? "higher" : score < baseline ? "lower" : "tied"]++;
    row.scores.push(score);
    for (const [rival, target] of targets) headToHead[name][rival][1 - Math.sign(score - target)]++;
  }
}
console.log(`\n${count} fresh independent shuffles, sampled house schedules. Higher/lower/tied vs ${baselineName}, then median and 10th percentile chips.`);
for (const [name, row] of Object.entries(stats)) {
  const sorted = row.scores.slice().sort((a, b) => a - b);
  console.log(name, row.higher, row.lower, row.tied, median(row.scores), sorted[Math.floor(count / 10)]);
  for (const [rival, record] of Object.entries(headToHead[name])) console.log(`  vs ${rival}: ${record.join("/")} W/T/L`);
}
