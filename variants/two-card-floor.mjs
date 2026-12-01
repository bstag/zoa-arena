// Work backward from the last card. With one exact and one wild left,
// balance the two possible FINAL stacks on a five-chip grid.
export * from "./dealer-cover.mjs";
import { bets as coverBets, MIN_BET, payoutFor } from "./dealer-cover.mjs";
import { remaining } from "../agent/strategy.mjs";

export function bets(g) {
  if (g.deckLeft !== 2) return coverBets(g);
  const left = remaining(g.history);
  if (left.wild !== 1) return coverBets(g);
  const budget = Math.floor(g.players[g.you].tokens / MIN_BET);
  if (budget < 2) return coverBets(g);
  const exact = Object.keys(left).find((zone) => zone !== "wild" && left[zone] === 1);
  const wildReturn = 1 + payoutFor("wild", g);
  // If we deal last, we call the known wild. Otherwise use its 6x gross
  // return; a future dealer calling wild can only improve that branch.
  const lastWild = (g.dealerSeat + 1) % g.players.length === g.you ? 11 : 6;
  let best = null, bestFloor = -1;
  // Two cash lots are dominated by buying one of each line. With cash
  // fixed, the smaller of the two linear outcomes peaks at their crossing.
  for (const cash of [0, 1]) {
    const spend = budget - cash;
    const crossing = (11 * (cash + wildReturn * spend) - lastWild * cash) / (11 * (lastWild + wildReturn));
    for (const x of [Math.floor(crossing), Math.ceil(crossing)]) {
      if (x < 0 || x > spend) continue;
      const w = spend - x;
      const floor = Math.min((cash + 11 * x) * lastWild, (cash + wildReturn * w) * 11);
      if (floor <= bestFloor) continue;
      bestFloor = floor;
      best = [{ zone: exact, amount: x * MIN_BET }, { zone: "wild", amount: w * MIN_BET }]
        .filter((bet) => bet.amount > 0);
    }
  }
  return best;
}
