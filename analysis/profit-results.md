# Does guaranteed next-draw profit help Blackstag win?

Keep Chaos + Phoenix. All six changes lost points in both archived seasons. The color rule changed bets in 4,996 seat replays from 2,529 matches. Within that group it won 4,005 times against 4,131 for the baseline. Its average log growth through round 12 also fell (1.00% lower geometric mean of chips plus one across all seats).

## Recorded opponents

Of 9,778 archived files, 98 failed format or eligibility checks and seven had inconsistent scores. Both original player seats in 9,673 matches passed the deck, winner-zone, wager payout, balance and score checks. Excluding 190 substitutions with incompatible dealer rotation left 19,156 seat replays in 9,672 matches against 82 opponent IDs. All 19,148 overlapping baseline balances matched the previous seat study.

Each trial replaces one player at a time starting with 250 chips. The rival stays at their recorded final score. Draws, other dealer calls and rotation are fixed. Our dealer policy stays the same but its decisions can change with the stack. The engine still settles hypothetical bets. The archive cannot show how other seats would react to changed wagers. Both seats share a deck and repeated opponents can evolve. These are historical comparisons, not forecasts.

| Player policy | Wins | Losses | Ties | Losses below 75% of rival chips | Point change (half for ties) |
|---|---:|---:|---:|---:|---:|
| Chaos + Phoenix | 15714 | 3422 | 20 | 2171 | 0 |
| Raise guaranteed profit whenever possible | 15150 | 4003 | 3 | 2904 | -572.5 |
| Add missing guarantees using best tested log growth | 15333 | 3817 | 6 | 2350 | -388 |
| Bound expected log growth sacrifice to 0.0025 per decision | 15561 | 3591 | 4 | 2168 | -161 |
| Raise guarantee through round 12 | 15200 | 3948 | 8 | 2558 | -520 |
| Raise guarantee after round 12 | 15383 | 3770 | 3 | 2655 | -339.5 |
| Raise guarantee through round 12 with 0–1 left of one color and 4 of another | 15588 | 3552 | 16 | 2243 | -128 |

The color rule lost 14 points in Season 0 and 114 in Season 1. On 215 Blackstag Season 1 defender substitutions, baseline won 145 with one tie, color won 144 with no ties and unrestricted guarantees won 127 with no ties. The one-win difference for color alone is inconclusive on this subset.

## What players actually did

Across 269,472 recorded non-dealer decisions with at least five chips, the actual bets guaranteed a gain on 87,602. At those same historical balances we found legal positive guarantees on at least 160,746 turns including the original bets. In rounds 10–12 the counts were 20,626 and 56,802 respectively out of 57,755. This measures opportunity at original balances separately from the substitution results.

The solver prices a portfolio covering every remaining card, including the dealer rider. It checks fractional primal and dual feasibility, then tries up to 129 gross payout targets with integer stakes and a five-chip minimum. It measures profit after paying for all lines. This search can miss an integer solution. On 1,295 actual turns fractional coverage was profitable but the search found no legal guarantee.

Run from the repository root with the archived field and research dependencies present.

```sh
node analysis/profit-replays.mjs data/field > profit-results.json
node --test test/profit-floor.test.mjs
```
