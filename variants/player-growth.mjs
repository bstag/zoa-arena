/* Player candidate: greedily add chip lots while the remaining cards'
   mean log bankroll improves, accounting for overlap between winning zones. */
import * as conviction from "./conviction.mjs";
import { remaining } from "../agent/strategy.mjs";
import { playerWinners } from "../sim/engine.mjs";

export * from "./conviction.mjs";

export function bets(g) {
  const tokens = g.players[g.you].tokens;
  if (tokens < conviction.MIN_BET) return [];
  const cover = conviction.endgameDutch(g);
  if (cover) return cover;
  if (g.deckLeft === 1) {
    const [[zone]] = Object.entries(remaining(g.history)).filter(([, count]) => count > 0);
    return [{ zone, amount: Math.floor(tokens / conviction.MIN_BET) * conviction.MIN_BET }];
  }

  const outcomes = [];
  const zones = new Set();
  for (const [zone, count] of Object.entries(remaining(g.history))) {
    if (count <= 0) continue;
    const [, color, shape] = zone.split(":");
    const card = zone === "wild" ? { wild: true } : { color, shape };
    const winners = playerWinners(card, g.dealerBet);
    outcomes.push({ count, winners, balance: tokens });
    for (const winner of winners) zones.add(winner);
  }
  const candidates = Array.from(zones, (zone) => {
    // Price each win a quarter-chip per unit below its modeled payout.
    // Marginal lines then need a wider edge before spending scarce chips.
    const payout = conviction.payoutFor(zone, g) - 0.25;
    const changes = outcomes.map(({ winners }) => winners.includes(zone) ? payout : -1);
    return { zone, changes, amount: 0 };
  });
  const unit = conviction.MIN_BET;
  const lot = unit * Math.max(1, Math.round(tokens / (20 * unit)));
  let available = Math.floor(tokens / unit) * unit;
  let lines = 0;
  while (available >= unit) {
    const step = Math.min(available, lot);
    let best;
    let bestGain = 1e-10;
    for (const candidate of candidates) {
      if (candidate.amount === 0 && lines >= 4) continue;
      let gain = 0;
      for (const [i, outcome] of outcomes.entries()) {
        gain += outcome.count * Math.log1p(step * candidate.changes[i] / outcome.balance);
      }
      if (gain > bestGain) {
        best = candidate;
        bestGain = gain;
      }
    }
    if (!best) break;
    if (best.amount === 0) lines++;
    best.amount += step;
    available -= step;
    outcomes.forEach((outcome, i) => { outcome.balance += step * best.changes[i]; });
  }
  return candidates.filter((bet) => bet.amount > 0).map(({ zone, amount }) => ({ zone, amount }));
}
