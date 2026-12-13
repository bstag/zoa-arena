# Overlapping wagers in rounds 4–12

Keep Chaos + Phoenix. Every variant that changed bets lost points in both seasons. The closest active variant won chips on 12,654 of 12,672 changed turns, yet gained 14 wins and surrendered 48. The 80% rule gained 293 wins and surrendered 920.

## Results

The draw column measures positive net returns on changed turns only. The game columns cover all 19,156 seat substitutions. A blowout ends below 75% of the rival's chips. Season changes count a tie as half a win relative to baseline.

| Rule | Changed turns | Profitable draws | Wins | Losses | Ties | Blowouts | Season 0 change | Season 1 change |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Chaos + Phoenix | 0 | — | 15714 | 3422 | 20 | 2171 | 0 | 0 |
| 80% | 53589 | 94.88% | 15087 | 4065 | 4 | 2462 | −122.5 | −512.5 |
| 90% | 51148 | 99.35% | 15025 | 4129 | 2 | 2530 | −130.5 | −567.5 |
| 95% | 49393 | 100% | 15036 | 4118 | 2 | 2495 | −126.5 | −560.5 |
| 80% guarded | 0 | — | 15714 | 3422 | 20 | 2171 | 0 | 0 |
| 80% color imbalance | 7275 | 93.44% | 15601 | 3540 | 15 | 2204 | −11.5 | −104 |
| 80% requiring a possible loss | 23205 | 87.86% | 15365 | 3784 | 7 | 2339 | −55 | −300.5 |
| 90% requiring a possible loss | 4119 | 91.26% | 15609 | 3531 | 16 | 2200 | −12 | −95 |
| 80% requiring a possible loss, five chips | 15680 | 87.69% | 15520 | 3628 | 8 | 2239 | −38 | −162 |
| 80% guarded, five chips | 12672 | 99.86% | 15680 | 3456 | 20 | 2174 | −7 | −27 |

On Blackstag's 215 Season 1 defensive substitutions the baseline won 145 with 49 blowouts. The 80% version requiring a possible loss won 146 with 52 blowouts. The five-chip guarded version matched the baseline on both counts. These subset results give little evidence of a defensive advantage.

## Design

Use the same [verified archive and substitutions](profit-results.md) across 9,672 matches and 82 rivals. All 19,156 baseline balances matched the earlier run. The two seats share a deck. Rival scores, other dealer calls and draws stay fixed. This offline comparison cannot measure responses to altered bets or predict a live win rate.

Rank three remaining exact cards by the smaller of their color and shape probabilities, breaking ties by combined probability then deck order. Blend the baseline and guaranteed-return portfolios in quarter steps. Scale the blend to fund an extra 2% of the stack per leg, rising to 4% when both probabilities reach one third, with a five-chip minimum. Small variants use five chips per leg. Require a higher net payout on the chosen card, at most 15% loss on every possible card, and the stated minimum probability of strict profit. Choose the highest expected log growth among eligible proposals or retain baseline when none qualifies. Baseline decisions are exempt from those limits.

The guard permits at most 0.0025 expected log growth sacrificed per decision. Color imbalance means at most one card of one color and all four of another remain. At most 16 cards remain in this window, so a 95% threshold requires every card to pay a net profit. The second pass required a losing outcome in three variants to isolate genuine partial coverage.

Run in the research checkout with the archived field present.

```sh
node analysis/profit-replays.mjs data/field --overlap > asymmetric-final.json
node --test test/profit-floor.test.mjs
```
