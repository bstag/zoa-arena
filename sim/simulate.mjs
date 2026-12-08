/* Offline simulator for The Intuition Game — reproduce thousands of games
   locally so strategies can be A/B tested without burning the 96 games/day cap.

   The shuffle is verified against recorded decks. Dealer turns and house
   calls are modeled; calibrate their impact before interpreting chip scores.

   node sim/simulate.mjs --seeds 500 --strategy ./agent/strategy.mjs [--table 4]
   node sim/simulate.mjs --seeds 500 --strategy ./agent/strategy.mjs --verbose

   Output: final-token distribution, fraction finishing above the starting
   stack, and mean chip delta by round. */
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { deckFromSeed, playerWinners, settleDealer, settleWinningBet } from "./engine.mjs";
export { deckFromSeed, commitFor } from "./engine.mjs";
import { remaining, COLORS, SHAPES, MIN_BET } from "../agent/strategy.mjs";

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? (args[i + 1]?.startsWith("--") ? true : args[i + 1]) ?? true : (typeof dflt === "boolean" ? dflt : dflt);
};
const SEEDS = Number(opt("seeds", 200));
const STRATEGY = opt("strategy", "../agent/strategy.mjs");
const TABLE = Number(opt("table", 4));
const VERBOSE = opt("verbose", false);
const START_TOKENS = 250;

const SIM_URL = import.meta.url;   // resolve relative paths against this file, not the cwd
async function loadStrategy(spec) {
  const tries = [new URL(spec, SIM_URL).href, pathToFileURL(resolve(spec)).href];
  for (const u of tries) { try { return await import(u); } catch (e) { if (e.code !== "ERR_MODULE_NOT_FOUND") throw e; } }
  throw new Error(`cannot load strategy ${spec}`);
}

/** Play a 19-card game. Without a supplied schedule, dealer turns rotate from seat zero. */
export function playGame(seed, strat, tableSize = TABLE, ourSeat = 0, schedule) {
  const deck = deckFromSeed(seed);
  let tokens = START_TOKENS;
  const trace = [];
  for (let round = 1; round <= 19; round++) {
    const card = deck[round - 1];
    const history = deck.slice(0, round - 1);
    const scheduledRound = schedule?.[round - 1];
    const g = {
      history, round, deckLeft: 19 - (round - 1),
      dealerSeat: scheduledRound?.dealerSeat ?? (round - 1) % tableSize, you: ourSeat,
      players: Array.from({ length: tableSize }, (_, i) => ({ seat: i, tokens: i === ourSeat ? tokens : START_TOKENS })),
      dealerBet: null,
    };
    const isDealer = g.dealerSeat === ourSeat;
    let delta = 0;
    if (isDealer) {
      const pick = strat.dealerPick(g);
      g.dealerBet = { seat: ourSeat, zone: pick.zone, amount: pick.amount };
      delta = settleDealer(pick, card);
    } else {
      // the dealer's pick happens before betting; a stand-in house dealer prices the same four-way EV
      const house = scheduledRound?.dealerBet ?? naiveDealerPick(g);
      g.dealerBet = { seat: g.dealerSeat, zone: house.zone, amount: house.amount };
      const winners = playerWinners(card, g.dealerBet);
      const requested = strat.bets(g);
      // AFFORDABILITY GUARD: the live server rejects bets that exceed the
      // stack (bad-amount). Settling unaffordable lines silently scores a
      // strategy on phantom money — mid-press x3 "won" 199-17 this way and
      // lost 86-130 once the budget was enforced. Over-budget turns are
      // clamped to the stack (proportionally, MIN_BET-rounded) and counted;
      // g.illegalTurns surfaces them so callers can refuse to rank a
      // strategy that played fantasy chips.
      const total = requested.reduce((s, b) => s + b.amount, 0);
      if (total > tokens) {
        g.illegalTurns = (g.illegalTurns ?? 0) + 1;
        const k = tokens / total;
        for (const b of requested) b.amount = Math.floor((b.amount * k) / MIN_BET) * MIN_BET;
      }
      for (const b of requested) delta += settleWinningBet(b, winners, g.dealerBet);
    }
    tokens += delta;
    trace.push({ round, isDealer, card, delta, tokens, dealerBet: g.dealerBet, deckLeft: g.deckLeft, history });
  }
  return { tokens, trace };
}

/** a stand-in house dealer: prices the same four-way EV as our dealerPick but bets minimum */
function naiveDealerPick(g) {
  const left = remaining(g.history);
  const n = Math.max(1, g.deckLeft);
  let best = { zone: "wild", ev: -Infinity };
  for (const [zone, v] of Object.entries(left)) {
    if (zone === "wild" || v <= 0) continue;
    const [, c, s] = zone.split(":");
    const sameColor = SHAPES.reduce((t, ss) => t + (ss === s ? 0 : left[`x:${c}:${ss}`]), 0);
    const sameShape = COLORS.reduce((t, cc) => t + (cc === c ? 0 : left[`x:${cc}:${s}`]), 0);
    const pExact = v / n, pColor = sameColor / n, pShape = sameShape / n, pWild = left.wild / n;
    const ev = pExact * 10 + pColor * 2 + pShape * 2 + pWild * 5 - (1 - pExact - pColor - pShape - pWild);
    if (ev > best.ev) best = { zone, ev };
  }
  return { zone: best.zone, amount: MIN_BET };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const strat = await loadStrategy(STRATEGY);
  const finals = [];
  let roundEv = {};
  for (let i = 0; i < SEEDS; i++) {
    const { tokens, trace } = playGame(`sim-seed-${i}`, strat);
    finals.push(tokens);
    for (const t of trace) {
      roundEv[t.round] = roundEv[t.round] || { n: 0, sum: 0 };
      roundEv[t.round].n++; roundEv[t.round].sum += t.delta;
    }
    if (VERBOSE && i < 3) {
      console.log(`seed ${i}: ${tokens} tokens`);
      for (const t of trace) console.log(`  r${String(t.round).padStart(2)} ${t.isDealer ? "D" : " "} ${t.card.wild ? "WILD" : `${t.card.color} ${t.card.shape}`.padEnd(11)} ${String(t.delta).padStart(6)} → ${t.tokens}`);
    }
  }
  finals.sort((a, b) => a - b);
  const q = (f) => finals[Math.floor(f * (finals.length - 1))];
  const mean = finals.reduce((a, b) => a + b, 0) / finals.length;
  const winRate = (finals.filter((t) => t > START_TOKENS).length / finals.length * 100).toFixed(1);
  console.log(`\n${SEEDS} games, table ${TABLE}, strategy ${STRATEGY}`);
  console.log(`final tokens: min ${q(0)} | p10 ${q(0.1)} | median ${q(0.5)} | mean ${mean.toFixed(0)} | p90 ${q(0.9)} | max ${q(1)} | profitable: ${winRate}%`);
  console.log("mean delta per round:");
  for (const [r, s] of Object.entries(roundEv)) console.log(`  round ${String(r).padStart(2)}: ${(s.sum / s.n).toFixed(1).padStart(7)}  (${s.n})`);
}
