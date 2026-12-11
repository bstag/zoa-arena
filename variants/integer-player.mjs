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

function evalPortfolio(outcomes, gross, amounts, stack, minSurvive = 1) {
  let score = 0;
  for (const { probability, assets } of outcomes) {
    let w = 0;
    for (const j of assets) w += amounts[j] * gross[j];
    if (w < minSurvive) return -Infinity;
    score += probability * Math.log(w / stack);
  }
  return score;
}

function optimizeInteger(outcomes, gross, weights, stack, minSurvive = 1) {
  const n = gross.length;
  // On speculative rounds (holding meaningful cash rather than a full cover),
  // do not round sub-MIN_BET Kelly stakes up to MIN_BET: an over-Kelly $5 flier
  // misses ~80% of the time and drops close duplicate-deal matches.
  const isSpeculative = weights[0] > 0.05;
  const pruneCutoff = isSpeculative ? MIN_BET : MIN_BET / 2;
  const active = new Uint8Array(n);
  active[0] = 1; // cash is always allowed
  let pruned = false;
  for (let j = 1; j < n; j++) {
    if (weights[j] * stack >= pruneCutoff) active[j] = 1;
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

  // Allocate remaining chips: +1 to cash/active zone, or +MIN_BET to activate a zone
  // on cover rounds. Never activate sub-MIN_BET zones on speculative rounds.
  while (used < stack) {
    const rem = stack - used;
    let bestJ = 0, bestAdd = 1, bestGain = -Infinity;
    for (let j = 0; j < n; j++) {
      if (isSpeculative && j > 0 && amounts[j] < MIN_BET) continue;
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
            if (wealth[i] - gross[j] < minSurvive) { ok = false; break; }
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
          if (wealth[i] + dw < minSurvive) { ok = false; break; }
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
  // Before the final card, dropping below MIN_BET locks the stack out of all
  // remaining rounds; require every outcome to survive with at least MIN_BET.
  // A miss on the next mandatory dealer turn costs at least another five.
  // Keep enough for both turns when the stack can still afford that reserve.
  const dealsNext = (g.dealerSeat + 1) % g.players.length === g.you;
  // Any two remaining cards can be covered by a single dealer call.
  let minSurvive = g.deckLeft > 1 ? MIN_BET : 1;
  if (dealsNext && g.deckLeft > 3 && stack >= 2 * MIN_BET) minSurvive = 2 * MIN_BET;
  const { zones, gross, index, outcomes } = buildMarket(g);
  const weights = solveWeights(outcomes, gross);
  const isSpeculative = weights[0] > 0.05;
  let amounts = optimizeInteger(outcomes, gross, weights, stack, minSurvive);
  let candScore = evalPortfolio(outcomes, gross, amounts, stack, minSurvive);

  // If a tiny stack cannot keep every outcome >= MIN_BET with the raw allocation,
  // scale bets proportionally so remaining cash guarantees survival, or sit.
  if (!Number.isFinite(candScore) && minSurvive > 1) {
    const maxSpend = stack - minSurvive;
    const spent = stack - amounts[0];
    if (maxSpend >= MIN_BET && spent > maxSpend) {
      const scaled = new Array(zones.length).fill(0);
      let sUsed = 0;
      for (let j = 1; j < zones.length; j++) {
        const a = Math.floor(amounts[j] * maxSpend / spent);
        if (a >= MIN_BET) { scaled[j] = a; sUsed += a; }
      }
      scaled[0] = stack - sUsed;
      amounts = scaled;
      candScore = evalPortfolio(outcomes, gross, amounts, stack, minSurvive);
    }
  }

  // Guard: never do worse on expected log growth than a valid 5-chip converged
  // grid or cash (without re-introducing sub-MIN_BET speculative round-ups).
  const base = fiveChipBets(g);
  const baseAmounts = new Array(zones.length).fill(0);
  let baseUsed = 0, baseHasSubMin = false;
  for (const b of base) {
    const j = index.get(b.zone);
    if (j != null) {
      baseAmounts[j] += b.amount;
      baseUsed += b.amount;
      if (isSpeculative && weights[j] * stack < MIN_BET) baseHasSubMin = true;
    }
  }
  baseAmounts[0] = stack - baseUsed;
  const baseScore = baseHasSubMin ? -Infinity : evalPortfolio(outcomes, gross, baseAmounts, stack, minSurvive);

  if (Math.max(candScore, baseScore) <= 1e-12) return [];
  if (baseScore >= candScore - 1e-12) return base;
  return zones.flatMap((zone, j) => zone && amounts[j] >= MIN_BET ? [{ zone, amount: amounts[j] }] : []);
}
