// Research variant: scale only the Integer Dealer player's mid-game stakes.
import { bets as integerBets } from "./integer-dealer.mjs";
export * from "./integer-dealer.mjs";

const MID_FIRST = Number(process.env.MID_FIRST ?? 9);
const MID_LAST = Number(process.env.MID_LAST ?? 16);
const MID_MULT = Number(process.env.MID_MULT ?? 3);

export function bets(g) {
  const base = integerBets(g);
  const round = g.round ?? g.roundNumber ?? 0;
  if (round < MID_FIRST || round > MID_LAST || MID_MULT <= 1 || !base.length) return base;

  const total = base.reduce((sum, bet) => sum + bet.amount, 0);
  const factor = Math.min(MID_MULT, g.players[g.you].tokens / total);
  if (factor <= 1) return base;
  return base.map(({ zone, amount }) => ({ zone, amount: Math.floor(amount * factor) }));
}
