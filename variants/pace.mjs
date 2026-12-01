/* pace: conviction + growth-pace keeper.
   Pressers don't bet better lines — they compound FASTER. This variant keeps
   conviction's line choice but tracks a target trajectory: the stack should
   roughly double by round 8 and multiply ~10x by round 12 if edges are being
   taken. When mid-game and behind pace, stake up (up to 3x Kelly) until back
   on pace; when ahead of pace, stake down (half) to bank the lead. */
import * as base from "../agent/strategy.mjs";
import * as nl from "./no-leak.mjs";

export const COLORS = nl.COLORS, SHAPES = nl.SHAPES, MIN_BET = nl.MIN_BET;
export const probabilities = nl.probabilities, payout = nl.payout, payoutFor = nl.payoutFor;
export const dealerSplit = nl.dealerSplit, edges = nl.edges, stake = nl.stake;
export const endgameDutch = nl.endgameDutch, dealerPick = nl.dealerPick;

const PACE = (g) => 250 * Math.pow(1.35, g.round - 1);   // ~1.35x target per round

export function bets(g) {
  const dutch = endgameDutch(g);
  if (dutch) return dutch;
  const me = g.players[g.you];
  const lines = nl.bets(g) || [];
  if (!lines.length || g.deckLeft < 8) return lines;      // endgame: pure conviction
  const ratio = me.tokens / PACE(g);
  const scale = ratio < 0.5 ? 3 : ratio < 1 ? 1.5 : 0.5;  // behind pace: push; ahead: bank
  return [{ zone: lines[0].zone, amount: Math.max(base.MIN_BET, Math.min(me.tokens, Math.round((lines[0].amount * scale) / 5) * 5)) }];
}
