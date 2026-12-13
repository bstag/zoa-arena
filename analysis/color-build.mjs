// node analysis/color-build.mjs seat-results.json data/field
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { probabilities, MIN_BET } from "../agent/strategy.mjs";
import { replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { recovery } from "./recovery-policies.mjs";

const base = recovery["chaos-phoenix"];
const modes = ["base", "earlyColors", "edgeColors", "edgeBoth", "removeColors"];
const read = path => JSON.parse(readFileSync(path, "utf8"));

function candidates(g) {
  const probabilitiesByZone = Object.entries(probabilities(g));
  function full(prefix) {
    const group = probabilitiesByZone.filter(([z]) => z.startsWith(prefix));
    if (!group.some(([, p]) => p * g.deckLeft <= 1)) return [];
    return group.filter(([, p]) => p * g.deckLeft === 4).map(([z]) => z);
  }
  return { colors: full("c:"), shapes: full("s:") };
}

function change(mode, g, lines, { colors, shapes }) {
  if (mode === "removeColors") return lines.filter(b => !b.zone.startsWith("c:"));
  const edge = g.deckLeft < 12;
  if (mode === "base" || (mode === "earlyColors") === edge) return lines;
  const zones = mode === "edgeBoth" ? colors.concat(shapes) : colors;
  if (!zones.length) return lines;
  const cash = g.players[g.you].tokens - lines.reduce((s, b) => s + b.amount, 0);
  if (cash < MIN_BET * (zones.length + 2)) return lines;
  const result = lines.map(b => ({ ...b }));
  for (const zone of zones) {
    const line = result.find(b => b.zone === zone);
    if (line) line.amount += MIN_BET;
    else result.push({ zone, amount: MIN_BET });
  }
  return result;
}

function run(pair) {
  const game = read(join(workerData.dir, pair[0].id + ".json"));
  const side = game[pair[0].role];
  const cache = new Map(), draws = new Map();
  const results = {};
  const counts = { early: 0, late: 0, earlyCovered: 0, lateCovered: 0 };
  for (const mode of modes) {
    const policy = { dealerPick: base.dealerPick, bets(g) {
      const key = g.round + "/" + g.players[g.you].tokens;
      if (!cache.has(key)) cache.set(key, base.bets(g));
      const lines = cache.get(key);
      if (g.round < 4 || g.round > 12) return lines;
      if (!draws.has(g.round)) draws.set(g.round, candidates(g));
      const market = draws.get(g.round);
      if (mode === "base" && market.colors.length) {
        const phase = g.deckLeft < 12 ? "late" : "early";
        counts[phase]++;
        if (lines.some(b => market.colors.includes(b.zone))) counts[phase + "Covered"]++;
      }
      return change(mode, g, lines, market);
    } };
    const result = replayStrategy(side, policy, pair[0].id);
    results[mode] = [result.trace[7].tokens, result.trace[11].tokens, result.tokens];
  }
  if (pair.some(r => r.scores.fixed !== results.base[2])) throw Error("Baseline mismatch " + pair[0].id);
  return { results, counts, targets: pair.map(r => r.target) };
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
  const sum = fn => games.reduce((s, g) => s + fn(g), 0);
  console.log({ pairs: pairs.length, kept: games.length });
  for (const k of Object.keys(games[0].counts)) console.log(k, sum(g => g.counts[k]));
  for (const mode of modes) {
    const growth = [0, 1, 2].map(i => 100 * Math.expm1(sum(g =>
      Math.log((1 + g.results[mode][i]) / (1 + g.results.base[i]))) / games.length));
    const points = (g, name) => g.targets.reduce((s, t) => s + (1 + Math.sign(g.results[name][2] - t)) / 2, 0);
    const delta = g => points(g, mode) - points(g, "base");
    const mean = sum(delta) / games.length;
    const margin = 1.96 * Math.sqrt(sum(g => (delta(g) - mean) ** 2) * games.length / (games.length - 1));
    console.log({ mode, growth, points: sum(g => points(g, mode)), margin, changed: sum(g => Number(g.results[mode][2] !== g.results.base[2])) });
  }
} else {
  const games = [];
  for (const pair of workerData.pairs) {
    try { games.push(run(pair)); } catch (e) { if (!(e instanceof RotationMismatch)) throw e; }
  }
  parentPort.postMessage(games);
}
