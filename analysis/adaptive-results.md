# Adaptive Phoenix and competing for rank

**Keep the current default.** In the recorded Season 1 games, raw chip count before round 9 was a better warning of trouble than a low percentile against 24 virtual players. The most promising new idea used those players to compare the possible outcomes of a bet. That approach beat several simulated rivals but has yet to demonstrate a reliable gain on the ladder.

## Key results

- The fixed Chaos + Phoenix rule scored **241 wins, 111 losses and 3 ties**. The original Adaptive Phoenix scored **229/123/3**. Calibrating the thresholds and broadening the group improved that to **233/119/3**.
- The **double-check** rule required both a small stack and a below-midpoint rank. It matched all 355 recorded results of the fixed policy, changed only two final balances and gained three and six wins on the two simulation batches. Its changes were too infrequent to draw a strong conclusion.
- **Race**, the one-turn rank optimizer, gained 80 wins in the first 2,048 synthetic games and 38 in a fresh 2,048. It lost one net win on the archive. The first synthetic batch included 512 games against Bridge Nine, which accounted for 47 of the 80 net extra wins.
- **Repeat Race** applied the optimizer on rounds 5, 9 and 13. It won 1,402 of 2,048 new simulated matchups against 1,293 for the fixed policy. Of the 109 net new wins, 100 came from four rivals (23 against Bridge Nine, 28 against Integer Player, 32 against the alternate opener and 17 against the five-chip predecessor). Against the recorded opponents it converted 25 non-wins into wins and gave back 24, ending at 242/112/1. With ties valued at half, it earned exactly the same points as the fixed rule while reducing geometric chip growth by 11.08%. In the older 239-game cohort, it trailed the fixed rule 196 wins to 203.

## How the reference group works

A fresh [reference panel](reference-panel.mjs) starts at 250 chips for each deal. Sixteen players each choose a different exact opening card and then follow Integer Dealer. Eight more use the five-chip predecessor, Joint Kelly, Bridge Dealer, Dealer Cover, Drawdown Kelly, Half Risk, and two Integer Dealer stake multipliers (0.8 and 1.2). A reference below five chips stops participating in the betting but retains its final balance in the rankings. Reference hands use the same seat schedule as Blackstag.

Each hand settles only once Blackstag sees the draw. Player actions use the dealer call at Blackstag's table. Neither the rival's identity nor its moves, balance, final score, private table or any future cards enter the policy. A rank is the fraction of the panel strictly below our balance plus half the fraction tied. A high score indicates a lead over these models. It does not give the probability of leading the actual rival.

The [decision rules](adaptive-policies.mjs) keep the integer player unchanged. Unless stated otherwise, only the round 9 dealer action can change. Experimental actions require at least 15 chips on four-seat tables. A switch changes to an exact card with identical payout frequencies and maximal disagreement on which cards pay. A raise takes the larger of the control stake and 65% of the current stack, rounded down, leaving at least five on a possible miss. The surge threshold is 80%. Protection cuts a risky stake by one quarter.

- **integer** is Integer Dealer. **fixed** is the previously tested Chaos + Phoenix, which switches and raises from 15 to 200 chips.
- **adaptive** switches and raises at or below the 20th percentile, surges in the bottom 5%, protects at or above the 80th percentile and otherwise retains Integer Dealer. **rescue** and **protect** isolate the two tails. **switch-only** changes just the card in the lower tail. **all-turns** applies the complete adaptive rule on rounds 5, 9 and 13.
- **below-median** switches and raises at a rank below 50%. **double-check** also requires 200 chips or fewer. **gap** requires a balance below 75% of the panel median.
- **race** compares each possible dealer zone and the original stake, adjacent legal stakes and stakes scaled by 0.75, 0.90, 1.10 and 1.25. It scores all possible next cards against every panel member's current dealer choice. It requires an improvement of at least one percentage point in expected next rank and allows at most 0.01 units of expected log growth loss on that turn. **podium** maximizes the chance of reaching the top fifth instead.
- **calibrated** uses empirical cutoffs from 512 separate simulated openings. The observed 5th, 20th and 80th percentiles were 22.9%, 37.5% and 66.7% in the original panel. **wide-adaptive** uses 72 references with thresholds of 26.4%, 31.9% and 73.6%. This panel crosses 16 opening zones with four dealer stake multipliers (0.60, 0.85, 1.15 and 1.40), then adds the eight styles. **wide-race** runs the rank optimizer against that panel.
- **hybrid** uses fixed recovery at or below 200 and race above it. **early-race** moves the optimizer to round 5, **late-race** to 13, and **repeat-race** uses all three dealer turns.

