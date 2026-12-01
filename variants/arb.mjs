/* Variant: pokka-style + endgame Dutch book.
   When ALL remaining cards can be covered by mutually exclusive bets at
   Σ(1/multiplier) ≤ 1, stake proportional to 1/multiplier — the round is
   then a GUARANTEED multiplier of 1/Σ, no matter which card comes:
     deckLeft 8, all exacts: Σ = 0.8 → x1.25 riskless
     deckLeft 4, all exacts: Σ = 0.4 → x2.5 riskless
     deckLeft 2, exact+wild: Σ = 0.1+0.2 = 0.3 → x3.33 riskless
     deckLeft 1, exact:      Σ = 0.1 → x10 riskless
   The deck order is NOT known (a lesson from hunt-172: the remaining SET is
   known, the order is not — a single-line all-in there is a coin flip).
   Dutching covers every outcome, so order doesn't matter.
   Everything before deckLeft ~8 stays pokka-style.

   A/B: node sim/simulate.mjs --seeds 400 --strategy ./variants/arb.mjs */
import * as base from "../agent/strategy.mjs";
import * as pokka from "./pokka-style.mjs";

export const COLORS = base.COLORS, SHAPES = base.SHAPES, MIN_BET = base.MIN_BET;
export const probabilities = base.probabilities, payout = base.payout, payoutFor = base.payoutFor;
export const dealerSplit = base.dealerSplit, edges = base.edges, stake = base.stake;
export const dealerPick = pokka.dealerPick;

function stakeFull(ev, p, tokens) {
  if (tokens < base.MIN_BET) return 0;
  if (p >= 1) return tokens;
  if (ev <= 0.02) return 0;
  const b = Math.max(1, (ev + (1 - p)) / (p || 1e-9));
  const f = Math.min(0.5, Math.max(0.05, ev / b));
  return Math.max(base.MIN_BET, Math.min(tokens, Math.round((tokens * f) / 5) * 5));
}

/** Dutch book over every remaining card when the coverage cost fits the stack. */
export function endgameDutch(g) {
  const left = base.remaining(g.history);
  const n = g.deckLeft;
  if (n < 2 || n > 10) return null;
  const zones = Object.entries(left).filter(([, count]) => count > 0);
  if (zones.reduce((sum, [, count]) => sum + count, 0) !== n) return null;

  // A single wild bet covers every remaining wild. At 5x it needs twice
  // the stake of a 10x exact. The dealer's wild call makes both stakes equal.
  const lines = zones.map(([zone]) => ({ zone, units: 10 / payoutFor(zone, g) }));
  const totalUnits = lines.reduce((sum, line) => sum + line.units, 0);
  if (totalUnits >= 10) return null;

  // Buy whole sets in minimum-bet increments. Every outcome pays at least
  // 10 * unitStake against totalUnits * unitStake risked. Keep the change.
  const tokens = g.players[g.you].tokens;
  const unitStake = Math.floor(tokens / (totalUnits * MIN_BET)) * MIN_BET;
  if (unitStake < MIN_BET) return null;
  return lines.map(({ zone, units }) => ({ zone, amount: units * unitStake }));
}

export function bets(g) {
  const dutch = endgameDutch(g);
  if (dutch) return dutch;
  const me = g.players[g.you];
  const lines = base.edges(g).filter((e) => stakeFull(e.ev, e.p, me.tokens) >= base.MIN_BET).slice(0, 4);
  let budget = me.tokens;
  const out = [];
  for (const line of lines) {
    let amount = stakeFull(line.ev, line.p, me.tokens);
    if (line.p >= 1) { out.length = 0; out.push({ zone: line.zone, amount: me.tokens }); break; }
    amount = Math.min(amount, Math.max(0, budget));
    if (amount < base.MIN_BET) continue;
    budget -= amount;
    out.push({ zone: line.zone, amount });
    if (budget < base.MIN_BET) break;
  }
  return out;
}
