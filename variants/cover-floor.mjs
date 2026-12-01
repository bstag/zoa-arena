/* Conviction challenger. Choose the affordable exact/wild cover with the
   largest guaranteed net gain, in five-chip units. */
import * as conviction from "./conviction.mjs";
import { remaining } from "../agent/strategy.mjs";
export * from "./conviction.mjs";

export function endgameDutch(g) {
  const { MIN_BET } = conviction;
  const budget = Math.floor(g.players[g.you].tokens / MIN_BET);
  // Thirteen cards imply at least eleven distinct zones, even with all wilds.
  if (budget <= 0 || g.deckLeft > 12) return null;
  const left = remaining(g.history);
  const exacts = Object.keys(left).filter((zone) => zone !== "wild" && left[zone] > 0);
  if (exacts.length + left.wild !== g.deckLeft || g.deckLeft < 1) return null;
  const hasWild = left.wild > 0;
  const exactReturn = 11; // 10 profit plus the winning stake
  const wildReturn = conviction.payoutFor("wild", g) + 1;
  // With only one payout rate, equal stakes maximize the worst outcome.
  if (!hasWild || wildReturn === exactReturn || !exacts.length) {
    const zones = hasWild ? [...exacts, "wild"] : exacts;
    const rate = exacts.length ? exactReturn : wildReturn;
    const amount = Math.floor(budget / zones.length) * MIN_BET;
    return zones.length < rate && amount > 0 ? zones.map((zone) => ({ zone, amount })) : null;
  }

  // An exact and a non-rider wild return 11 and 6 units respectively.
  // Raising the gross target by 66 costs six units per exact and eleven
  // on wild. Check each remainder once, then add all affordable periods.
  const period = exactReturn * wildReturn;
  const periodCost = exacts.length * wildReturn + exactReturn;
  if (periodCost >= period) return null;
  let bestGain = 0, bestExact = 0, bestWild = 0;
  for (let target = 1; target <= period; target++) {
    let exact = Math.ceil(target / exactReturn);
    let wild = Math.ceil(target / wildReturn);
    const cost = exacts.length * exact + wild;
    if (cost > budget) break;
    const periods = Math.floor((budget - cost) / periodCost);
    exact += periods * wildReturn;
    wild += periods * exactReturn;
    const gain = Math.min(exact * exactReturn, wild * wildReturn) - exacts.length * exact - wild;
    if (gain > bestGain) {
      bestGain = gain;
      bestExact = exact;
      bestWild = wild;
    }
  }
  if (!bestGain) return null;
  return [...exacts.map((zone) => ({ zone, amount: bestExact * MIN_BET })),
    { zone: "wild", amount: bestWild * MIN_BET }];
}

export function bets(g) {
  if (g.players[g.you].tokens < conviction.MIN_BET) return [];
  const cover = endgameDutch(g);
  if (cover) return cover;
  return conviction.bets(g).map(({ zone, amount }) => ({
    zone, amount: Math.floor(amount / conviction.MIN_BET) * conviction.MIN_BET,
  }));
}

export function dealerPick(g) {
  if (g.players[g.you].tokens < conviction.MIN_BET) return { zone: "wild", amount: 0 };
  return conviction.dealerPick(g);
}
