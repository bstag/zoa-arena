// Offline policies. Every decision sees only the current public game state.
// Outside the specified window, use the merged Integer Dealer unchanged.
import * as base from "../variants/integer-dealer.mjs";
import { remaining, MIN_BET } from "../agent/strategy.mjs";
import { playerWinners, settleWinningBet, settleDealer } from "../sim/engine.mjs";

const stack = g => g.players[g.you].tokens;
const dealer = change => ({
  bets: base.bets,
  dealerPick(g) {
    const pick = base.dealerPick(g);
    return pick.amount ? change(g, pick) : pick;
  },
});
const player = change => ({
  dealerPick: base.dealerPick,
  bets: g => change(g, base.bets(g)),
});
const opening = (amount, zone) => dealer((g, p) => g.round === 1
  ? { zone: zone ?? p.zone, amount: Math.min(stack(g), amount ?? p.amount) } : p);

function possibilities(g) {
  return Object.entries(remaining(g.history)).flatMap(([zone, count]) => {
    if (!count) return [];
    const [, color, shape] = zone.split(":");
    return [{ card: zone === "wild" ? { wild: true } : { color, shape }, count }];
  });
}

function dealerProfile(zone, draws) {
  const net = [];
  for (const { card, count } of draws) {
    const result = settleDealer({ zone, amount: 1 }, card);
    for (let i = 0; i < count; i++) net.push(result);
  }
  return net.sort((a, b) => a - b);
}

function changeTies(g, p) {
  if (![5, 9, 13].includes(g.round) || stack(g) > 250 || p.zone === "wild") return p;
  const draws = possibilities(g);
  const target = dealerProfile(p.zone, draws).join();
  // Only exchange cards with identical counts of every possible payout.
  const alternative = Object.keys(remaining(g.history)).reverse().find(z =>
    z !== "wild" && z !== p.zone && dealerProfile(z, draws).join() === target);
  return alternative ? { ...p, zone: alternative } : p;
}

function majority(g, p) {
  if (g.round > 13) return p;
  const net = dealerProfile(p.zone, possibilities(g));
  const margin = 2 * net.filter(x => x > 0).length - net.length;
  const amount = p.amount + Math.sign(margin);
  return amount >= MIN_BET && amount <= stack(g) - MIN_BET ? { ...p, amount } : p;
}

function wealth(g, lines, card) {
  const wins = playerWinners(card, g.dealerBet);
  return lines.reduce((s, b) => s + settleWinningBet(b, wins, g.dealerBet), stack(g));
}

function strongEnough(g, old, next) {
  const dealsNext = (g.dealerSeat + 1) % g.players.length === g.you;
  const reserve = dealsNext && g.deckLeft > 3 && stack(g) >= 10 ? 10 : MIN_BET;
  let cost = 0;
  for (const { card, count } of possibilities(g)) {
    const before = wealth(g, old, card), after = wealth(g, next, card);
    if (after < reserve || after < 0.85 * before) return false;
    cost += count * Math.log(before / after) / g.deckLeft;
  }
  return cost <= 0.0005;
}

function tilt(g, lines, spread) {
  if (g.round < 6 || g.round > 14) return lines;
  // Cash version wins one extra chip unless this exact card hits.
  // Spread version funds every other line with one chip from the donor.
  const take = spread ? lines.length - 1 : 1;
  if (take < 1) return lines;
  const donor = lines.filter(b => b.zone.startsWith("x:") && b.amount >= MIN_BET + take)
    .sort((a, b) => b.amount - a.amount)[0];
  if (!donor) return lines;
  const next = lines.map(b => ({ ...b, amount: b.amount + (b === donor ? -take : Number(spread)) }));
  return strongEnough(g, lines, next) ? next : lines;
}

function noFliers(g, lines) {
  if (g.round > 10 || !lines.length) return lines;
  // Pass if the whole portfolio loses chips on more than half the deck.
  const losses = possibilities(g).reduce((n, x) =>
    n + (wealth(g, lines, x.card) < stack(g) ? x.count : 0), 0);
  return 2 * losses > g.deckLeft ? [] : lines;
}

function chase(rounds) {
  return dealer((g, p) => rounds.includes(g.round) && stack(g) <= 200 && stack(g) >= 15
    ? { ...p, amount: Math.max(p.amount, Math.floor(0.65 * stack(g))) } : p);
}

export const experiments = {
  control: base,
  "wild-open": opening(18, "wild"),
  "five-open": opening(5),
  "big-open": opening(165),
  "red-eagle": opening(null, "x:red:eagle"),
  "switch-ties": dealer(changeTies),
  "chase-loss": chase([5, 9]),
  "majority-chip": dealer(majority),
  "sit-eight": player((g, lines) => g.round <= 8 ? [] : lines),
  "no-fliers": player(noFliers),
  "wild-probe": player((g, lines) => g.round === 3 && !lines.length &&
    remaining(g.history).wild === 3 && stack(g) >= 50
    ? [{ zone: "wild", amount: Math.floor(stack(g) * 0.10) }] : lines),
  "cash-chip": player((g, lines) => tilt(g, lines, false)),
  "spread-chip": player((g, lines) => tilt(g, lines, true)),
};

// Protect some capacity for player covers after a round-nine miss.
function reserve(g, p, floor) {
  if (g.round !== 9 || stack(g) <= floor) return p;
  const draws = possibilities(g);
  if (dealerProfile(p.zone, draws).every(value => value > 0)) return p;
  return { ...p, amount: Math.min(p.amount, Math.max(MIN_BET, stack(g) - floor)) };
}

// Follow-up tests chosen after viewing the first 12 comparisons.
export const followups = {
  "reserve-25": dealer((g, p) => reserve(g, p, 25)),
  "reserve-50": dealer((g, p) => reserve(g, p, 50)),
  "chase-five": chase([5]),
  "chase-nine": chase([9]),
  "majority-open": dealer((g, p) => g.round === 1 ? majority(g, p) : p),
  "majority-mid": dealer((g, p) => g.round === 1 ? p : majority(g, p)),
  "both-chips": { dealerPick: experiments["majority-chip"].dealerPick, bets: experiments["spread-chip"].bets },
  "braked-chase": dealer((g, p) => {
    if (![5, 9].includes(g.round) || stack(g) > 200) return p;
    const net = dealerProfile(p.zone, possibilities(g));
    if (2 * net.filter(x => x > 0).length <= net.length) return p;
    // Give up at most one tenth of the uncommitted chips on a miss.
    const gain = Math.floor(0.10 * (stack(g) - p.amount));
    return { ...p, amount: p.amount + gain };
  }),
};
