// Dealer calls tied on every one-round payoff frequency can lead to different
// two-round drawdowns. Break the tie using the mean of the lowest quarter of
// projected two-round stacks. Joint Kelly supplies the stake and player bets.
export * from "./joint-kelly.mjs";
import { dealerPick as logPick, bets as jointBets } from "./joint-kelly.mjs";
import { remaining } from "../agent/strategy.mjs";
import { playerWinners, settleDealer, settleWinningBet } from "../sim/engine.mjs";

function cardsLeft(history) {
  return Object.entries(remaining(history)).filter(([, count]) => count > 0).map(([zone, count]) => {
    const [, color, shape] = zone.split(":");
    return { zone, count, card: zone === "wild" ? { wild: true } : { color, shape } };
  });
}

function coverage(zone, cards) {
  return cards.reduce((hits, { card }) => hits + Number(settleDealer({ zone, amount: 1 }, card) === 2), 0);
}

function meanLowerQuarter(samples) {
  samples.sort((a, b) => a.value - b.value);
  let left = 0.25, sum = 0;
  for (const { value, probability } of samples) {
    const take = Math.min(left, probability);
    sum += take * value;
    left -= take;
    if (left < 1e-12) break;
  }
  return sum * 4;
}

export function dealerPick(g) {
  const incumbent = logPick(g);
  if (g.deckLeft < 3 || g.deckLeft > 12 || incumbent.zone === "wild" || incumbent.amount === 0 || g.players.length < 2) return incumbent;
  const cards = cardsLeft(g.history);
  const hits = coverage(incumbent.zone, cards);
  const tied = cards.filter(({ zone }) => zone !== "wild" && coverage(zone, cards) === hits);
  if (tied.length < 2) return incumbent;

  // Model one player turn after ours. Use all remaining call zones with
  // equal weight and all possible ordered card draws with their true
  // without-replacement probabilities. Forecast player fractions at a fixed
  // stack so integer rounding cannot depend on which tied call is evaluated.
  const reference = 55000;
  const nextSeat = (g.you + 1) % g.players.length;
  const players = g.players.map((p, i) => i === g.you ? { ...p, tokens: reference } : p);
  const scenarios = [];
  for (const { card, count } of cards) {
    const history = [...g.history, card];
    const next = cardsLeft(history);
    for (const { zone } of next) {
      const dealerBet = { zone, seat: nextSeat, amount: 5 };
      const bets = jointBets({ ...g, history, players, round: g.round + 1, deckLeft: g.deckLeft - 1, dealerSeat: nextSeat, dealerBet });
      for (const draw of next) {
        const winners = playerWinners(draw.card, dealerBet);
        const net = bets.reduce((v, bet) => v + settleWinningBet(bet, winners, dealerBet), 0);
        scenarios.push({ card, factor: 1 + net / reference, probability: count * draw.count / (g.deckLeft * (g.deckLeft - 1) * next.length) });
      }
    }
  }
  const stack = g.players[g.you].tokens;
  let best = incumbent, bestScore = -Infinity;
  for (const { zone } of tied) {
    const pick = { zone, amount: incumbent.amount };
    const score = meanLowerQuarter(scenarios.map(({ card, factor, probability }) => ({
      value: (1 + settleDealer(pick, card) / stack) * factor, probability,
    })));
    if (score > bestScore + 1e-10) { best = pick; bestScore = score; }
  }
  return best;
}
