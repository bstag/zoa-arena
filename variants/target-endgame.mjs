// A duplicate-deal opponent sees the same two possible draw orders. Use
// their separately estimated final-score distributions as terminal utility.
export * from "./joint-kelly.mjs";
import { bets as jointBets } from "./joint-kelly.mjs";
import { MIN_BET, payoutFor, remaining } from "../agent/strategy.mjs";

// Frozen on 113 verified Season 0 matches using analysis/fit-target-endgame.mjs.
const slope = 0.535104848, scale = 1.648035700;
const exactFirstIntercept = 8.056505204, wildFirstIntercept = 5.603707456;

function winChance(final, location) {
  return 1 / (1 + Math.exp((location - Math.log(final + MIN_BET)) / scale));
}

export function bets(g) {
  if (g.deckLeft !== 2) return jointBets(g);
  const left = remaining(g.history);
  if (left.wild !== 1) return jointBets(g);
  const stack = g.players[g.you].tokens;
  const lots = Math.floor(stack / MIN_BET);
  if (!lots) return [];
  const remainder = stack - lots * MIN_BET;
  const exact = Object.keys(left).find((zone) => zone !== "wild" && left[zone] === 1);
  const wildGross = 1 + payoutFor("wild", g);
  const offset = slope * Math.log(stack + MIN_BET);
  const exactFirst = exactFirstIntercept + offset;
  const wildFirst = wildFirstIntercept + offset;
  let best = [], bestScore = -Infinity;

  // Holding two whole cash lots is dominated by buying one lot of each
  // outcome. At the final known card the whole-chip lots earn 11x gross
  // (every Season 0 dealer facing a final wild called wild).
  for (const cash of [0, 1]) {
    const available = lots - cash;
    const objective = (exactLots) => {
      const exactFinal = remainder + 11 * MIN_BET * (cash + 11 * exactLots);
      const wildFinal = remainder + 11 * MIN_BET * (cash + wildGross * (available - exactLots));
      return (winChance(exactFinal, exactFirst) + winChance(wildFinal, wildFirst)) / 2;
    };
    // With logistic scale above one the CDF is concave in final chips.
    // The two payoffs are linear in the stake, so search the legal chip grid.
    let lo = 0, hi = available;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (objective(mid + 1) > objective(mid)) lo = mid + 1;
      else hi = mid;
    }
    const score = objective(lo);
    if (score > bestScore) {
      bestScore = score;
      best = [{ zone: exact, amount: lo * MIN_BET }, { zone: "wild", amount: (available - lo) * MIN_BET }]
        .filter(({ amount }) => amount > 0);
    }
  }
  return best;
}
