// node analysis/overlap-build.mjs seat-results.json data/field
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { MIN_BET, probabilities, remaining } from "../agent/strategy.mjs";
import { playerWinners, settleWinningBet } from "../sim/engine.mjs";
import { replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { recovery } from "./recovery-policies.mjs";

const base = recovery["chaos-phoenix"];
const modes = ["base", "double", "triple", "guarded", "hedged", "lateTriple",
  "minimumTriple", "smallGuarded", "trimOverlap"];
const read = path => JSON.parse(readFileSync(path, "utf8"));

function market(g) {
  const p = probabilities(g);
  const outcomes = [];
  for (const [zone, count] of Object.entries(remaining(g.history))) {
    if (!count) continue;
    const [, color, shape] = zone.split(":");
    const card = zone === "wild" ? { wild: true } : { color, shape };
    const winners = playerWinners(card, g.dealerBet);
    const [, c, s] = winners;
    const strength = card.wild ? 0 : Math.min(p[c], p[s]);
    outcomes.push({ winners, count, strength, total: card.wild ? 0 : p[c] + p[s] });
  }
  const crosses = outcomes.filter(o => o.strength > 1 / 3)
    .sort((a, b) => b.strength - a.strength || b.total - a.total);
  return { outcomes, crosses };
}

// Fund a bundle from cash first, then shrink existing non-bundle lines
// proportionally. Evaluate every remaining card before accepting the change.
function bundle(g, lines, zones, unit, outcomes, guarded) {
  const stack = g.players[g.you].tokens;
  const cost = unit * zones.length;
  if (cost > stack) return;
  const held = lines.filter(b => zones.includes(b.zone)).reduce((s, b) => s + b.amount, 0);
  const free = stack - held - cost;
  if (free < 0) return;
  const other = lines.reduce((s, b) => s + b.amount, 0) - held;
  const scale = other > free ? free / other : 1;
  const amounts = new Map(lines.map(b => [b.zone, zones.includes(b.zone) ? b.amount : Math.floor(b.amount * scale)]));
  for (const z of zones) amounts.set(z, (amounts.get(z) ?? 0) + unit);
  const proposal = Array.from(amounts, ([zone, amount]) => ({ zone, amount })).filter(b => b.amount >= MIN_BET);
  let log = 0;
  for (const { winners, count } of outcomes) {
    const after = bets => bets.reduce((chips, b) => chips + settleWinningBet(b, winners, g.dealerBet), stack);
    const chips = after(proposal);
    if (chips < (g.dealerSeat === 3 ? 10 : 5)) return;
    if (guarded) log += count * Math.log(chips / after(lines));
  }
  if (!guarded || log / g.deckLeft >= -0.0025) return proposal;
}

function trial(pair) {
  const game = read(join(workerData.dir, pair[0].id + ".json"));
  const side = game[pair[0].role];
  const cache = new Map(), markets = new Map(), results = {};
  const counts = { turns: 0, double: 0, triple: 0, eligible: 0, eligibleDouble: 0, eligibleTriple: 0 };
  for (const mode of modes) {
    let actions = 0;
    const policy = { dealerPick: base.dealerPick, bets(g) {
      const stack = g.players[g.you].tokens;
      const key = g.round + "/" + stack;
      if (!cache.has(key)) cache.set(key, base.bets(g));
      const lines = cache.get(key);
      if (g.round < 4 || g.round > 16 || (g.round > 12) !== (mode === "lateTriple")) return lines;
      if (!markets.has(g.round)) markets.set(g.round, market(g));
      const { outcomes, crosses } = markets.get(g.round);
      if (mode === "base") {
        const held = new Set(lines.map(b => b.zone));
        const double = o => held.has(o.winners[1]) && held.has(o.winners[2]);
        const triple = o => double(o) && held.has(o.winners[0]);
        counts.turns++;
        counts.double += Number(outcomes.some(double));
        counts.triple += Number(outcomes.some(triple));
        counts.eligible += Number(crosses.length > 0);
        counts.eligibleDouble += Number(crosses.some(double));
        counts.eligibleTriple += Number(crosses.some(triple));
        return lines;
      }
      if (mode === "trimOverlap") {
        const held = new Map(lines.map(b => [b.zone, b.amount]));
        const overlap = outcomes.find(o => held.has(o.winners[1]) && held.has(o.winners[2]));
        if (!overlap) return lines;
        const [, c, s] = overlap.winners;
        const drop = held.get(c) < held.get(s) ? c : s;
        const reduced = lines.filter(b => b.zone !== drop);
        if (outcomes.some(o => reduced.reduce((chips, b) =>
          chips + settleWinningBet(b, o.winners, g.dealerBet), stack) < 10)) return lines;
        actions++;
        return reduced;
      }
      if (!crosses.length) return lines;
      const [exact, color, shape, direction] = crosses[0].winners;
      const zones = [color, shape];
      if (mode !== "double") zones.push(exact);
      if (mode === "hedged") {
        zones.push(direction);
        if (outcomes.some(o => o.winners[0] === "wild")) zones.push("wild");
      }
      const minimum = mode === "minimumTriple" || mode === "smallGuarded";
      const unit = minimum ? MIN_BET : Math.max(MIN_BET, Math.floor(stack * 0.02));
      const proposal = bundle(g, lines, zones, unit, outcomes, mode === "guarded" || mode === "smallGuarded");
      if (!proposal) return lines;
      actions++;
      return proposal;
    } };
    const { trace, tokens } = replayStrategy(side, policy, pair[0].id);
    results[mode] = { actions, tokens, mid: trace[11].tokens };
  }
  if (pair.some(r => r.scores.fixed !== results.base.tokens)) throw Error("Mismatched baseline");
  return { results, counts, pair };
}

function report(games) {
  const sum = fn => games.reduce((s, g) => s + fn(g), 0);
  const n = games.length;
  const counts = Object.fromEntries(Object.keys(games[0].counts).map(k => [k, sum(g => g.counts[k])]));
  const metrics = {};
  for (const mode of modes) {
    const points = (g, name) => g.pair.reduce((s, r) => s + (1 + Math.sign(g.results[name].tokens - r.target)) / 2, 0);
    const delta = g => points(g, mode) - points(g, "base");
    const average = sum(delta) / n;
    const growth = field => 100 * Math.expm1(sum(g =>
      Math.log((1 + g.results[mode][field]) / (1 + g.results.base[field]))) / n);
    metrics[mode] = {
      actions: sum(g => g.results[mode].actions), deals: sum(g => Number(g.results[mode].actions > 0)),
      points: sum(g => points(g, mode)), net: sum(delta),
      margin95: 1.96 * Math.sqrt(sum(g => (delta(g) - average) ** 2) * n / (n - 1)),
      blowouts: sum(g => g.pair.filter(r => g.results[mode].tokens < 0.75 * r.target).length),
      mid: growth("mid"), final: growth("tokens"),
    };
  }
  return { n, counts, metrics };
}

if (isMainThread) {
  const pairs = Object.values(Object.groupBy(read(process.argv[2]), r => r.id)).filter(p => p.length === 2);
  const batches = await Promise.all(Array.from({ length: 6 }, (_, index) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { pairs: pairs.filter((_, i) => i % 6 === index), dir: process.argv[3] },
    });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", code => { if (code) reject(Error("Worker exited " + code)); });
  })));
  const games = batches.flat();
  const groups = Object.groupBy(games, g => g.pair[0].season);
  console.log(JSON.stringify({ excluded: pairs.length - games.length, all: report(games),
    seasons: Object.fromEntries(Object.entries(groups).map(([name, batch]) => [name, report(batch)])) }, null, 2));
} else {
  const games = [];
  for (const pair of workerData.pairs) {
    try { games.push(trial(pair)); } catch (e) { if (!(e instanceof RotationMismatch)) throw e; }
  }
  parentPort.postMessage(games);
}
