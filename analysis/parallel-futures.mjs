import { createHash } from "node:crypto";
import { MIN_BET, remaining } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import { buildMarket, solveWeights } from "../variants/converged-kelly.mjs";
import { houseBet } from "./house-schedule.mjs";
import { recovery } from "./recovery-policies.mjs";
import { createPanel } from "./reference-panel.mjs";

export const checkpoints = [5, 9, 13];
export const fixed = recovery["chaos-phoenix"];
const stakeScales = [0.5, 0.75, 0.9, 1.1, 1.25, 1.4];
const referenceRisk = [0.65, 0.9, 1.05];
const forecastStack = 10000;

export function randomFrom(seed) {
  let state = createHash("sha256").update(seed).digest().readUInt32LE() || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 2 ** 32;
  };
}

function cardsFrom(history) {
  return Object.entries(remaining(history)).flatMap(([zone, count]) => {
    if (count <= 0) return [];
    const [, color, shape] = zone.split(":");
    const card = zone === "wild" ? { wild: true } : { color, shape, wild: false };
    return [{ zone, card, count }];
  });
}

const dealerNet = (zone, card) => settleDealer({ zone, amount: 1 }, card);
const wealthKey = card => card.wild ? "wild" : `x:${card.color}:${card.shape}`;
const balance = g => g.players[g.you].tokens;
const samePick = (a, b) => a.zone === b.zone && a.amount === b.amount;

// Cache scale-independent Kelly allocations by remaining cards and the house's
// call. The actual next wager and all played turns use integer settlement.
const forecastMarkets = new Map();
function forecast(g, left) {
  const key = Object.values(left).join("") + "/" + (g.dealerBet?.zone ?? "dealer");
  if (forecastMarkets.has(key)) return forecastMarkets.get(key);
  const value = {};
  if (g.dealerBet) {
    const { gross, outcomes } = buildMarket(g);
    const weights = solveWeights(outcomes, gross, 96, 1e-5);
    const live = Object.keys(left).filter(zone => left[zone] > 0);
    for (const [i, zone] of live.entries()) {
      value[zone] = outcomes[i].assets.reduce((sum, j) => sum + gross[j] * weights[j], 0);
    }
  } else {
    const pick = integer.dealerPick(g);
    for (const { zone, card } of cardsFrom(g.history)) {
      value[zone] = 1 + dealerNet(pick.zone, card) * pick.amount / forecastStack;
    }
  }
  if (forecastMarkets.size >= 50000) forecastMarkets.clear();
  forecastMarkets.set(key, value);
  return value;
}

function project(g, market, panel, suffixes, horizon) {
  const turns = Math.min(g.deckLeft, horizon);
  const publicPrefix = g.history.map(wealthKey).join(",");
  const players = g.players.map((_, seat) => ({ seat, tokens: forecastStack }));
  return market.map((first, i) => {
    const pool = market.flatMap(({ card, count }, j) => Array(count - Number(i === j)).fill(card));
    const targets = panel.map(ref => ref.tokens + (ref.pick ? settleDealer(ref.pick, first.card) : 0));
    if (turns === 1) return targets;
    const projected = [];
    for (let sample = 0; sample < suffixes; sample++) {
      const random = randomFrom(`blackstag-futures-v1/${publicPrefix}/${first.zone}/${sample}`);
      const rest = pool.slice();
      const history = [...g.history, first.card];
      const referenceFactors = referenceRisk.map(() => 1);
      let ourFactor = 1;
      for (let step = 1; step < turns; step++) {
        const round = g.round + step;
        const dealerSeat = (g.dealerSeat + step) % players.length;
        const left = remaining(history);
        const ourHouse = dealerSeat === g.you ? null : houseBet(left, dealerSeat, random(), random());
        const refHouse = dealerSeat === g.you ? null : houseBet(left, dealerSeat, random(), random());
        const state = { history, round, deckLeft: 20 - round, dealerSeat, you: g.you, players };
        const ours = forecast({ ...state, dealerBet: ourHouse }, left);
        const theirs = forecast({ ...state, dealerBet: refHouse }, left);
        const next = Math.floor(random() * rest.length);
        const card = rest[next];
        const last = rest.pop();
        if (next < rest.length) rest[next] = last;
        const zone = wealthKey(card);
        ourFactor *= ours[zone];
        for (const [k, risk] of referenceRisk.entries()) {
          referenceFactors[k] *= Math.max(0, 1 + risk * (theirs[zone] - 1));
        }
        history.push(card);
      }
      // Dividing the modeled rival's score by our growth factor lets every
      // candidate share the same comparison for its exact first-draw balance.
      for (const [j, target] of targets.entries()) {
        const value = target < MIN_BET ? target : target * referenceFactors[j % referenceRisk.length];
        projected.push(value / ourFactor);
      }
    }
    return projected;
  });
}

