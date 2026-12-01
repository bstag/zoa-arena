// Keep Dealer Cover's player bets. On dealer picks that can lose, use half
// the log-optimal stake, rounded to a legal chip amount. Keep certainty bets.
export * from "./dealer-cover.mjs";
import { dealerPick as logPick, MIN_BET } from "./dealer-log.mjs";
import { remaining } from "../agent/strategy.mjs";

export function dealerPick(g) {
  const pick = logPick(g);
  if (pick.amount <= MIN_BET) return pick;
  const [, color, shape] = pick.zone.split(":");
  const canLose = Object.entries(remaining(g.history)).some(([zone, count]) => {
    if (count <= 0 || zone === "wild") return false;
    const [, c, s] = zone.split(":");
    return c !== color && s !== shape;
  });
  if (!canLose) return pick;
  return { zone: pick.zone, amount: Math.max(MIN_BET, Math.floor(pick.amount / (2 * MIN_BET)) * MIN_BET) };
}