## Why the first thresholds failed

Only one eligible Season 1 deal put Blackstag at or below the 20th percentile on round 9. The majority of references followed similar paths, and many opening choices yielded identical payouts. None of the first 2,048 simulated games triggered the bottom-20% action. That left most of the adaptive changes concentrated on protecting leads.

In match 10243 Blackstag had 417 chips against a panel median of 442. A shortfall of just 25 chips put it at the 18.75th percentile. The fixed policy kept 213 on yellow man. Adaptive Phoenix switched to yellow ox and wagered 271. Green man paid the original call a partial hit. The two balances after the turn were 843 and 146. They finished at 2,761,099 and 502,755 respectively against an opponent score of 885,775. The switch was equally priced before the draw. This example illustrates how strongly tied reference balances can influence decisions.

Of 59 historical games at or below 200 chips, 46 were actually behind the rival at the end of round 8. Of 184 games below the panel midpoint, only 92 were behind. These are retrospective checks. The agent never sees those rival balances.


## Measuring predictive value

We paired every Integer Dealer win with every loss, omitting ties. Each cell shows the chance that the metric at the start of round 9 ranked the winning game higher. Equal values earn half credit. A value of 50% is chance. This compares predictiveness across games. It does not mean a given game has that probability of winning.

| Sample | Chips | 24-player rank | Chips / panel median | 72-player rank |
|---|---:|---:|---:|---:|
| Season 1 | 61.7% | 60.2% | 58.8% | 59.1% |
| Latest 119 | 53.8% | 53.9% | 53.3% | 53.1% |
| Season 0 | 72.6% | 62.7% | 59.7% | 59.9% |
| First synthetic batch | 58.2% | 57.2% | 56.5% | — |
| Second synthetic batch | 57.9% | 61.1% | 61.8% | 60.2% |

## First study

| Policy | Season 1 W/L/T | Season 1 gained/lost | Last 119 wins | Synthetic W/L/T | Synthetic points change (pp) | Synthetic chip growth |
|---|---:|---:|---:|---:|---:|---:|
| integer | 231/121/3 | 1/11 | 71 | 1287/702/59 | -0.05 ± 0.94 | +1.75% |
| fixed | 241/111/3 | 0/0 | 73 | 1298/711/39 | 0.00 ± 0.00 | 0.00% |
| adaptive | 229/123/3 | 1/13 | 70 | 1274/717/57 | -0.73 ± 1.14 | +1.62% |
| rescue | 230/122/3 | 1/12 | 70 | 1287/702/59 | -0.05 ± 0.94 | +1.75% |
| protect | 230/122/3 | 1/12 | 71 | 1274/717/57 | -0.73 ± 1.14 | +1.62% |
| below-median | 239/115/1 | 12/14 | 75 | 1279/737/32 | -1.10 ± 1.26 | -0.90% |
| double-check | 241/111/3 | 0/0 | 73 | 1301/705/42 | +0.22 ± 0.28 | +0.39% |
| gap | 231/121/3 | 1/11 | 71 | 1287/702/59 | -0.05 ± 0.94 | +1.76% |
| all-turns | 229/123/3 | 2/14 | 70 | 1250/741/57 | -1.90 ± 1.18 | +1.20% |
| switch-only | 230/122/3 | 1/12 | 70 | 1287/702/59 | -0.05 ± 0.94 | +1.75% |
| race | 240/115/0 | 14/15 | 73 | 1378/643/27 | +3.61 ± 1.56 | +1.21% |
| podium | 241/114/0 | 12/12 | 71 | 1312/703/33 | +0.54 ± 1.42 | +2.41% |

## Follow-up study

