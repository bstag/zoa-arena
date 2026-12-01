/* mid-strong: conviction, but mid-game strong edges get double stake.
   Loss autopsy: we enter r17 with 30-2,000 tokens vs pressers' thousands.
   When the mid-game edge is strong (EV > 1.5, i.e. >= 2 of a card left or
   wild-heavy), lean in harder to accumulate; otherwise standard conviction. */
import * as base from "../agent/strategy.mjs";
import * as nl from "./no-leak.mjs";

export const COLORS = nl.COLORS, SHAPES = nl.SHAPES, MIN_BET = nl.MIN_BET;
export const probabilities = nl.probabilities, payout = nl.payout, payoutFor = nl.payoutFor;
export const dealerSplit = nl.dealerSplit, edges = nl.edges, stake = nl.stake;
export const endgameDutch = nl.endgameDutch, dealerPick = nl.dealerPick;

const evOf = (zone, g) => {
  const left = base.remaining(g.history);
  const mult = zone === "wild" ? (g.dealerBet?.zone === "wild" ? 10 : 5) : zone.startsWith("x:") ? 10 : 2;
  return (mult * (zone === "wild" ? (left.wild || 0) : (left[zone] || 0))) / g.deckLeft;
};

export function bets(g) {
  const dutch = endgameDutch(g);
  if (dutch) return dutch;
  const me = g.players[g.you];
  const lines = nl.bets(g) || [];
  if (!lines.length) return lines;
  const ev = evOf(lines[0].zone, g);
  if (g.deckLeft <= 12 && g.deckLeft >= 6 && ev > 1.5) {
    return [{ zone: lines[0].zone, amount: Math.max(base.MIN_BET, Math.min(me.tokens, Math.round((lines[0].amount * 2) / 5) * 5)) }];
  }
  return lines;
}
