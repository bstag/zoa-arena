// Keep the integer dealer's call and stake policy with the converged integer
// player, adding a below-MIN_BET lockout cap and a tiny log-loss-bounded
// upward dealer nudge (0.0001 nats) for duplicate-deal 1v1 dominance.
export * from "./integer-dealer-five-chip.mjs";
export { bets } from "./integer-player.mjs";
import { dealerPick as exactDealerPick } from "./integer-dealer-five-chip.mjs";
import { remaining, MIN_BET } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";

const DEALER_NUDGE_EPS = 1e-4;

export function dealerPick(g) {
  const pick = exactDealerPick(g);
  const stack = g.players[g.you].tokens;
  if (stack <= MIN_BET) return pick;
  const frequencies = new Map();
  let winCount = 0, missCount = 0;
  for (const [zone, count] of Object.entries(remaining(g.history))) {
    if (!count) continue;
    const [, color, shape] = zone.split(":");
    const card = zone === "wild" ? { wild: true } : { color, shape };
    const net = settleDealer({ zone: pick.zone, amount: 1 }, card);
    frequencies.set(net, (frequencies.get(net) ?? 0) + count);
    if (net > 0) winCount += count;
    else missCount += count;
  }
  // Never risk locking out below MIN_BET on a miss before the final card when
  // a legal stake <= stack - MIN_BET exists.
  const maxLegal = (g.deckLeft > 1 && missCount > 0 && stack >= 2 * MIN_BET)
    ? stack - MIN_BET : stack;
  let best = Math.max(MIN_BET, Math.min(pick.amount, maxLegal));
  if (winCount <= missCount || best >= maxLegal) return { zone: pick.zone, amount: best };

  const n = winCount + missCount;
  const growth = (amount) => {
    let sum = 0;
    for (const [net, count] of frequencies) sum += (count / n) * Math.log1p(amount * net / stack);
    return sum;
  };
  const peak = growth(best);
  // Expected log growth is flat at its peak; stepping slightly upward when the
  // dealer hits more often than it misses wins duplicate-deal mirrors on every
  // hit while sacrificing at most DEALER_NUDGE_EPS (~0.01%) expected growth.
  let low = best, high = maxLegal;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (peak - growth(mid) <= DEALER_NUDGE_EPS) low = mid;
    else high = mid - 1;
  }
  return { zone: pick.zone, amount: low };
}
