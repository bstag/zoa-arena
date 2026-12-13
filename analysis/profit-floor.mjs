import { buildMarket } from "../variants/converged-kelly.mjs";
import { MIN_BET } from "../agent/strategy.mjs";

// Price a unit of guaranteed gross payout. Solve the dual: assign each
// outcome a nonnegative price, maximizing their sum, subject to every
// wager's priced payout being <= 1. Cash is excluded. Slack prices give
// the fractional portfolio. Both sides are verified before using the result.
export function priceCover({ outcomes, gross }) {
  const n = outcomes.length, m = gross.length - 1, rhs = n + m;
  const rows = Array.from({ length: m }, (_, j) => {
    const row = new Float64Array(rhs + 1);
    for (const [i, o] of outcomes.entries()) if (o.assets.includes(j + 1)) row[i] = gross[j + 1];
    row[n + j] = row[rhs] = 1;
    return row;
  });
  const objective = new Float64Array(rhs + 1).fill(-1, 0, n);
  const basis = rows.map((_, j) => n + j);
  const eps = 1e-9;
  for (let step = 0; ; step++) {
    if (step > 1000) throw Error("Cover LP iteration limit");
    const col = objective.findIndex(x => x < -eps);
    if (col < 0) break;
    let leave = -1, ratio = Infinity;
    for (const [j, row] of rows.entries()) {
      if (row[col] <= eps) continue;
      const cost = row[rhs] / row[col];
      if (cost < ratio - eps || (Math.abs(cost - ratio) < eps && basis[j] < basis[leave])) {
        leave = j;
        ratio = cost;
      }
    }
    if (leave < 0) throw Error("Unbounded cover LP");
    const pivot = rows[leave], divisor = pivot[col];
    basis[leave] = col;
    for (let k = 0; k <= rhs; k++) pivot[k] /= divisor;
    for (const row of [...rows, objective]) {
      if (row === pivot || !row[col]) continue;
      const factor = row[col];
      for (let k = 0; k <= rhs; k++) row[k] -= factor * pivot[k];
    }
  }
  const weights = [0, ...rows.map((_, j) => Math.max(0, objective[n + j]))];
  const prices = new Float64Array(n);
  for (const [j, col] of basis.entries()) if (col < n) prices[col] = rows[j][rhs];
  const cost = weights.reduce((a, b) => a + b);
  if (Math.abs(cost - prices.reduce((a, b) => a + b)) > eps || prices.some(p => p < -eps) ||
      outcomes.some(o => o.assets.reduce((s, j) => s + weights[j] * gross[j], 0) < 1 - eps) ||
      gross.some((g, j) => j && outcomes.reduce((s, o, i) => s + (o.assets.includes(j) ? prices[i] * g : 0), 0) > 1 + eps)) {
    throw Error("Invalid cover certificate");
  }
  return { weights, cost };
}

export function coverageMarket(g) {
  const market = buildMarket(g);
  const { weights, cost } = priceCover(market);
  return { ...market, weights, cost };
}

export function evaluate(market, stack, lines) {
  const { index, outcomes, gross } = market;
  const amounts = new Float64Array(gross.length);
  amounts[0] = stack;
  for (const { zone, amount } of lines) {
    amounts[0] -= amount;
    if (index.has(zone)) amounts[index.get(zone)] += amount;
  }
  if (amounts[0] < 0) return null;
  let floor = Infinity, log = 0, profit = 0;
  for (const { probability, assets } of outcomes) {
    const value = assets.reduce((s, j) => s + gross[j] * amounts[j], 0);
    floor = Math.min(floor, value - stack);
    log += probability * Math.log(value / stack);
    if (value > stack) profit += probability;
  }
  return { lines, floor, log, profit };
}

// Rounding is a feasible integer search, not an integer optimality proof.
function roundedCover(market, stack) {
  const { weights, cost, zones } = market;
  if (cost >= 1 - 1e-9) return null;
  const target = Math.floor(stack / cost + 1e-8);
  let best = null;
  // Unspent chips remain cash, so a smaller payout can still earn a profit.
  for (let payout = target; payout > 0; payout--) {
    const lines = [];
    for (let j = 1; j < weights.length; j++) {
      if (weights[j] < 1e-9) continue;
      lines.push({ zone: zones[j], amount: Math.max(MIN_BET, Math.ceil(payout * weights[j] - 1e-8)) });
    }
    const candidate = evaluate(market, stack, lines);
    if (candidate && candidate.floor > 0 && (!best || candidate.floor > best.floor)) best = candidate;
    if (best && Math.floor((payout - 1) * (1 - cost) + 1e-8) <= best.floor) break;
    if (target - payout >= 128) break;
  }
  return best;
}

export function alternatives(g, market, lines) {
  const stack = g.players[g.you].tokens;
  const base = evaluate(market, stack, lines);
  const choices = { base, floor: base, balanced: base, coverage: base };
  if (stack < MIN_BET || market.cost >= 1 - 1e-9) return choices;
  const cover = roundedCover(market, stack);
  if (!cover || cover.floor <= base.floor) return choices;
  choices.floor = cover;
  const current = new Map(lines.map(b => [b.zone, b.amount]));
  const ideal = new Map(cover.lines.map(b => [b.zone, b.amount]));
  for (const fraction of [0.1, 0.25, 0.5, 0.75, 1]) {
    const bets = [];
    for (const zone of market.zones.slice(1)) {
      const amount = Math.floor((1 - fraction) * (current.get(zone) ?? 0) + fraction * (ideal.get(zone) ?? 0));
      if (amount >= MIN_BET) bets.push({ zone, amount });
    }
    const v = fraction === 1 ? cover : evaluate(market, stack, bets);
    if (!v || v.floor <= 0) continue;
    if (v.log >= base.log - 0.0025 && v.floor > choices.balanced.floor) choices.balanced = v;
    if (base.floor <= 0 && (choices.coverage.floor <= 0 || v.log > choices.coverage.log)) choices.coverage = v;
  }
  return choices;
}
