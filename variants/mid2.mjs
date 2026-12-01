/* mid2: conviction endgame + two lines mid-game.
   Loss autopsy (Season 1): 9/10 losses are mid-game chip-accumulation races
   (we flatline r9-16, pressers multiply, endgame compounding amplifies the
   gap). Fix attempt: keep conviction's single best line for the endgame
   (deckLeft <= 7, where compounding decides) but fund the top-2 lines during
   deckLeft >= 8 to double hit frequency while stakes are small. */
import * as nl from "./no-leak.mjs";

export const COLORS = nl.COLORS, SHAPES = nl.SHAPES, MIN_BET = nl.MIN_BET;
export const probabilities = nl.probabilities, payout = nl.payout, payoutFor = nl.payoutFor;
export const dealerSplit = nl.dealerSplit, edges = nl.edges, stake = nl.stake;
export const endgameDutch = nl.endgameDutch, dealerPick = nl.dealerPick;

export function bets(g) {
  const dutch = endgameDutch(g);
  if (dutch) return dutch;
  const lines = nl.bets(g) || [];
  return g.deckLeft >= 8 ? lines.slice(0, 2) : lines.slice(0, 1);
}
