// Dealer Cover's dealer and endgame. Price overlapping player bets on the
// rounds where a guaranteed endgame cover is unavailable.
export * from "./dealer-cover.mjs";
import { endgameDutch } from "./cover-floor.mjs";
import { bets as growthBets } from "./player-growth.mjs";

export function bets(g) {
  return endgameDutch(g) ?? growthBets(g);
}
