// Limit exposure along Joint Kelly's proposed bets using the conditional
// inverse-square wealth moment from risk-constrained Kelly. Forced dealer
// minimums can violate the constraint, so it is a sizing rule in this game.
import * as jointKelly from "./joint-kelly.mjs";
import { MIN_BET, remaining } from "../agent/strategy.mjs";
import { playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";
export * from "./joint-kelly.mjs";

function deckOutcomes(g) {
  return Object.entries(remaining(g.history)).filter(([, count]) => count > 0).map(([zone, count]) => {
    const [, color, shape] = zone.split(":");
    return { count, card: zone === "wild" ? { wild: true } : { color, shape } };
  });
}

function passes(stack, deckLeft, outcomes, profit) {
  let moment = 0;
  for (const o of outcomes) {
    const after = stack + profit(o);
    if (after <= 0) return false;
    moment += o.count * (stack / after) ** 2;
  }
  return moment <= deckLeft * (1 + 1e-12);
}

export function dealerPick(g) {
  const proposal = jointKelly.dealerPick(g);
  if (proposal.amount <= MIN_BET) return proposal;
  const stack = g.players[g.you].tokens;
  const outcomes = deckOutcomes(g).map(({ card, count }) => ({
    count, unit: settleDealer({ zone: proposal.zone, amount: 1 }, card),
  }));
  const allowed = (amount) => passes(stack, g.deckLeft, outcomes, (o) => amount * o.unit);
  if (allowed(proposal.amount)) return proposal;
  // The moment is convex in the stake, so acceptable sizes start at zero.
  let low = 0, high = proposal.amount / MIN_BET;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (allowed(mid * MIN_BET)) low = mid;
    else high = mid - 1;
  }
  return { zone: proposal.zone, amount: Math.max(1, low) * MIN_BET };
}

export function bets(g) {
  const proposal = jointKelly.bets(g);
  if (!proposal.length) return proposal;
  const stack = g.players[g.you].tokens;
  const outcomes = deckOutcomes(g).map(({ card, count }) => ({ count, winners: playerWinners(card, g.dealerBet) }));
  // Rounding changes the payoff on every card. Check the actual chip lots.
  for (let eighths = 8; eighths >= 1; eighths--) {
    const scaled = eighths === 8 ? proposal : proposal.map(({ zone, amount }) => ({
      zone, amount: MIN_BET * Math.floor(amount * eighths / (8 * MIN_BET)),
    })).filter((b) => b.amount > 0);
    if (passes(stack, g.deckLeft, outcomes, ({ winners }) =>
      scaled.reduce((sum, b) => sum + settleWinningBet(b, winners, g.dealerBet), 0))) return scaled;
  }
  return [];
}
