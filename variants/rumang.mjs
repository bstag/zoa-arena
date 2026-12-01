/* rumang: full opponent mirror — RumangCounter's measured style.
   Fingerprint (opponents.json): ~36% of stack staked per round, spread over
   top-3 lines, wild-hunts aggressively, never sits. This variant measures
   whether presser-style RAW wins the accumulation race on our real decks —
   the control experiment for the "mid-game accumulation" hypothesis. */
import * as base from "../agent/strategy.mjs";
import * as nl from "./no-leak.mjs";

export const COLORS = nl.COLORS, SHAPES = nl.SHAPES, MIN_BET = nl.MIN_BET;
export const probabilities = nl.probabilities, payout = nl.payout, payoutFor = nl.payoutFor;
export const dealerSplit = nl.dealerSplit, edges = nl.edges, stake = nl.stake;
export const endgameDutch = nl.endgameDutch, dealerPick = nl.dealerPick;

export function bets(g) {
  const dutch = endgameDutch(g);
  if (dutch) return dutch;                                  // keep the guaranteed endgame
  const me = g.players[g.you];
  const budget = Math.max(base.MIN_BET, Math.round((me.tokens * 0.36) / 5) * 5);
  const cand = (nl.bets(g) || []).slice(0, 3);
  if (!cand.length) return cand;
  const per = Math.max(base.MIN_BET, Math.round((budget / cand.length) / 5) * 5);
  return cand.map((l) => ({ zone: l.zone, amount: Math.min(me.tokens, per) }));
}
