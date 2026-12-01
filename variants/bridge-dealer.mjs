// An exact zone is still a legal dealer call after its card is revealed.
// A depleted intersection can cover both a populous color and a populous
// shape. Compare the best such call with Joint Kelly's usual dealer action.
export * from "./joint-kelly.mjs";
import { dealerPick as ordinaryPick } from "./joint-kelly.mjs";
import { remaining, MIN_BET } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";

export function dealerPick(g) {
  const ordinary = ordinaryPick(g);
  const stack = g.players[g.you].tokens;
  if (stack < MIN_BET || g.history.length === 0) return ordinary;
  const counts = remaining(g.history);
  const colors = {}, shapes = {}, draws = [];
  let bridge, partial = 0;
  for (const [zone, count] of Object.entries(counts)) {
    if (!count) continue;
    const [, color, shape] = zone.split(":");
    if (zone !== "wild") {
      colors[color] = (colors[color] ?? 0) + count;
      shapes[shape] = (shapes[shape] ?? 0) + count;
    }
    draws.push({ card: zone === "wild" ? { wild: true } : { color, shape }, count });
  }
  for (const [zone, count] of Object.entries(counts)) {
    if (count || zone === "wild") continue;
    const [, color, shape] = zone.split(":");
    // There is no double count because the intersection itself is exhausted.
    const covered = (colors[color] ?? 0) + (shapes[shape] ?? 0);
    if (covered > partial) { partial = covered; bridge = zone; }
  }
  if (!bridge) return ordinary;

  const misses = g.deckLeft - partial - counts.wild;
  function growth(amount) {
    const fraction = amount / stack;
    return partial * Math.log1p(2 * fraction) + counts.wild * Math.log1p(5 * fraction)
      + (misses ? misses * Math.log1p(-fraction) : 0);
  }
  // Keep the incumbent's five-chip grid so the comparison isolates the call.
  let low = 1, high = Math.floor(stack / MIN_BET);
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (growth(mid * MIN_BET) < growth((mid + 1) * MIN_BET)) low = mid + 1;
    else high = mid;
  }
  const amount = low * MIN_BET;
  const baseline = draws.reduce((sum, { card, count }) =>
    sum + count * Math.log1p(settleDealer(ordinary, card) / stack), 0);
  if (growth(amount) > baseline + 1e-10) return { zone: bridge, amount };
  return ordinary;
}
