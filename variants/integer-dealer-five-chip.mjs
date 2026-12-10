// Isolate the effect of integer dealer stakes on the bridge policy's call.
export * from "./bridge-dealer.mjs";
import { dealerPick as bridgePick } from "./bridge-dealer.mjs";
import { remaining, MIN_BET } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";

export function dealerPick(g) {
  const pick = bridgePick(g);
  const stack = g.players[g.you].tokens;
  if (stack <= MIN_BET) return pick;
  const frequencies = new Map();
  for (const [zone, count] of Object.entries(remaining(g.history))) {
    if (!count) continue;
    const [, color, shape] = zone.split(":");
    const card = zone === "wild" ? { wild: true } : { color, shape };
    const net = settleDealer({ zone: pick.zone, amount: 1 }, card);
    frequencies.set(net, (frequencies.get(net) ?? 0) + count);
  }
  const growth = (amount) => {
    let sum = 0;
    for (const [net, count] of frequencies) sum += count * Math.log1p(amount * net / stack);
    return sum;
  };
  // Concavity puts an integer optimum within four chips of the five-chip
  // grid optimum for the selected zone, including the all-in endpoint.
  let best = pick.amount, score = growth(best);
  const last = Math.min(stack, pick.amount + MIN_BET - 1);
  for (let amount = Math.max(MIN_BET, pick.amount - MIN_BET + 1); amount <= last; amount++) {
    const candidate = growth(amount);
    if (candidate > score) { best = amount; score = candidate; }
  }
  return { zone: pick.zone, amount: best };
}
