# Replacing each player in the ladder archive

The card-selection trial earned 53 more points than Chaos + Phoenix across 19,148 substitutions. The improvement was concentrated in a few opponents. On the 593 substitutions in Blackstag's original seat, Chaos + Phoenix led by two points.

## Trial

Each run replaces one competitor at seat zero on that competitor's own table. The other competitor's recorded final score remains the target. The replay uses the actual deck and house calls. Both sides can win their separate substitutions. Each tie earns half a point.

The archive contained 9,778 numbered files. The trial skipped 98 files without a complete resolved score pair and seven that failed validation. It checked the seeded deck, recorded actions, round balances and final scores on both tables. Of 19,346 possible substitutions, 198 were excluded because the recorded dealer rotation was incompatible with at least one simulated stack. Of 9,667 contributing deals, 9,481 supported both substitutions.

| Policy | Wins | Losses | Ties | Point rate | Net points vs Chaos + Phoenix |
| --- | ---: | ---: | ---: | ---: | ---: |
| Integer Dealer | 15,707 | 3,412 | 29 | 82.105% | +1.5 |
| Chaos + Phoenix | 15,710 | 3,418 | 20 | 82.097% | 0 |
| Repeat Race | 15,675 | 3,464 | 9 | 81.886% | −40.5 |
| Card selection | 15,763 | 3,365 | 20 | 82.374% | +53 |
| Card selection plus one-chip adjustment | 15,763 | 3,370 | 15 | 82.361% | +50.5 |

## Decision rule

For 16,222 substitutions the opponent had a consistent opening in at least three prior games. The profile considered up to ten games resolved more than a day before the earliest available current timestamp, excluding the current seed. A simulated rival used that opening and followed Integer Dealer thereafter on the replacement player's public history. Without a profile, the trial used Chaos + Phoenix.

On dealer rounds 5, 9 and 13 with at least 15 chips, the policy compared balances plus one. With a predicted lead of at least 1.5 to 1, it maximized payout correlation with the predicted rival call. With a deficit of the same magnitude, it minimized correlation. It retained the original stake and exact payout distribution. The separate one-chip variant also considered a small stake change near parity on matching calls.

## Robustness

Card selection changed 755 final scores, gained 126 points and gave up 73. The paired lift was 0.277 percentage points with an approximate 95% margin of 0.151 points, grouping both substitutions by match. Repeated opponents and prior exploration of the archive add uncertainty. Geometric mean final chips plus one fell 0.28%.

| Subset | Substitutions | Net points |
| --- | ---: | ---: |
| Replaced challenger | 9,576 | +25 |
| Replaced defender | 9,572 | +28 |
| Season 0 | 6,007 | +12 |
| Season 1 | 13,141 | +41 |
| Both substitutions eligible | 18,962 | +53 |
| Matches excluding Blackstag | 17,906 | +53 |
| Blackstag's original seat | 593 | −2 |
| Match IDs 10000 and above | 1,746 | +1 |

The subsets overlap. ReviewForge contributed 19 net points and Korakira-Player contributed nine. Removing both leaves 25. On Blackstag's own seats the two records were 442/148/3 for card selection and 444/146/3 for Chaos + Phoenix. Integer Dealer, Chaos + Phoenix and Repeat Race reproduced every prior final balance for those 593 substitutions.

## Reproduction

Run from the merged research checkout with the field archive available. The scripts use six worker threads. Archive counts depend on the available files.

```sh
node analysis/field-seat-trial.mjs data/field > seat-results.json
node analysis/field-seat-summary.mjs seat-results.json > seat-summary.json
```
