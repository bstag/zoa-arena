import { MIN_BET } from "../agent/strategy.mjs";
import { evaluate } from "./profit-floor.mjs";

export const targets = { overlap80: .8, overlap90: .9, overlap95: .95, guarded80: .8, skew80: .8,
  tail80: .8, tail90: .9, smallTail80: .8, smallGuard80: .8 };

// Rank the intersections by their weaker leg, then by total remaining mass.
// Keep tied cards in deck order. No information about the actual next draw.
export function intersections(market) {
  const mass = market.zones.map(() => 0);
  for (const o of market.outcomes) for (const j of o.assets) mass[j] += o.probability;
  return market.outcomes.flatMap(({ assets }) => {
    const legs = assets.filter(j => /^(x|c|s):/.test(market.zones[j]));
    if (legs.length !== 3) return [];
    const [a, b] = legs.filter(j => !market.zones[j].startsWith("x:")).map(j => mass[j]);
    return [{ legs, strength: Math.min(a,b), sum: a+b }];
  }).sort((a,b) => b.strength - a.strength || b.sum - a.sum);
}

export function asymmetric(g, market, choices) {
  const { base, floor } = choices;
  const best = Object.fromEntries(Object.keys(targets).map(k => [k, base]));
  const stack = g.players[g.you].tokens;
  if (g.round < 4 || g.round > 12 || stack < MIN_BET * 3) return best;
  const { zones, index } = market;
  const amounts = lines => {
    const a = zones.map(() => 0);
    for (const b of lines) a[index.get(b.zone)] += b.amount;
    return a;
  };
  const original = amounts(base.lines), safe = amounts(floor.lines);
  const colors = ["blue","red","green","yellow"].map(c => g.history.filter(card => card.color === c).length);
  const skew = Math.max(...colors) >= 3 && colors.includes(0);
  for (const { legs, strength } of intersections(market).slice(0, 3)) {
    // Increase each stake as both marginal probabilities rise.
    const pressure = strength >= 1/3 - 1e-10 ? .04 : .02;
    const normal = Math.max(MIN_BET, Math.floor(stack * pressure));
    const mixes = floor === base ? [0] : [0, .25, .5, .75, 1];
    for (const stake of new Set([normal, MIN_BET])) for (const mix of mixes) {
      const scale = 1 - 3 * stake / stack;
      const lines = [];
      for (let j = 1; j < zones.length; j++) {
        const amount = Math.floor(scale * ((1-mix)*original[j] + mix*safe[j])) + (legs.includes(j) ? stake : 0);
        if (amount >= MIN_BET) lines.push({ zone: zones[j], amount });
      }
      const v = evaluate(market, stack, lines);
      if (!v || v.floor < -.15 * stack || v.profit < .8 - 1e-9) continue;
      // Require an actual net upside increase on the target card.
      const hit = market.outcomes.find(o => o.assets.includes(legs[0]));
      const gain = bets => bets.reduce((s,b) => {
        const j = index.get(b.zone);
        return s + b.amount * (hit.assets.includes(j) ? market.gross[j] - 1 : -1);
      }, 0);
      if (gain(lines) <= gain(base.lines)) continue;
      for (const [mode, threshold] of Object.entries(targets)) {
        if (v.profit < threshold - 1e-9 || (mode === "skew80" && !skew)) continue;
        if (stake !== (mode.startsWith("small") ? MIN_BET : normal)) continue;
        if (["tail80", "tail90", "smallTail80"].includes(mode) && v.floor >= 0) continue;
        if (["guarded80", "smallGuard80"].includes(mode) && v.log < base.log - .0025) continue;
        if (best[mode] === base || v.log > best[mode].log) best[mode] = v;
      }
    }
  }
  return best;
}
