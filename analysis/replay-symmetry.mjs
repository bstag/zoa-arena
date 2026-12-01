/* Stress strategy tie-breaking on 48 deterministic, nonidentity changes of
   color and shape names per archived match. Draw order, wild timing, dealer
   rotation, historical actions, and opponent score stay paired. */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { challengers } from "./challengers.mjs";
import { fileURLToPath } from "node:url";
import { COLORS, SHAPES } from "../sim/engine.mjs";
import { humanSeat, recordedActions, replayStrategy, verifiedMatches } from "./replay-round.mjs";
import * as dealerCover from "../variants/dealer-cover.mjs";
import * as twoCardFloor from "../variants/two-card-floor.mjs";
import * as jointKelly from "../variants/joint-kelly.mjs";
import * as kellyFinish from "../variants/kelly-finish.mjs";

const draws = 48;
const specs = process.argv.slice(3);
const strategies = specs.length ? await challengers(specs) : { "dealer-cover": dealerCover, "two-card-floor": twoCardFloor, "joint-kelly": jointKelly, "kelly-finish": kellyFinish };
const cache = process.argv[2] ?? fileURLToPath(new URL("../.replay-cache/", import.meta.url));

function permutations(values) {
  if (!values.length) return [[]];
  return values.flatMap((value, i) => permutations(values.filter((_, j) => i !== j)).map((tail) => [value, ...tail]));
}

const mappings = [];
for (const colors of permutations(COLORS)) {
  for (const shapes of permutations(SHAPES)) {
    const zones = new Map(["wild", "ad", "wd"].map((zone) => [zone, zone]));
    for (const [c, color] of COLORS.entries()) {
      zones.set("c:" + color, "c:" + colors[c]);
      for (const [s, shape] of SHAPES.entries()) {
        zones.set("s:" + shape, "s:" + shapes[s]);
        zones.set(`x:${color}:${shape}`, `x:${colors[c]}:${shapes[s]}`);
      }
    }
    mappings.push(zones);
  }
}

function selectMappings(seed) {
  // Sort by independently keyed hashes to sample without replacement.
  return mappings.slice(1).map((zones, i) => ({
    zones, rank: createHash("sha256").update(`zoa-symmetry-v1:${seed}:${i}`).digest("hex"),
  })).sort((a, b) => a.rank.localeCompare(b.rank)).slice(0, draws);
}

function transformSide(side, zones, label) {
  const mapBet = (bet) => ({ ...bet, zone: zones.get(bet.zone) });
  const balances = [];
  for (const player of Object.values(side.table)) balances[player.seat] = 250;
  const rounds = side.rounds.map((round) => {
    const card = { ...round.card };
    if (!card.wild) {
      [, card.color, card.shape] = zones.get(`x:${card.color}:${card.shape}`).split(":");
    }
    const transformed = { ...round, card, bets: round.bets.map(mapBet),
      dealerBet: mapBet(round.dealerBet), winners: round.winners.map((zone) => zones.get(zone)) };
    for (const { seat } of Object.values(side.table)) {
      const delta = recordedActions(transformed, seat).reduce((sum, a) => sum + a.delta, 0);
      if (delta !== (round.deltas[seat] ?? 0)) throw new Error(`${label} round ${round.round} seat ${seat}: changed settlement`);
      balances[seat] += delta;
      if (balances[seat] !== round.tokens[seat]) throw new Error(`${label} round ${round.round} seat ${seat}: changed balance`);
    }
    return transformed;
  });
  assert.equal(balances[humanSeat(side)], side.score, label);
  return { ...side, rounds };
}

function checkStakes(g, bets) {
  let used = 0;
  for (const b of bets) {
    if (!Number.isSafeInteger(b.amount) || b.amount < 5) throw new Error("Stake must be an integer of at least five chips");
    used += b.amount;
  }
  if (used > g.players[g.you].tokens) throw new Error("Stake exceeds available chips");
}

const checked = Object.entries(strategies).map(([name, strategy]) => [name, {
  dealerPick(g) {
    const b = strategy.dealerPick(g);
    if (b.amount !== 0) checkStakes(g, [b]);
    return b;
  },
  bets(g) {
    const bets = strategy.bets(g);
    checkStakes(g, bets);
    return bets;
  },
}]);

function testMatch({ file, match, side, otherSide, opponent }) {
  for (const original of [side, otherSide]) assert.deepEqual(transformSide(original, mappings[0], file), original);
  const result = Object.fromEntries(checked.map(([name]) => [name, []]));
  for (const { zones } of selectMappings(match?.seed ?? file)) {
    const transformed = transformSide(side, zones, file);
    transformSide(otherSide, zones, file);
    for (const [name, strategy] of checked) {
      const score = replayStrategy(transformed, strategy, file).tokens;
      result[name].push(score);
    }
  }
  return { season: match?.season?.name ?? "unknown", opponent, result };
}

function report(label, matches) {
  console.log(`\n${label}: ${matches.length} source matches, ${matches.length * draws} paired relabelings`);
  console.log("strategy vs reference   W/L/T   L->W/W->L   chip score higher/lower/tied   source groups better/worse/same   win-rate change (approx. 95% interval, pp)");
  const comparisons = checked.map(([name]) => [name, checked[0][0]]);
  if (!specs.length) comparisons.push(["kelly-finish", "joint-kelly"]);
  for (const [name, reference] of comparisons) {
    let wins = 0, losses = 0, ties = 0, gained = 0, conceded = 0;
    let higher = 0, lower = 0;
    const differences = matches.map(({ result, opponent }) => {
      let netWins = 0;
      for (const [i, score] of result[name].entries()) {
        const baselineScore = result[reference][i];
        const outcome = Math.sign(score - opponent);
        const baseline = Math.sign(baselineScore - opponent);
        if (score > baselineScore) higher++;
        if (score < baselineScore) lower++;
        if (outcome > 0) wins++;
        else if (outcome < 0) losses++;
        else ties++;
        if (outcome > 0 && baseline < 0) gained++;
        if (outcome < 0 && baseline > 0) conceded++;
        netWins += Number(outcome > 0) - Number(baseline > 0);
      }
      return 100 * netWins / draws;
    });
    const n = differences.length;
    const mean = differences.reduce((s, d) => s + d, 0) / n;
    const better = differences.filter((d) => d > 0).length;
    const worse = differences.filter((d) => d < 0).length;
    const se = Math.sqrt(differences.reduce((s, d) => s + (d - mean) ** 2, 0) / ((n - 1) * n));
    const interval = n < 2 ? "n/a" : `[${(mean - 1.96 * se).toFixed(1)}, ${(mean + 1.96 * se).toFixed(1)}]`;
    console.log(`${name} vs ${reference}   ${wins}/${losses}/${ties}   ${gained}/${conceded}   ${higher}/${lower}/${n * draws - higher - lower}   ${better}/${worse}/${n - better - worse}   ${mean.toFixed(1)} ${interval}`);
  }
}

const cases = verifiedMatches(cache);
if (!cases.length) throw new Error("No verified source matches");
const results = cases.map(testMatch);
report("All sources", results);
for (const season of new Set(results.map((r) => r.season))) report(season, results.filter((r) => r.season === season));
