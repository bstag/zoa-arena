// Converged Joint Kelly with 1-chip integer player stakes (>= 5 chips per bet)
// on top of Integer Dealer. Uses active-support re-solving and pairwise 1-chip
// local ascent around the continuous optimum.
import { MIN_BET } from "../agent/strategy.mjs";
import { bets as fiveChipBets, buildMarket, solveWeights } from "./converged-kelly.mjs";
export * from "./converged-kelly.mjs";

function solveOnSupport(outcomes, gross, active) {
  const n = gross.length;
  let activeCount = 0;
  for (let j = 0; j < n; j++) if (active[j]) activeCount++;
  const weights = new Float64Array(n);
  for (let j = 0; j < n; j++) if (active[j]) weights[j] = 1 / activeCount;
  const marginal = new Float64Array(n);
  for (let iter = 0; iter < 2048; iter++) {
    marginal.fill(0);
    for (const { probability, assets } of outcomes) {
      let wealth = 0;
      for (const j of assets) wealth += gross[j] * weights[j];
      for (const j of assets) if (active[j]) marginal[j] += probability * gross[j] / wealth;
    }
    let maxM = 0;
    for (let j = 0; j < n; j++) if (active[j] && marginal[j] > maxM) maxM = marginal[j];
    if (maxM <= 1 + 1e-6) break;
    for (let j = 0; j < n; j++) if (active[j]) weights[j] *= marginal[j];
  }
  return weights;
}

function evalPortfolio(outcomes, gross, amounts, stack) {
  let score = 0;
  for (const { probability, assets } of outcomes) {
    let w = 0;
    for (const j of assets) w += amounts[j] * gross[j];
    if (w <= 0) return -Infinity;
    score += probability * Math.log(w / stack);
  }
  return score;
}

