// Train only on modeled deals. Freeze finalists before looking at either
// holdout suite or any historical replay.
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { adaptiveGame } from "./adaptive-policies.mjs";
import { houseBet, sampleSchedule } from "./house-schedule.mjs";
import { checkpoints, fixed, futuresGame, randomFrom } from "./parallel-futures.mjs";
import { humanSeat, replayStrategy, RotationMismatch, verifiedMatches } from "./replay-round.mjs";
import { remaining } from "../agent/strategy.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import * as bridge9 from "../variants/bridge9.mjs";
import * as integerPlayer from "../variants/integer-player.mjs";
import * as finish from "../variants/kelly-finish.mjs";
import * as utility from "../variants/utility-dealer.mjs";
import * as fiveChip from "../variants/integer-dealer-five-chip.mjs";
import * as halfRisk from "../variants/half-risk-dealer.mjs";
import * as logDealer from "../variants/dealer-log.mjs";
import * as lookahead from "../variants/lookahead-dealer.mjs";
import * as jointKelly from "../variants/joint-kelly.mjs";
import * as conviction from "../variants/conviction2.mjs";
import * as cover from "../variants/dealer-cover.mjs";

const alternate = { bets: integer.bets, dealerPick: g => g.round === 1
  ? { zone: "x:green:eagle", amount: 101 } : integer.dealerPick(g) };
const familiar = { bridge9, integerPlayer, finish, utility, alternate, fiveChip, halfRisk, logDealer };
const shifted = { lookahead, jointKelly, conviction, cover };
const mean = xs => xs.reduce((sum, x) => sum + x, 0) / xs.length;
const outcome = (score, target) => Math.sign(score - target);
const changed = (a, b) => a?.zone !== b?.zone || a?.amount !== b?.amount;

const preset = { turns: checkpoints, horizon: 19, smooth: 0.25, growthWeight: 0.05,
  logLoss: 0.01, gain: 0.0075, preserveRecovery: true };
const selective = { ...preset, horizon: 1, smooth: 0, logLoss: 0.0025, gain: 0.0025 };
const genes = {
  turns: [[5], [9], [13], [5, 9], [5, 13], [9, 13], checkpoints],
  smooth: [0, 0.25, 0.5, 1],
  growthWeight: [0, 0.05, 0.15, 0.35],
  logLoss: [0.0025, 0.005, 0.01, 0.02],
  gain: [0.0025, 0.0075, 0.015],
  preserveRecovery: [false, true],
};

const { values } = parseArgs({ options: {
  replays: { type: "string", multiple: true },
  frozen: { type: "string" },
  training: { type: "string", default: "128" },
  selection: { type: "string", default: "384" },
  holdout: { type: "string", default: "2048" },
  shifted: { type: "string", default: "1024" },
  generations: { type: "string", default: "6" },
  population: { type: "string", default: "24" },
  suffixes: { type: "string", default: "6" },
  "audit-suffixes": { type: "string", default: "0" },
  "audit-games": { type: "string", default: "0" },
} });

function count(name, minimum = 0, maximum = Infinity) {
  const n = Number(values[name]);
  if (!Number.isSafeInteger(n) || n < minimum || n > maximum) throw Error(`Invalid --${name}`);
  return n;
}

// Shift the rival field and give it its own house calls. Also let the main
// table's non-seat-0 dealers call wild sometimes in this stress suite.
function alternateSchedule(seed, cards) {
  const random = randomFrom(seed);
  return cards.map((_, i) => {
    const dealerSeat = i % 4;
    if (dealerSeat === 0) return { dealerSeat };
    const left = remaining(cards.slice(0, i));
    const dealerBet = left.wild > 0 && random() < 0.2
      ? { zone: "wild", amount: 5 } : houseBet(left, dealerSeat, random(), random());
    return { dealerSeat, dealerBet };
  });
}

