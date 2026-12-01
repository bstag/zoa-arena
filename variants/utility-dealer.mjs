/* Dealer Cover's player bets, with a dealer maximizing expected utility
   U(wealth) = -1 / wealth (constant relative risk aversion of two). */
export * from "./dealer-cover.mjs";
import { MIN_BET, remaining } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";

function bestStake(tokens, outcomes) {
  let low = 1, high = Math.floor(tokens / MIN_BET);
  // U is concave. Compare adjacent legal stakes by the exact difference
  // of their reciprocals, avoiding subtraction of nearly equal utilities.
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    let gain = 0;
    for (const [profit, count] of outcomes) {
      const balance = tokens + profit * mid * MIN_BET;
      gain += count * profit / (balance * (balance + profit * MIN_BET));
    }
    if (gain > 0) low = mid + 1;
    else high = mid;
  }
  const amount = low * MIN_BET;
  let utility = 0;
  for (const [profit, count] of outcomes) utility -= count / (tokens + amount * profit);
  return { amount, utility };
}

export function dealerPick(g) {
  const tokens = g.players[g.you].tokens;
  if (tokens < MIN_BET) return { zone: "wild", amount: 0 };
  const cards = Object.entries(remaining(g.history)).filter(([, count]) => count > 0).map(([zone, count]) => {
    const [, color, shape] = zone.split(":");
    return { zone, count, card: zone === "wild" ? { wild: true } : { color, shape } };
  });
  let best;
  for (const { zone } of cards) {
    const outcomes = new Map();
    for (const { card, count } of cards) {
      const profit = settleDealer({ zone, amount: 1 }, card);
      outcomes.set(profit, (outcomes.get(profit) ?? 0) + count);
    }
    const ordered = [...outcomes].sort(([a], [b]) => a - b);
    const { amount, utility } = bestStake(tokens, ordered);
    const misses = outcomes.get(-1) ?? 0;
    // A forced all-in can give every choice utility -Infinity. Break that
    // tie by maximizing the number of cards on which our stack survives.
    if (!best || utility > best.utility || (utility === best.utility && misses < best.misses)) {
      best = { zone, amount, utility, misses };
    }
  }
  return { zone: best.zone, amount: best.amount };
}
