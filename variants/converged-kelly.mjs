// Converged Joint Kelly player bets on top of Integer Dealer.
// Isolates fixing the 128-iteration multiplicative-update cap while keeping
// the 5-chip player stake grid and integer-dealer's dealerPick unchanged.
import { remaining, MIN_BET, payoutFor } from "../agent/strategy.mjs";
import { playerWinners } from "../sim/engine.mjs";
import { bets as coverBets } from "./dealer-cover.mjs";
export * from "./integer-dealer-five-chip.mjs";

export function solveWeights(outcomes, gross, maxIter = 2048, tol = 1e-6) {
  const n = gross.length;
  const weights = new Float64Array(n).fill(1 / n);
  const marginal = new Float64Array(n);
  for (let iter = 0; iter < maxIter; iter++) {
    marginal.fill(0);
    for (const { probability, assets } of outcomes) {
      let wealth = 0;
      for (const j of assets) wealth += gross[j] * weights[j];
      for (const j of assets) marginal[j] += probability * gross[j] / wealth;
    }
    let maxM = 0;
    for (let j = 0; j < n; j++) if (marginal[j] > maxM) maxM = marginal[j];
    if (maxM <= 1 + tol) break;
    for (let j = 0; j < n; j++) weights[j] *= marginal[j];
  }
  return weights;
}

export function buildMarket(g) {
  const zones = [null]; // index zero is cash
  const gross = [1];
  const index = new Map();
  const outcomes = [];
  for (const [zone, count] of Object.entries(remaining(g.history))) {
    if (count <= 0) continue;
    const [, color, shape] = zone.split(":");
    const card = zone === "wild" ? { wild: true } : { color, shape };
    const assets = [0];
    for (const winner of playerWinners(card, g.dealerBet)) {
      if (!index.has(winner)) {
        index.set(winner, zones.length);
        zones.push(winner);
        gross.push(1 + payoutFor(winner, g));
      }
      assets.push(index.get(winner));
    }
    outcomes.push({ probability: count / g.deckLeft, assets });
  }
  return { zones, gross, index, outcomes };
}

export function bets(g) {
  const stack = g.players[g.you].tokens;
  const budget = Math.floor(stack / MIN_BET);
  if (budget === 0) return [];
  const { zones, gross, index, outcomes } = buildMarket(g);
  const weights = solveWeights(outcomes, gross);
  const marginal = new Float64Array(zones.length);

  const units = Array.from(weights, (w) => Math.floor(w * budget));
  let used = units.reduce((sum, x) => sum + x, 0);
  const remainder = stack - budget * MIN_BET;
  const wealth = outcomes.map(({ assets }) =>
    remainder + MIN_BET * assets.reduce((sum, j) => sum + units[j] * gross[j], 0));
  while (used < budget) {
    marginal.fill(0);
    for (let i = 0; i < outcomes.length; i++) {
      for (const j of outcomes[i].assets) {
        marginal[j] += outcomes[i].probability * Math.log1p(MIN_BET * gross[j] / Math.max(1e-12, wealth[i]));
      }
    }
    const best = marginal.indexOf(Math.max(...marginal));
    units[best]++;
    for (let i = 0; i < outcomes.length; i++) {
      if (outcomes[i].assets.includes(best)) wealth[i] += MIN_BET * gross[best];
    }
    used++;
  }
  const score = (balances) => outcomes.reduce((s, o, i) => s + o.probability * Math.log(balances[i] / stack), 0);
  const candidateScore = score(wealth);
  const cover = coverBets(g);
  const coverCash = stack - cover.reduce((sum, bet) => sum + bet.amount, 0);
  const coverWealth = outcomes.map(({ assets }) => cover.reduce((balance, bet) => {
    const j = index.get(bet.zone);
    return balance + (assets.includes(j) ? gross[j] * bet.amount : 0);
  }, coverCash));
  const coverScore = score(coverWealth);
  if (Math.max(coverScore, candidateScore) <= 1e-12) return [];
  if (coverScore >= candidateScore - 1e-12) return cover;
  return zones.flatMap((zone, j) => zone && units[j] ? [{ zone, amount: MIN_BET * units[j] }] : []);
}
