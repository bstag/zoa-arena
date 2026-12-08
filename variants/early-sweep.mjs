/* Early Sweep: MyAgent-style rolling full-stack cover, started as early as
   the budget allows instead of deckLeft <= 12.

   Discovered decoding MyAgent's rank-1 run (match 10172: 250 -> 6.1 BILLION
   by covering every remaining outcome from round 4 and sweeping 100% of the
   stack forward each round). Their games show the cover is profitable as
   soon as the stack can buy every remaining zone with positive guaranteed
   net — no hard deckLeft cutoff; affordability IS the trigger.

   Changes vs dealer-cover (via cover-floor.endgameDutch):
   1. No deckLeft <= 12 gate — attempt the cover every player round; if the
      max-guaranteed-net cover is positive, sweep it. (The old gate only
      saved CPU; affordability already implies positivity.)
   2. Sweep mode: when a positive cover consumes >= 95% of the stack budget,
      keep it (full sweep). When only a partial positive cover exists, still
      take it — sweeping what you can beats sitting on dead money.
   3. Outside cover affordability: unchanged dealer-cover behavior
      (joint-kelly player bets + dealer-log dealer picks), so we don't lose
      the proven mid-game. */
import * as dealerCover from "./dealer-cover.mjs";
import * as conviction from "./conviction.mjs";
import { remaining } from "../agent/strategy.mjs";
export * from "./dealer-cover.mjs";

function affordableCover(g) {
  const { MIN_BET } = conviction;
  const budget = Math.floor(g.players[g.you].tokens / MIN_BET);
  if (budget <= 0) return null;
  const left = remaining(g.history);
  const exacts = Object.keys(left).filter((zone) => zone !== "wild" && left[zone] > 0);
  if (exacts.length + left.wild !== g.deckLeft || g.deckLeft < 1) return null;
  const hasWild = left.wild > 0;
  const exactReturn = 11;
  const wildReturn = conviction.payoutFor("wild", g) + 1;
  if (!hasWild || wildReturn === exactReturn || !exacts.length) {
    const zones = hasWild ? [...exacts, "wild"] : exacts;
    const rate = exacts.length ? exactReturn : wildReturn;
    const amount = Math.floor(budget / zones.length) * MIN_BET;
    return zones.length < rate && amount > 0 ? zones.map((zone) => ({ zone, amount })) : null;
  }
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
  return bestGain > 0
    ? [...exacts.map((zone) => ({ zone, amount: bestExact * MIN_BET })),
       { zone: "wild", amount: bestWild * MIN_BET }]
    : null;
}

export function bets(g) {
  if (g.players[g.you].tokens < conviction.MIN_BET) return [];
  const cover = affordableCover(g);
  if (cover) return cover;
  return dealerCover.bets(g);
}

export function dealerPick(g) {
  return dealerCover.dealerPick(g);
}
