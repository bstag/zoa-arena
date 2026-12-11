// Offline round-nine research for four-seat duplicate deals.
// No opponent scores, future draws, other players' bets or replay IDs enter a choice.
import * as base from "../variants/integer-dealer.mjs";
import { MIN_BET, remaining } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";
import { stacks, logGrowth } from "./continuation.mjs";

export function growth(tokens, wilds) {
  const curve = logGrowth[wilds];
  if (tokens <= stacks[0]) return curve[0];
  for (let i = 1; i < stacks.length; i++) {
    if (tokens > stacks[i]) continue;
    const fraction = (tokens - stacks[i-1]) / (stacks[i] - stacks[i-1]);
    return curve[i-1] + fraction * (curve[i] - curve[i-1]);
  }
  return curve.at(-1);
}

// First tested stack reaching 80% of the well-funded log-growth estimate.
export function reserveFor(wilds) {
  const curve = logGrowth[wilds];
  return stacks[curve.findIndex(x => x >= 0.8 * curve.at(-1))];
}

function draws(left) {
  return Object.entries(left).flatMap(([zone, count]) => {
    if (!count) return [];
    const [, color, shape] = zone.split(":");
    return [{ count, card: zone === "wild" ? { wild: true } : { color, shape } }];
  });
}
const net = (zone, card) => settleDealer({ zone, amount: 1 }, card);

// Change only the identity of a tied call. Among indistinguishable one-step
// payoff distributions, choose the one most likely to differ from control.
function chaos(left, outcomes, pick) {
  const payouts = zone => outcomes.map(({ card }) => net(zone, card));
  const signature = pays => pays.flatMap((v, i) => Array(outcomes[i].count).fill(v)).sort().join();
  const reference = payouts(pick.zone);
  const key = signature(reference);
  let zone = pick.zone, max = 0;
  for (const z of Object.keys(left)) {
    if (z === pick.zone || z === "wild") continue;
    const values = payouts(z);
    if (signature(values) !== key) continue;
    const distance = values.reduce((s, v, i) => s + (v !== reference[i] ? outcomes[i].count : 0), 0);
    if (distance > max) { max = distance; zone = z; }
  }
  return { ...pick, zone };
}

function choose(g, pick, mode) {
  const stack = g.players[g.you].tokens;
  if (g.players.length !== 4 || g.round !== 9 || stack < 15 || stack > 200) return pick;
  const left = remaining(g.history);
  const outcomes = draws(left);
  if (mode === "chaos") return chaos(left, outcomes, pick);
  const branches = outcomes.map(({ card, count }) => ({
    payout: net(pick.zone, card), probability: count / g.deckLeft,
    wilds: left.wild - Number(Boolean(card.wild)),
  }));
  if (branches.every(b => b.payout > 0)) return pick;
  const ceiling = stack - MIN_BET;
  const withStake = amount => ({ ...pick, amount: Math.max(MIN_BET, Math.min(ceiling, amount)) });
  if (mode === "reserve") return withStake(Math.min(pick.amount, stack - reserveFor(left.wild)));

  const hitCount = outcomes.reduce((n, x, i) => n + (branches[i].payout > 0 ? x.count : 0), 0);
  const direction = Math.sign(2 * hitCount - g.deckLeft);
  const score = amount => branches.reduce((sum, b) => {
    const balance = stack + b.payout * amount;
    return sum + b.probability * (Math.log(balance) + growth(balance, b.wilds));
  }, 0);
  if (mode === "mirror") {
    const candidate = withStake(pick.amount + direction);
    return score(candidate.amount) >= score(pick.amount) - 0.0005 ? candidate : pick;
  }
  const phoenix = Math.max(pick.amount, Math.floor(0.65 * stack));
  if (mode === "phoenix") return withStake(phoenix);

  // Compare the entire legal integer range. Preserve the control if the
  // estimated gain is too small to justify rounding noise.
  let best = pick.amount, peak = score(best);
  for (let amount = MIN_BET; amount <= ceiling; amount++) {
    const value = score(amount);
    if (value > peak) { peak = value; best = amount; }
  }
  if (mode === "combined" && direction > 0 && phoenix > best && score(phoenix) >= peak - 0.005) {
    return withStake(phoenix);
  }
  return peak - score(pick.amount) >= 0.001 ? withStake(best) : pick;
}

const policy = mode => ({
  bets: base.bets,
  dealerPick(g) { return choose(g, base.dealerPick(g), mode); },
});

// Exploratory follow-ups. An equal payoff histogram allows the stake
// calculation to be shared even when the called zone differs.
const combine = mode => ({
  bets: base.bets,
  dealerPick(g) {
    const pick = base.dealerPick(g);
    return { zone: choose(g, pick, "chaos").zone, amount: choose(g, pick, mode).amount };
  },
});

export const recovery = {
  "chaos-phoenix": combine("phoenix"),
  "chaos-future": combine("future"),
  phoenix: policy("phoenix"),
  "future-kelly": policy("future"),
  "future-phoenix": policy("combined"),
  "dynamic-reserve": policy("reserve"),
  "mirror-breaker": policy("mirror"),
  "controlled-chaos": policy("chaos"),
};
