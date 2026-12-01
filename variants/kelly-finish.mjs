// Use joint Kelly until exactly one wild and one exact remain. In that
// player state the two-card policy balances the two possible final stacks.
export * from "./joint-kelly.mjs";
import { bets as kellyBets } from "./joint-kelly.mjs";
import { bets as finalTwoBets } from "./two-card-floor.mjs";

export function bets(g) {
  if (g.deckLeft === 2 && g.history.filter((card) => card.wild).length === 2) return finalTwoBets(g);
  return kellyBets(g);
}
