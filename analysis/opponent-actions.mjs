import * as integer from "../variants/integer-dealer.mjs";
import * as five from "../variants/integer-dealer-five-chip.mjs";
import * as joint from "../variants/joint-kelly.mjs";
import * as cover from "../variants/dealer-cover.mjs";
import * as half from "../variants/half-risk-dealer.mjs";
import * as conviction from "../variants/conviction.mjs";
import * as utility from "../variants/utility-dealer.mjs";
import { checkBets, checkDealer } from "../agent/wagers.mjs";

export const dealers = { integer, five, cover, half, conviction, utility };
export const players = { integer, joint, cover, conviction, sit: { bets: () => [] } };
export const phase = round => round <= 8 ? "early" : round <= 14 ? "middle" : "finish";

// Compare actual allocations including unspent cash. This measures the
// fraction of bankroll that would have to move to reproduce the portfolio.
function distance(actual, predicted, stack) {
  const amounts = new Map();
  for (const [lines, sign] of [[actual, 1], [predicted, -1]]) {
    for (const { zone, amount } of lines) {
      amounts.set(zone, (amounts.get(zone) ?? 0) + sign * amount);
    }
  }
  let cash = 0, total = 0;
  for (const difference of amounts.values()) {
    cash -= difference;
    total += Math.abs(difference);
  }
  return (total + Math.abs(cash)) / (2 * stack);
}

// Training only. Evaluate each candidate at the recorded pre-action balance.
// The forecast uses its own reconstructed balance on every turn.
export function describe(side) {
  const errors = {};
  const history = [];
  let stack = 250;
  for (const r of side.rounds) {
    const deal = r.dealerSeat === 0;
    if (r.round > 1 && stack >= 5) {
      const g = { history, you: 0, dealerSeat: r.dealerSeat, round: r.round, deckLeft: 20 - r.round,
        dealerBet: deal ? null : r.dealerBet, players: [stack, 250, 250, 250].map((tokens, seat) => ({ seat, tokens })) };
      const group = deal ? "dealer" : phase(r.round);
      const bucket = errors[group] ??= { count: 0, loss: {} };
      bucket.count++;
      const actual = deal ? [r.dealerBet] : r.bets.filter(b => b.seat === 0);
      for (const [name, model] of Object.entries(deal ? dealers : players)) {
        const lines = deal ? [checkDealer(g, model.dealerPick(g))] : checkBets(g, model.bets(g));
        const miss = deal && lines[0].zone !== r.dealerBet.zone ? 1 : 0;
        bucket.loss[name] = (bucket.loss[name] ?? 0) + distance(actual, lines, stack) + miss;
      }
    }
    history.push(r.card);
    stack = r.tokens[0];
  }
  const { zone, amount } = side.rounds[0].dealerBet;
  return { id: side.userId, zone, amount, errors };
}
