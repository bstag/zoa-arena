# Dealer recovery and opening history

Keep Integer Dealer live. Test a history-based opening in shadow mode on future games, recording whether the opponent ID and earlier public games were actually available before submission. Freeze the rule before collecting more results.

## Opening rule

Use the three most recent eligible prior games for the same rival ID. With three observations and the same exact card called at least twice, use that card for round one at Integer Dealer's normal stake. Otherwise use Blue Lion. Subsequent play uses Integer Dealer. This does not require seeing the rival's current call.

| Sample | Seats | Baseline wins | History wins | Baseline blowouts | History blowouts |
| --- | ---: | ---: | ---: | ---: | ---: |
| All | 19598 | 16028 | 16146 | 2142 | 1926 |
| Blackstag Season 1 | 451 | 292 | 302 | 87 | 67 |
| Blackstag defense | 271 | 171 | 181 | 59 | 43 |
| Earlier Blackstag | 354 | 231 | 238 | 73 | 58 |
| Later Blackstag | 97 | 61 | 64 | 14 | 9 |
| Later other-player seats | 352 | 256 | 253 | 58 | 54 |

A blowout ends below 75% of rival chips. The history rule gained 14 defensive wins and lost four. Three opponents accounted for the entire net gain for Blackstag. One opponent accounted for 60 of 118 extra points in the full archive. Repeated opponents and two perspectives on some decks limit independence.

Through match 12084, require a lower match ID and a resolution at least two hours before the current resolution. This is a proxy for availability at opening time. For later games freeze profiles at the earlier archive boundary. With the earlier lag increased to 24 hours, defense reached 180 wins and 46 blowouts. Further restricting earlier history to games involving Blackstag gave 180 wins and 45 blowouts. The later field decline and exploratory choice of rule warrant prospective validation. No current rival action or score is used to select the opener.

## Diagnostics

For each of 59 baseline defensive blowouts, vary a single dealer call, stake or both on rounds 1, 5, 9, 13 and 17, then resume normal play. Exclude incompatible rotations. With hindsight, 58 had a winning alternative and 45 could be won through a different opening card at identical payout odds. This describes sensitivity, not attainable wins. Changing only stakes saved 25 with hindsight.

Among 16 fixed openers Red Ox won 299 of 451 and 182 of 271 defenses, but defensive blowouts rose to 69. Across 19,598 seats Blue Lion led by match points. Red Ox won 15,803 and produced 2,870 blowouts. Red Ox with midMicro reached 303 Blackstag wins but 113 blowouts and lost 225 points overall relative to baseline.

The checkpoint study used Season 0 median stacks of 300, 360, 698 and 4520 before rounds 5, 9, 13 and 17. For each possible dealer draw, project three more draws without replacement using 12 deterministic suffixes per distinct card, approximate house calls and fractional player stakes. The score balances next checkpoint probability and expected log growth, allowing at most 0.005 immediate expected log sacrifice. Replay settlement still uses recorded draws and legal integer bets. Changing both calls and stakes raised defensive blowouts to 69 and reduced wins to 166. Only intervening below the current median won 174 defenses with 64 blowouts.

## Reproduction

Use the older and newer seat results from [the consistency study](consistent-results.md) with the matching field archives. Each command accepts a second archive directory after data/field for separate later replays.

~~~sh
node analysis/dealer-counterfactual.mjs older.json newer.json data/field > counter.json
node analysis/checkpoint-trial.mjs older.json newer.json data/field > checkpoints.json
node analysis/checkpoint-summary.mjs checkpoints.json
node analysis/opening-recovery.mjs older.json newer.json data/field > openings.json
node analysis/opening-recovery-summary.mjs openings.json
node analysis/opening-history-trial.mjs openings.json data/field
node analysis/opening-history-trial.mjs openings.json data/field data/field 24 --direct
~~~

The opening history output reports wins, ties, blowouts, wins gained and wins lost. Its switch count refers to the separate Red Ox rule for non-Blue Lion tendencies. The mirror row requires agreement on a specific exact card.