function synthetic(prefix, i, field, stressed = false, opponentsPerDeal = 1) {
  const seed = `blackstag-evolution-v1/${prefix}/${i}`;
  const cards = deckFromSeed(seed);
  const schedule = stressed ? alternateSchedule(seed + "/ours", cards) : sampleSchedule(seed, cards);
  const otherHouse = stressed ? alternateSchedule(seed + "/rival", cards) : schedule;
  const play = strategy => playGame(seed, strategy, 4, 0, schedule);
  const rivals = Object.entries(field);
  const targets = Array.from({ length: opponentsPerDeal }, (_, j) => {
    const [name, strategy] = rivals[(i + j) % rivals.length];
    return { name, chips: playGame(seed, strategy, 4, 0, otherHouse).tokens };
  });
  return { play, targets };
}

function trainingCases(prefix, n, suffixes) {
  return Array.from({ length: n }, (_, i) => {
    const { play, targets } = synthetic(prefix, i, familiar, false, 4);
    const policy = futuresGame(suffixes);
    const control = play(fixed).tokens;
    return genome => {
      const score = play(policy(genome)).tokens;
      const points = mean(targets.map(({ chips }) => (outcome(score, chips) - outcome(control, chips)) / 2));
      return points + 0.05 * Math.log((score + 1) / (control + 1));
    };
  });
}

function evolve(horizons, cases, selection, generations, population) {
  const random = randomFrom(`blackstag-evolution-v1/search/${horizons.join(",")}`);
  const sample = xs => xs[Math.floor(random() * xs.length)];
  const domains = { ...genes, horizon: horizons };
  const keys = Object.keys(domains);
  const tried = new Map();
  const leaders = () => [...tried.values()].sort((a, b) => b.training - a.training);
  function score(genome) {
    const key = JSON.stringify(keys.map(k => genome[k]));
    if (!tried.has(key)) tried.set(key, { genome, training: mean(cases.map(run => run(genome))) });
  }
  score({ ...(horizons.length === 1 ? selective : preset), horizon: horizons.at(-1) });
  for (let generation = 0; generation < generations; generation++) {
    const parents = leaders().slice(0, 8);
    const target = tried.size + population;
    while (tried.size < target) {
      const [a, b] = [sample(parents), sample(parents)];
      const genome = Object.fromEntries(keys.map(k => [k,
        !generation || random() < 0.27 ? sample(domains[k]) : (random() < 0.5 ? a : b).genome[k]]));
      score(genome);
    }
    const best = leaders()[0];
    console.error(`Horizon ${horizons.join("/")} generation ${generation + 1}: ${tried.size} genomes, best fitness ${best.training.toFixed(4)}`);
  }
  const shortlist = leaders().slice(0, 12).map(row =>
    ({ ...row, selection: mean(selection.map(run => run(row.genome))) }));
  shortlist.sort((a, b) => b.selection - a.selection);
  return { tested: tried.size, winner: shortlist[0], shortlist };
}

function compare(play, targets, genomes, suffixes, group, id, denseSuffixes = 0) {
  const { policies } = adaptiveGame(true);
  const policy = futuresGame(suffixes);
  const results = { integer: play(integer), fixed: play(fixed), "repeat-race": play(policies["repeat-race"]) };
  for (const [name, genome] of Object.entries(genomes)) results[name] = play(policy(genome));
  if (denseSuffixes) results["evolved-futures-dense"] = play(futuresGame(denseSuffixes)(genomes["evolved-futures"]));
  return {
    group, id, rival: targets[0].name, target: targets[0].chips,
    scores: Object.fromEntries(Object.entries(results).map(([name, value]) => [name, value.tokens])),
    changed: Object.fromEntries(Object.entries(results).map(([name, value]) => [name, checkpoints.filter(round =>
      changed(value.trace[round - 1].dealerBet, results.fixed.trace[round - 1].dealerBet) ||
      (value.trace[round - 1].acts?.startsWith("D ") && value.trace[round - 1].acts !== results.fixed.trace[round - 1].acts))])),
  };
}

