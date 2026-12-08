/* Mid-Press: integer-dealer with amplified mid-game player stakes.

   Basis: the MyAgent decode (match 10172, 6.1B) shows the billions gap is
   stack size entering the certainty sweep, and their r10-14 rounds run
   near-100% stakes. Field review says rounds 9-16 are where eventual
   losses are decided (behind in 29/32 by round 12). Live integer-dealer
   plays joint-Kelly fractions mid-game; this variant multiplies the
   player-round stake fraction by MID_MULT during rounds 9-16 only.
   Dealer picks and the cover-floor endgame are untouched. */
import * as dealerCover from "./dealer-cover.mjs";
import * as conviction from "./conviction.mjs";
export * from "./dealer-cover.mjs";

const MID_FIRST = Number(process.env.MID_FIRST ?? 9);
const MID_LAST = Number(process.env.MID_LAST ?? 16);
const MID_MULT = Number(process.env.MID_MULT ?? 3);

export function bets(g) {
  const base = dealerCover.bets(g);
  const rd = g.round ?? g.roundNumber ?? 0;
  if (rd < MID_FIRST || rd > MID_LAST || MID_MULT <= 1) return base;
  const tokens = g.players[g.you].tokens;
  return base.map(({ zone, amount }) => ({
    zone,
    amount: Math.min(Math.floor(amount * MID_MULT), Math.floor(tokens / 5) * 5),
  }));
}

export function dealerPick(g) {
  return dealerCover.dealerPick(g);
}
