// node analysis/field-seat-trial.mjs data/field > seat-results.json
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { normalizeReplayScores } from "../agent/replay-cache.mjs";
import { remaining } from "../agent/strategy.mjs";
import { humanSeat, recordedActions, replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { deckFromSeed, settleDealer } from "../sim/engine.mjs";
import { adaptiveGame } from "./adaptive-policies.mjs";
import { fixed } from "./parallel-futures.mjs";
import { openingProfile } from "./shadow-policies.mjs";
import * as integer from "../variants/integer-dealer.mjs";

const roles = ["challenger", "defender"];
const read = path => normalizeReplayScores(JSON.parse(readFileSync(path, "utf8")));
const key = c => c.wild ? "wild" : c.color + "/" + c.shape;
function valid(side, deck) {
  if (side?.table?.length !== 4 || humanSeat(side) !== 0 || side.rounds?.length !== 19) return false;
  let stack = 250;
  for (const [i, r] of side.rounds.entries()) {
    if (r.round !== i + 1 || !r.dealerBet || !r.deltas || key(r.card) !== key(deck[i])) return false;
    const delta = recordedActions(r, 0).reduce((s, a) => s + a.delta, 0);
    if (delta !== (r.deltas[0] ?? 0)) return false;
    stack += delta;
    if (stack !== r.tokens[0]) return false;
  }
  return stack === side.score;
}

function jobs(dir) {
  const games = [], history = new Map(), ids = new Set();
  const excluded = { incomplete: 0, invalid: 0 };
  for (const file of readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).sort()) {
    const path = join(dir, file);
    const game = read(path);
    const { match } = game;
    if (!match?.seed || match.status !== "resolved" || match.resolution !== "score" ||
        roles.some(role => game[role]?.rounds?.length !== 19)) {
      excluded.incomplete++;
      continue;
    }
    const at = Date.parse(match.resolvedAt);
    const deck = deckFromSeed(match.seed);
    if (!Number.isFinite(at) || ids.has(match.id) || !roles.every(role => valid(game[role], deck))) {
      excluded.invalid++;
      continue;
    }
    ids.add(match.id);
    const cutoff = Math.min(at, ...roles.map(role => Date.parse(game[role].playedAt)).filter(Number.isFinite)) - 86400000;
    const players = roles.map(role => game[role].userId);
    games.push({ path, cutoff, players, seed: match.seed });
    for (const role of roles) {
      const side = game[role];
      const { zone, amount } = side.rounds[0].dealerBet;
      if (!history.has(side.userId)) history.set(side.userId, []);
      history.get(side.userId).push({ at, zone, amount, seed: match.seed });
    }
  }
  console.error({ eligible: games.length, excluded });
  return games.map(({ path, cutoff, players, seed }) => ({ path,
    profiles: players.map(id => openingProfile(history.get(id), cutoff, seed)) }));
}

// Among calls with identical payout distributions, match the predicted
// rival's payouts when ahead and minimize their covariance when behind.
export function adjust(g, pick, shadow, nudge) {
  const stack = g.players[g.you].tokens;
  if (!shadow?.pick || shadow.stack < 5 || stack < 15) return pick;
  const left = remaining(g.history);
  const cards = Object.entries(left).flatMap(([zone, count]) => {
    const [, color, shape] = zone.split(":");
    return Array(count).fill(zone === "wild" ? { wild: true } : { color, shape });
  });
  const pay = zone => cards.map(card => settleDealer({ zone, amount: 1 }, card));
  const original = pay(pick.zone);
  const rival = pay(shadow.pick.zone);
  const ratio = (stack + 1) / (shadow.stack + 1);
  if (ratio < 1.5 && ratio > 1 / 1.5) {
    if (!nudge || Math.abs(ratio - 1) > 0.1 || pick.zone !== shadow.pick.zone) return pick;
    const direction = Math.sign(original.filter(x => x > 0).length * 2 - cards.length);
    const amount = pick.amount + direction;
    if (amount < 5 || amount > stack || original.some(x => stack + amount * x < 5)) return pick;
    const gain = original.reduce((s, x) => s + Math.log((stack + amount * x) / (stack + pick.amount * x)), 0);
    return gain >= -0.0001 * cards.length ? { ...pick, amount } : pick;
  }
  const signature = xs => xs.slice().sort().join(",");
  const shape = signature(original);
  const score = xs => Math.sign(ratio - 1) * xs.reduce((s, x, i) => s + x * rival[i], 0);
  let best = pick, high = score(original);
  for (const zone of Object.keys(left)) {
    const net = pay(zone);
    if (signature(net) !== shape || score(net) <= high) continue;
    high = score(net);
    best = { ...pick, zone };
  }
  return best;
}

function evaluate({ path, profiles }) {
  const game = read(path);
  const { match } = game;
  const rows = [];
  const controls = new Map();
  for (const [index, role] of roles.entries()) {
    const side = game[role], opponent = game[roles[1 - index]];
    const opening = profiles[1 - index];
    const play = policy => replayStrategy(side, policy, path);
    // Reuse scores only when every player-facing call and rotation agrees.
    const schedule = JSON.stringify(side.rounds.map(r => [r.dealerSeat,
      r.dealerSeat ? r.dealerBet.zone : null, r.dealerSeat ? r.winners : null]));
    try {
      if (!controls.has(schedule)) {
        const repeat = adaptiveGame(true).policies["repeat-race"];
        controls.set(schedule, { integer: play(integer).tokens, fixed: play(fixed).tokens, repeat: play(repeat).tokens });
      }
      const scores = { ...controls.get(schedule) };
      scores.align = scores.nudge = scores.fixed;
      if (opening) {
        const shadows = new Map();
        play({ bets: integer.bets, dealerPick(g) {
          const pick = g.round === 1 ? opening : integer.dealerPick(g);
          shadows.set(g.round, { pick, stack: g.players[g.you].tokens });
          return pick;
        } });
        for (const name of ["align", "nudge"]) {
          scores[name] = play({ bets: fixed.bets, dealerPick(g) {
            const pick = fixed.dealerPick(g);
            if (![5, 9, 13].includes(g.round)) return pick;
            return adjust(g, pick, shadows.get(g.round), name === "nudge");
          } }).tokens;
        }
      }
      rows.push({ id: match.id, season: match.season.name, role, profiled: !!opening,
        blackstag: side.userId === 395 || opponent.userId === 395,
        original: side.score, target: opponent.score, rival: opponent.userId, scores });
    } catch (e) {
      if (!(e instanceof RotationMismatch)) throw e;
    }
  }
  return rows;
}

if (isMainThread && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tasks = jobs(process.argv[2] ?? "data/field");
  if (!tasks.length) throw Error("No eligible matches");
  const workers = 6;
  const batches = await Promise.all(Array.from({ length: workers }, (_, i) => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: tasks.filter((_, j) => j % workers === i) });
    worker.once("message", resolve);
    worker.once("error", reject);
    worker.once("exit", code => { if (code) reject(Error("Worker exit " + code)); });
  })));
  const rows = batches.flat();
  console.error({ rows: rows.length, rotationExclusions: 2 * tasks.length - rows.length });
  console.log(JSON.stringify(rows));
} else if (!isMainThread && Array.isArray(workerData)) {
  const rows = [];
  for (const [i, task] of workerData.entries()) {
    rows.push(...evaluate(task));
    if ((i + 1) % 400 === 0) console.error("Worker completed", i + 1, "of", workerData.length);
  }
  parentPort.postMessage(rows);
}