| Policy | Season 1 W/L/T | Season 1 gained/lost | Last 119 wins | Synthetic W/L/T | Synthetic points change (pp) | Synthetic chip growth |
|---|---:|---:|---:|---:|---:|---:|
| integer | 231/121/3 | 1/11 | 71 | 1288/724/36 | 0.00 ± 0.90 | +3.34% |
| fixed | 241/111/3 | 0/0 | 73 | 1293/729/26 | 0.00 ± 0.00 | 0.00% |
| adaptive | 229/123/3 | 1/13 | 70 | 1271/741/36 | -0.83 ± 1.07 | +3.10% |
| race | 240/115/0 | 14/15 | 73 | 1331/691/26 | +1.86 ± 1.44 | +1.46% |
| double-check | 241/111/3 | 0/0 | 73 | 1299/722/27 | +0.32 ± 0.31 | +0.87% |
| calibrated | 232/121/2 | 8/17 | 72 | 1235/793/20 | -2.98 ± 1.58 | -2.25% |
| wide-adaptive | 233/119/3 | 5/13 | 71 | 1232/795/21 | -3.10 ± 1.38 | -1.84% |
| wide-race | 234/121/0 | 17/24 | 68 | 1288/740/20 | -0.39 ± 1.78 | +0.93% |
| hybrid | 240/115/0 | 13/14 | 73 | 1319/709/20 | +1.12 ± 1.30 | -0.40% |
| early-race | 234/121/0 | 16/23 | 72 | 1317/709/22 | +1.07 ± 1.74 | +3.49% |
| late-race | 233/120/2 | 9/17 | 71 | 1342/689/17 | +2.17 ± 1.47 | +1.81% |
| repeat-race | 242/112/1 | 25/24 | 76 | 1402/633/13 | +5.00 ± 1.88 | +2.29% |

Gained/lost measures changes into or out of a win relative to fixed, including transitions through ties. Synthetic point changes count ties as half. The approximate 95% margin is 1.96 standard errors of paired point differences in percentage points. It describes variation across simulated deals only. It cannot account for selecting strategies, the composition of the field or errors in the house model. Growth compares geometric means of final chips plus one.

### Second simulation by rival

| Rival | Fixed W/L/T | Adaptive W/L/T | Race W/L/T | Repeat Race W/L/T |
|---|---:|---:|---:|---:|
| bridge9 | 156/100/0 | 150/106/0 | 168/88/0 | 179/77/0 |
| integerPlayer | 144/89/23 | 128/100/28 | 157/84/15 | 172/78/6 |
| finish | 159/97/0 | 160/96/0 | 157/98/1 | 164/92/0 |
| utility | 194/62/0 | 191/65/0 | 188/68/0 | 198/58/0 |
| alternate | 122/131/3 | 125/123/8 | 135/111/10 | 154/95/7 |
| fiveChip | 161/95/0 | 151/105/0 | 166/90/0 | 178/78/0 |
| halfRisk | 193/63/0 | 197/59/0 | 196/60/0 | 188/68/0 |
| logDealer | 164/92/0 | 169/87/0 | 164/92/0 | 169/87/0 |

Each of the eight opponents played 256 distinct deals, shared across all candidates. The alternate opener starts with 101 chips on green eagle, then follows Integer Dealer. Some rivals share code or rules with panel members, particularly the five-chip, half-risk, bridge and Kelly families. A synthetic performance gain does not establish a live advantage.

## Data and verification

The study used 355 common games from 359 verified Season 1 replays through match 12070. We excluded 4303, 4401, 7182 and 10537 because changing the stack invalidated a recorded dealer rotation. The separate Season 0 check retained 239 of 294 verified games. The same archive has been studied repeatedly. The recent subset is the last third of eligible Season 1 games and overlaps the full sample.

The two synthetic batches use independent seed prefixes and [modeled house calls](house-schedule.mjs) generated independently from the deal order using only previously drawn cards. The first used four opponents and the second used eight. No opponent identity or information from the other table enters a policy. The calibration batch has separate seeds. The 512 calibration games determine thresholds only.

From the project root, run the following commands. The calibration command prints the contents of [panel-cuts.mjs](panel-cuts.mjs).

```sh
node --test test/*.test.mjs
node analysis/calibrate-panel.mjs 512
node analysis/adaptive-bench.mjs data/field 2048 > adaptive.json
node analysis/adaptive-bench.mjs data/field 2048 0 --validation > validation.json
```

To keep the next test independent, leave the rules fixed and score only new four-seat Blackstag games after the archive grows.

```sh
node analysis/adaptive-bench.mjs data/field 0 12070 --validation > forward.json
```

Compare one-turn Race and Repeat Race with both Integer Dealer and fixed Chaos + Phoenix. Check opponent concentration, points with half credit for ties, low-end scores and the number of excluded deals before changing the live agent.
