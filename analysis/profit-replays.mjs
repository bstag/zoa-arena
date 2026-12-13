// node analysis/profit-replays.mjs data/field > profit-results.json
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { normalizeReplayScores } from "../agent/replay-cache.mjs";
import { COLORS, remaining } from "../agent/strategy.mjs";
import { playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";
import { replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { recovery } from "./recovery-policies.mjs";
import { alternatives, coverageMarket, evaluate } from "./profit-floor.mjs";
import { asymmetric, targets } from "./asymmetric.mjs";

const base = recovery["chaos-phoenix"];
const roles = ["challenger", "defender"];
const overlap = isMainThread ? process.argv.includes("--overlap") : workerData.overlap;
const modes = overlap ? ["base", ...Object.keys(targets)] :
  ["base", "floor", "coverage", "balanced", "midFloor", "lateFloor", "skewFloor"];
const cardKey = c => c.wild ? "wild" : `x:${c.color}:${c.shape}`;
const signature = xs => xs.slice().sort().join(",");
const fullDeck = signature(Object.entries(remaining([])).flatMap(([z, n]) => Array(n).fill(z)));

function validate(game) {
  const { match, challenger, defender } = game;
  if (!match?.id || match.status !== "resolved" || match.resolution !== "score" ||
    roles.some(k => game[k]?.rounds?.length !== 19 || game[k].table?.length !== 4 || Number(game[k].humanSeat) !== 0)) return "format";
  if (signature(challenger.rounds.map(r => cardKey(r.card))) !== fullDeck ||
      challenger.rounds.some((r, i) => cardKey(r.card) !== cardKey(defender.rounds[i].card))) return "deck";
  for (const side of [challenger, defender]) {
    let balance = 250;
    for (const [i, r] of side.rounds.entries()) {
      if (r.round !== i + 1 || !r.dealerBet || !r.winners || !r.deltas || !r.tokens) return "missing";
      if (signature(r.winners) !== signature(playerWinners(r.card, r.dealerBet))) return "winners";
      const lines = r.dealerSeat === 0 ? [r.dealerBet] : r.bets.filter(b => b.seat === 0);
      let delta = 0;
      for (const b of lines) {
        const actual = b.amount * (b.mult || -1);
        const computed = r.dealerSeat === 0 ? settleDealer(b, r.card) : settleWinningBet(b, r.winners, r.dealerBet);
        if (actual !== computed) return "multiplier";
        delta += actual;
      }
      balance += delta;
      if (delta !== (r.deltas[0] ?? 0) || balance !== r.tokens[0]) return "balance";
    }
    if (balance !== side.score) return "score";
  }
  if (challenger.score !== defender.score &&
      match.winnerId !== (challenger.score > defender.score ? challenger : defender).userId) return "winnerId";
}

const blank = () => ({ turns: 0, possible: 0, legal: 0, captured: 0, unresolved: 0 });
function record(stats, market, choices) {
  stats.turns++;
  if (market.cost < 1 - 1e-9) stats.possible++;
  if (choices.floor.floor > 0) stats.legal++;
  else if (market.cost < 1 - 1e-9) stats.unresolved++;
  if (choices.base.floor > 0) stats.captured++;
}

function trial(side, label) {
  const cache = new Map(), markets = new Map(), scores = {};
  const audit = Array.from({ length: 19 }, blank);
  for (const mode of modes) {
    let changes = 0, expectedHits = 0;
    const changed = new Set();
    const policy = { dealerPick: base.dealerPick, bets(g) {
      const stack = g.players[g.you].tokens;
      const key = g.round + "/" + stack;
      if (!markets.has(g.round)) markets.set(g.round, coverageMarket(g));
      const market = markets.get(g.round);
      if (!cache.has(key)) {
        const options = alternatives(g, market, base.bets(g));
        if (overlap) Object.assign(options, asymmetric(g, market, options));
        cache.set(key, options);
      }
      const choices = cache.get(key);
      if (mode === "base") record(audit[g.round - 1], market, choices);
      let arm = mode;
      if (mode === "midFloor") arm = g.round <= 12 ? "floor" : "base";
      if (mode === "lateFloor") arm = g.round > 12 ? "floor" : "base";
      if (mode === "skewFloor") {
        const seen = COLORS.map(c => g.history.filter(card => card.color === c).length);
        arm = g.round <= 12 && Math.max(...seen) >= 3 && seen.includes(0) ? "floor" : "base";
      }
      if (choices[arm] !== choices.base) {
        changes++;
        expectedHits += choices[arm].profit;
        changed.add(g.round);
      }
      return choices[arm].lines;
    } };
    const result = replayStrategy(side, policy, label);
    scores[mode] = { chips: result.tokens, mid: result.trace[11].tokens, changes };
    if (overlap) {
      const hits = result.trace.filter((t,i) => changed.has(i+1) && t.tokens > (result.trace[i-1]?.tokens ?? 250)).length;
      Object.assign(scores[mode], { hits, expectedHits });
    }
  }
  return { audit, scores };
}

// Audit actual player actions separately at the stack the recorded player had.
function originals(side, totals) {
  const history = [];
  for (const [i, r] of side.rounds.entries()) {
    const stack = i ? side.rounds[i - 1].tokens[0] : 250;
    if (r.dealerSeat !== 0 && stack >= 5) {
      const g = { history, deckLeft: 19 - i, dealerBet: r.dealerBet, players: [{ tokens: stack }], you: 0 };
      const m = coverageMarket(g);
      const lines = r.bets.filter(b => b.seat === 0);
      const actual = evaluate(m, stack, lines);
      if (!actual) throw Error("Unaffordable recorded bets");
      record(totals[i], m, alternatives(g, m, lines));
    }
    history.push(r.card);
  }
}

function batch(files, dir) {
  const recorded = Array.from({ length: 19 }, blank);
  const exclusions = {}, rows = [], ids = [];
  for (const file of files) {
    const game = normalizeReplayScores(JSON.parse(readFileSync(join(dir, file), "utf8")));
    const problem = validate(game);
    if (problem) {
      exclusions[problem] = (exclusions[problem] ?? 0) + 1;
      continue;
    }
    ids.push(game.match.id);
    const schedules = new Map();
    for (const [i, role] of roles.entries()) {
      const side = game[role], rival = game[roles[1 - i]];
      originals(side, recorded);
      const schedule = JSON.stringify(side.rounds.map(r => [r.dealerSeat, r.dealerSeat ? r.dealerBet.zone : null]));
      try {
        if (!schedules.has(schedule)) schedules.set(schedule, trial(side, file));
        rows.push({ id: game.match.id, season: game.match.season.name, role, rival: rival.userId,
          target: rival.score, us: side.userId === 395, ...schedules.get(schedule) });
      } catch (e) {
        if (!(e instanceof RotationMismatch)) throw e;
        exclusions.rotationSides = (exclusions.rotationSides ?? 0) + 1;
      }
    }
  }
  return { rows, recorded, exclusions, ids };
}

function add(target, source) {
  for (const [k, v] of Object.entries(source)) target[k] = (target[k] ?? 0) + v;
}
function report(rows) {
  const n = rows.length, metrics = {};
  for (const mode of modes) {
    let wins = 0, ties = 0, blowouts = 0, changes = 0, mid = 0, final = 0;
    const pairs = new Map();
    for (const { id, scores, target } of rows) {
      const { chips } = scores[mode];
      const result = Math.sign(chips - target);
      wins += Number(result > 0);
      ties += Number(result === 0);
      blowouts += Number(chips < target * 0.75);
      changes += scores[mode].changes;
      mid += Math.log((1 + scores[mode].mid) / (1 + scores.base.mid));
      final += Math.log((1 + chips) / (1 + scores.base.chips));
      const pair = pairs.get(id) ?? { count: 0, delta: 0 };
      pair.count++;
      pair.delta += (result - Math.sign(scores.base.chips - target)) / 2;
      pairs.set(id, pair);
    }
    const clusters = [...pairs.values()];
    const net = clusters.reduce((s, p) => s + p.delta, 0);
    const variance = clusters.reduce((s, p) => s + (p.delta - p.count * net / n) ** 2, 0);
    metrics[mode] = { wins, losses: n - wins - ties, ties, blowouts, changes, net,
      margin95: 1.96 * Math.sqrt(variance * pairs.size / (pairs.size - 1)),
      midPct: 100 * Math.expm1(mid / n), finalPct: 100 * Math.expm1(final / n) };
  }
  return { n, metrics };
}

if (!isMainThread) {
  parentPort.postMessage(batch(workerData.files, workerData.dir));
} else {
  const dir = process.argv[2] ?? "data/field";
  const files = readdirSync(dir).filter(f => /^\d+\.json$/.test(f));
  const batches = await Promise.all(Array.from({ length: 6 }, (_, index) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: { dir, overlap, files: files.filter((_, i) => i % 6 === index) } });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", code => { if (code) reject(Error("Worker exited " + code)); });
  })));
  const ids = batches.flatMap(b => b.ids);
  const rows = batches.flatMap(b => b.rows);
  if (!rows.length || new Set(ids).size !== ids.length) throw Error("No results or duplicate matches");
  const recorded = Array.from({ length: 19 }, blank), audit = Array.from({ length: 19 }, blank);
  const exclusions = {};
  for (const b of batches) {
    add(exclusions, b.exclusions);
    b.recorded.forEach((r, i) => add(recorded[i], r));
  }
  for (const row of rows) row.audit.forEach((r, i) => add(audit[i], r));
  const groups = { all: rows, blackstag: rows.filter(r => r.us),
    defenseS1: rows.filter(r => r.us && r.role === "defender" && r.season === "Agent Season 1"),
    ...Object.groupBy(rows, r => r.season) };
  const reports = Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, report(v)]));
  console.log(JSON.stringify({ files: files.length, verified: ids.length, exclusions, recorded, audit,
    matches: new Set(rows.map(r => r.id)).size, rivals: new Set(rows.map(r => r.rival)).size,
    reports, rows: rows.map(({ audit, ...rest }) => rest) }));
}