function expectedLog(after, market, stack, deckLeft) {
  return after.reduce((sum, chips, i) => sum + market[i].count * Math.log(chips / stack), 0) / deckLeft;
}

function actions(g, market, control) {
  const stack = balance(g);
  const pick = control.integer;
  const stakes = new Set([pick.amount, pick.amount - 1, pick.amount + 1, control.fixed.amount,
    Math.floor(0.65 * stack), ...stakeScales.map(scale => Math.round(pick.amount * scale))]);
  const measure = bet => {
    const after = market.map(({ card }) => stack + bet.amount * dealerNet(bet.zone, card));
    return { bet, after, log: expectedLog(after, market, stack, g.deckLeft), ranks: new Map() };
  };
  const original = measure(control.fixed);
  const integerLog = samePick(control.fixed, pick) ? original.log : measure(pick).log;
  const candidates = [];
  // Calls on discarded exact cards are legal and can still cover a row or column.
  for (const zone of Object.keys(remaining(g.history))) for (const amount of stakes) {
    if (amount < MIN_BET || amount > stack) continue;
    const bet = { zone, amount };
    if (samePick(bet, original.bet)) continue;
    const value = measure(bet);
    if (value.after.every(chips => chips >= MIN_BET) && value.log >= integerLog - 0.02) {
      candidates.push(value);
    }
  }
  return { original, integerLog, candidates };
}

function rankMetrics(action, targets, market, deckLeft) {
  let hard = 0, soft = 0;
  for (const [i, comparisons] of targets.entries()) {
    const chips = action.after[i];
    let rank = 0, smooth = 0;
    for (const target of comparisons) {
      rank += chips === target ? 0.5 : Number(chips > target);
      smooth += chips / (chips + target);
    }
    hard += market[i].count * rank / comparisons.length;
    soft += market[i].count * smooth / comparisons.length;
  }
  return { hard: hard / deckLeft, soft: soft / deckLeft };
}

// A factory belongs to one deal. Different policies share the same public
// history, dealer schedule, and forecasts, while keeping their own balances.
export function futuresGame(suffixes = 4) {
  if (!Number.isSafeInteger(suffixes) || suffixes < 1) throw Error("Expected a positive suffix count");
  const step = createPanel();
  const rounds = new Map();
  function observe(g) {
    if (!rounds.has(g.round)) {
      rounds.set(g.round, { panel: step(g), projections: new Map(), moves: new Map(), bets: new Map() });
    }
    return rounds.get(g.round);
  }

  return function policy(genome) {
    return {
      bets(g) {
        if (g.players.length !== 4 || g.round > 13) return integer.bets(g);
        const { bets } = observe(g);
        const stack = balance(g);
        if (!bets.has(stack)) bets.set(stack, integer.bets(g));
        return bets.get(stack);
      },
      dealerPick(g) {
        if (g.players.length !== 4 || g.round > 13) return fixed.dealerPick(g);
        const state = observe(g);
        const stack = balance(g);
        if (!genome.turns.includes(g.round) || stack < 15 || (genome.preserveRecovery && stack <= 200 && g.round === 9)) {
          return fixed.dealerPick(g);
        }
        state.market ??= cardsFrom(g.history);
        if (!state.moves.has(stack)) {
          state.moves.set(stack, actions(g, state.market, { integer: integer.dealerPick(g), fixed: fixed.dealerPick(g) }));
        }
        const { original, integerLog, candidates } = state.moves.get(stack);
        if (!state.projections.has(genome.horizon)) {
          state.projections.set(genome.horizon, project(g, state.market, state.panel, suffixes, genome.horizon));
        }
        const targets = state.projections.get(genome.horizon);
        function utility(action) {
          if (!action.ranks.has(genome.horizon)) {
            action.ranks.set(genome.horizon, rankMetrics(action, targets, state.market, g.deckLeft));
          }
          const { hard, soft } = action.ranks.get(genome.horizon);
          return (1 - genome.smooth) * hard + genome.smooth * soft + genome.growthWeight * action.log;
        }
        const minimum = utility(original) + genome.gain;
        let best = original, bestScore = -Infinity;
        for (const action of candidates) {
          if (action.log < integerLog - genome.logLoss) continue;
          const score = utility(action);
          if (score < minimum || score < bestScore) continue;
          if (score === bestScore && action.log <= best.log) continue;
          best = action;
          bestScore = score;
        }
        return best.bet;
      },
    };
  };
}