function optimizeInteger(outcomes, gross, weights, stack) {
  const n = gross.length;
  // Prune zones whose continuous allocation is below half a minimum bet and
  // re-solve on the surviving support so remaining zones absorb the freed mass.
  const active = new Uint8Array(n);
  active[0] = 1; // cash is always allowed
  let pruned = false;
  for (let j = 1; j < n; j++) {
    if (weights[j] * stack >= MIN_BET / 2) active[j] = 1;
    else if (weights[j] > 1e-9) pruned = true;
  }
  const w = pruned ? solveOnSupport(outcomes, gross, active) : weights;

  // Floor feasible allocations (cash >= 0, each active non-cash zone >= MIN_BET or 0).
  const amounts = new Array(n).fill(0);
  amounts[0] = Math.floor(w[0] * stack);
  for (let j = 1; j < n; j++) {
    const raw = Math.floor(w[j] * stack);
    amounts[j] = raw >= MIN_BET ? raw : 0;
  }
  let used = 0;
  for (let j = 0; j < n; j++) used += amounts[j];

  const wealth = outcomes.map(({ assets }) => {
    let sum = 0;
    for (const j of assets) sum += amounts[j] * gross[j];
    return sum;
  });

  const applyDelta = (j, delta) => {
    amounts[j] += delta;
    const dg = delta * gross[j];
    for (let i = 0; i < outcomes.length; i++) {
      if (outcomes[i].assets.includes(j)) wealth[i] += dg;
    }
  };

  // Allocate remaining chips: +1 to cash/active zone, or +MIN_BET to activate a zone.
  while (used < stack) {
    const rem = stack - used;
    let bestJ = 0, bestAdd = 1, bestGain = -Infinity;
    for (let j = 0; j < n; j++) {
      const add = (j === 0 || amounts[j] >= MIN_BET) ? 1 : MIN_BET;
      if (add > rem) continue;
      let gain = 0;
      for (let i = 0; i < outcomes.length; i++) {
        if (outcomes[i].assets.includes(j)) {
          gain += outcomes[i].probability * Math.log1p(add * gross[j] / Math.max(1e-12, wealth[i]));
        }
      }
      const perChip = gain / add;
      if (perChip > bestGain) {
        bestGain = perChip;
        bestJ = j;
        bestAdd = add;
      }
    }
    applyDelta(bestJ, bestAdd);
    used += bestAdd;
  }

  // Steepest-ascent 1-chip pairwise swaps among cash and active zones.
  for (let step = 0; step < 64; step++) {
    let bestGain = 1e-12, bestFrom = -1, bestTo = -1;
    // Precompute 1-chip marginal loss (removing 1) and marginal gain (adding 1)
    // Exact check for pairs since wealth changes on shared outcomes.
    const loss = new Float64Array(n).fill(Infinity);
    const gain = new Float64Array(n).fill(-Infinity);
    for (let j = 0; j < n; j++) {
      const canSub = (j === 0 && amounts[j] > 0) || (j > 0 && amounts[j] > MIN_BET);
      const canAdd = (j === 0) || (amounts[j] >= MIN_BET);
      if (canSub) {
        let dl = 0, ok = true;
        for (let i = 0; i < outcomes.length; i++) {
          if (outcomes[i].assets.includes(j)) {
            if (wealth[i] <= gross[j]) { ok = false; break; }
            dl -= outcomes[i].probability * Math.log1p(-gross[j] / wealth[i]);
          }
        }
        if (ok) loss[j] = dl;
      }
      if (canAdd) {
        let dg = 0;
        for (let i = 0; i < outcomes.length; i++) {
          if (outcomes[i].assets.includes(j)) {
            dg += outcomes[i].probability * Math.log1p(gross[j] / Math.max(1e-12, wealth[i]));
          }
        }
        gain[j] = dg;
      }
    }
    // Find best donor/recipient candidate via exact delta on promising pairs
    for (let from = 0; from < n; from++) {
      if (!Number.isFinite(loss[from])) continue;
      for (let to = 0; to < n; to++) {
        if (to === from || !Number.isFinite(gain[to])) continue;
        if (gain[to] - loss[from] <= 0 && !outcomes.some((o) => o.assets.includes(from) && o.assets.includes(to))) continue;
        let delta = 0, ok = true;
        for (let i = 0; i < outcomes.length; i++) {
          const hasF = outcomes[i].assets.includes(from);
          const hasT = outcomes[i].assets.includes(to);
          if (!hasF && !hasT) continue;
          const dw = (hasT ? gross[to] : 0) - (hasF ? gross[from] : 0);
          if (wealth[i] + dw <= 0) { ok = false; break; }
          delta += outcomes[i].probability * Math.log1p(dw / wealth[i]);
        }
        if (ok && delta > bestGain) {
          bestGain = delta;
          bestFrom = from;
          bestTo = to;
        }
      }
    }
    if (bestFrom < 0) break;
    applyDelta(bestFrom, -1);
    applyDelta(bestTo, 1);
  }
  return amounts;
}

export function bets(g) {
  const stack = g.players[g.you].tokens;
  if (stack < MIN_BET) return [];
  const { zones, gross, index, outcomes } = buildMarket(g);
  const weights = solveWeights(outcomes, gross);
  const amounts = optimizeInteger(outcomes, gross, weights, stack);
  const candScore = evalPortfolio(outcomes, gross, amounts, stack);

  // Guard: never do worse on expected log growth than the 5-chip converged grid or cash.
  const base = fiveChipBets(g);
  const baseAmounts = new Array(zones.length).fill(0);
  let baseUsed = 0;
  for (const b of base) {
    const j = index.get(b.zone);
    if (j != null) { baseAmounts[j] += b.amount; baseUsed += b.amount; }
  }
  baseAmounts[0] = stack - baseUsed;
  const baseScore = evalPortfolio(outcomes, gross, baseAmounts, stack);

  if (Math.max(candScore, baseScore) <= 1e-12) return [];
  if (baseScore >= candScore - 1e-12) return base;
  return zones.flatMap((zone, j) => zone && amounts[j] >= MIN_BET ? [{ zone, amount: amounts[j] }] : []);
}