function summarize(rows) {
  const metrics = {};
  for (const name of Object.keys(rows[0].scores)) {
    const n = rows.length;
    const outcomes = rows.map(r => outcome(r.scores[name], r.target));
    const diffs = rows.map((r, i) => (outcomes[i] - outcome(r.scores.fixed, r.target)) / 2);
    const diff = mean(diffs);
    const scores = rows.map(r => r.scores[name]).sort((a, b) => a - b);
    metrics[name] = {
      wlt: [1, -1, 0].map(x => outcomes.filter(y => y === x).length),
      pointsPct: 100 * (1 + mean(outcomes)) / 2,
      deltaPP: 100 * diff,
      margin95: n > 1 ? 196 * Math.sqrt(diffs.reduce((sum, x) => sum + (x - diff) ** 2, 0) / (n * (n - 1))) : null,
      p10: scores[Math.floor((n - 1) / 10)],
      growthPct: 100 * Math.expm1(mean(rows.map(r => Math.log((r.scores[name] + 1) / (r.scores.fixed + 1))))),
      changed: rows.filter(r => r.scores[name] !== r.scores.fixed).length,
      picksChanged: Object.fromEntries(checkpoints.map(round => [round, rows.filter(r => r.changed[name].includes(round)).length])),
    };
  }
  return { n: rows.length, metrics };
}

const suffixes = count("suffixes", 1, 256);
const auditSuffixes = count("audit-suffixes", 0, 256);
const auditGames = count("audit-games");
if (Boolean(auditSuffixes) !== Boolean(auditGames)) throw Error("Set both audit options together");
function train() {
  const generations = count("generations", 1, 12);
  const population = count("population", 1, 96);
  const training = trainingCases("training", count("training", 1), Math.min(suffixes, 2));
  const selection = trainingCases("selection", count("selection", 1), suffixes);
  return { oneDraw: evolve([1], training, selection, generations, population),
    multipleDraws: evolve([4, 19], training, selection, generations, population) };
}
const { oneDraw, multipleDraws } = values.frozen ? JSON.parse(readFileSync(values.frozen, "utf8")) : train();
const genomes = { "selective-race": selective, "parallel-futures": preset,
  "evolved-race": oneDraw.winner.genome, "evolved-futures": multipleDraws.winner.genome,
  "evolved-futures-one-draw": { ...multipleDraws.winner.genome, horizon: 1 } };
console.error(`Frozen genomes: ${JSON.stringify(genomes)}`);

const rows = [], excluded = [];
for (const [prefix, name, field, stressed] of [
  ["holdout", "holdout", familiar, false], ["shifted", "shifted", shifted, true],
]) {
  for (let i = 0, n = count(prefix); i < n; i++) {
    const { play, targets } = synthetic(prefix, i, field, stressed);
    rows.push(compare(play, targets, genomes, suffixes, name, i));
    if ((i + 1) % 256 === 0) console.error(`${name}: ${i + 1}/${n}`);
  }
}

for (let i = 0; i < auditGames; i++) {
  const { play, targets } = synthetic("suffix-audit", i, familiar);
  rows.push(compare(play, targets, genomes, suffixes, "suffix-audit", i, auditSuffixes));
}

const seen = new Set();
for (const directory of values.replays ?? []) {
  for (const { match, side, file, opponent, otherSide } of verifiedMatches(directory)) {
    if (seen.has(match.id) || humanSeat(side) !== 0 || side.table.length !== 4) continue;
    seen.add(match.id);
    const group = match.season.name;
    try {
      const targets = [{ name: otherSide.userId, chips: opponent }];
      rows.push(compare(p => replayStrategy(side, p, file), targets, genomes, suffixes, group, match.id));
    } catch (error) {
      if (!(error instanceof RotationMismatch)) throw error;
      excluded.push({ group, id: match.id, reason: error.message });
    }
  }
}

const groups = Object.groupBy(rows, r => r.group);
const seasons = groups["Agent Season 1"] ?? [];
const latest = seasons.filter(r => r.id > 12070);
if (latest.length) groups["after-12070"] = latest;
for (const group of ["holdout", "shifted"]) {
  for (const [name, games] of Object.entries(Object.groupBy(groups[group] ?? [], r => r.rival))) {
    groups[`${group}/${name}`] = games;
  }
}
const reports = Object.fromEntries(Object.entries(groups).map(([name, games]) => [name, summarize(games)]));
console.log(JSON.stringify({ settings: values, oneDraw, multipleDraws, reports, rows, excluded }));
