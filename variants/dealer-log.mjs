/* Conviction's player bets, with a dealer call and stake chosen for expected
   log chip growth over the remaining deck. All amounts are in five-chip units. */
export * from "./conviction.mjs";
import { COLORS, SHAPES, MIN_BET, remaining } from "../agent/strategy.mjs";

function bestStake(tokens, outcomes) {
  const possible = outcomes.filter(({ count }) => count > 0);
  const logGrowth = (amount) => possible.reduce(
    (sum, { count, profit }) => sum + count * Math.log1p(profit * amount / tokens), 0);
  let low = 1, high = Math.floor(tokens / MIN_BET);
  // Expected log growth is concave, including on the legal stake grid.
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (logGrowth(mid * MIN_BET) < logGrowth((mid + 1) * MIN_BET)) low = mid + 1;
    else high = mid;
  }
  const amount = low * MIN_BET;
  return { amount, score: logGrowth(amount) };
}

export function dealerPick(g) {
  const tokens = g.players[g.you].tokens;
  const left = remaining(g.history);
  const wilds = left.wild, n = g.deckLeft;
  let exactZone, partial = -1;
  for (const color of COLORS) {
    for (const shape of SHAPES) {
      const zone = `x:${color}:${shape}`;
      if (!left[zone]) continue;
      // Every remaining exact has one 10x outcome and the same 5x wilds.
      // The strongest exact is the one with the most 2x component hits.
      const hits = SHAPES.reduce((v, s) => v + left[`x:${color}:${s}`], 0)
        + COLORS.reduce((v, c) => v + left[`x:${c}:${shape}`], 0) - 2;
      if (hits > partial) { partial = hits; exactZone = zone; }
    }
  }
  if (tokens < MIN_BET) return { zone: exactZone ?? "wild", amount: 0 };
  if (!exactZone) return { zone: "wild", amount: Math.floor(tokens / MIN_BET) * MIN_BET };

  const misses = n - 1 - partial - wilds;
  const exact = bestStake(tokens, [
    { count: 1, profit: 10 }, { count: partial, profit: 2 },
    { count: wilds, profit: 5 }, { count: misses, profit: -1 },
  ]);
  if (wilds) {
    const wild = bestStake(tokens, [{ count: wilds, profit: 10 }, { count: n - wilds, profit: -1 }]);
    if (wild.score > exact.score) return { zone: "wild", amount: wild.amount };
  }
  // If the minimum bet risks the whole stack, both scores can be -Infinity.
  // The exact then survives all wilds plus at least one non-wild draw.
  return { zone: exactZone, amount: exact.amount };
}
