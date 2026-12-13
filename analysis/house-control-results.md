# Shared dealer calls and opponent forecasts

Use shared house zones as the primary four-seat ladder simulation. Keep Chaos + Phoenix as the research benchmark. The opponent forecast recognized large gaps, but the tested stake changes cost one match point.

## Observed house behavior

The local archive contained 9,733 paired four-seat games with the same complete deck and matching house lineups. All 135,313 comparable house turns matched on the called zone. Of these games, 9,543 had identical dealer rotations and 8,037 also matched every house stake. Each of the 190 first rotation splits coincided with exactly one seat-zero player below five chips.

Looking at the challenger side of comparable turns, Sage called zero previously drawn exact cards, Penny called 3,602 and Iris called 2,790. The current 15% unrestricted draw model for Penny and Iris predicts 3,577 and 2,747 respectively. All three reserved wild for states with only wilds left. This supports the simulator's pool choices. It leaves the underlying randomness and wager sizing unresolved.

## Controlled simulation

Each of 1,024 fresh decks faced one rival per roster. The familiar roster used the eight previous validation strategies. The second used Lookahead, Joint Kelly, Conviction 2 and Dealer Cover. Each pair kept Blackstag's score, rival policy and deck fixed. The rival either saw the same house zones or drew independently from the same model. Both tables rotated regularly. The rates count a tie as half a win.

| Strategy | Familiar shared | Familiar independent | Second shared | Second independent |
| --- | ---: | ---: | ---: | ---: |
| Chaos + Phoenix | 62.70% | 59.81% | 63.87% | 62.89% |
| Integer Dealer | 62.89% | 60.21% | 64.65% | 63.38% |
| Repeat Race | 68.12% | 62.50% | 63.67% | 62.30% |
| Four-draw finalist shortened to one draw | 67.97% | 62.21% | 64.36% | 62.79% |

Sharing calls increased Repeat Race's advantage over Chaos + Phoenix by 2.73 percentage points on the familiar field and 0.39 on the second. Approximate paired 95% margins were 2.02 and 1.15 points. For the shortened finalist the changes were 2.88 ± 2.04 and 0.59 ± 1.18 points. These margins reflect deal variation within each fixed roster.

## Opponent forecasts

The archive supplied 354 verified Season 1 Blackstag games with regular rotation through match 12070. Four games with irregular rotations were excluded. Each forecast used our table's calls as they appeared and optional opening profiles from Season 1 games resolved at least a day before the earliest available current game timestamp. There were 185 usable profiles. The fitted forecast picked the closest of five strategy models at each checkpoint by mean absolute log error over the last three to five eligible prior games, defaulting to Integer Dealer.

| Forecast within 10% of actual rival balance | Before 9 | Before 13 | Before 17 | Final |
| --- | ---: | ---: | ---: | ---: |
| Median of five independent house simulations | 134 | 92 | 83 | 68 |
| Shared calls, Integer Dealer | 169 | 128 | 114 | 84 |
| Shared calls, fitted strategy | 176 | 125 | 113 | 101 |

At round 9 the fitted model identified the leader in 68.3% of decisive recorded positions, counting predicted ties as half. At a predicted balance ratio of at least 1.5 in either direction using chips plus one, it got 64 of 70 decisive positions right. By round 17 that fell to 67 of 93.

Replaying Chaos + Phoenix changes our own balance. Its round-9 forecasts flagged 17 leads and 24 deficits, with 17 and 21 correct respectively. On risky calls with at least 15 chips, the trial cut a predicted leader's stake by 25% or raised a trailer's stake to at least 65% while retaining five chips. Other turns followed Chaos + Phoenix. Protection tied the control at 13 points and recovery dropped from 13 to 12. Overall the trial scored 241.5 versus 242.5. This archive has been used repeatedly for exploration.

## Reproduction on the merged research code

```sh
node analysis/house-pair-audit.mjs data/field
node analysis/house-control.mjs 1024
node analysis/house-shadow-check.mjs data/field
```

Archive totals vary with the replay directory. The simulation uses fixed seed names and requires no replay files.
