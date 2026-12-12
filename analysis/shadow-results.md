# Predicting a rival from previous games

**Keep Chaos + Phoenix as the research benchmark and Integer Dealer as the live default.** Copying the rival's favorite opening and protecting an estimated lead in round 9 earned three more wins than Chaos + Phoenix. The net gain disappears if we remove ReviewForge. A late bet based on a guessed rival balance was usually a poor trade.

## The strongest and strangest results

- **Copy and protect** finished 244/108/3 against Chaos + Phoenix's 241/111/3. It gained nine wins and gave up six. The paired change counting ties as half a point was +0.85 percentage points, with an approximate 95% interval from −1.29 to +2.98. This is an exploratory sample. The interval assumes independent deals and ignores candidate selection and repeated opponents.
- **The opening prediction was accurate.** Of 355 games, 262 had a sufficiently consistent previous opening. The zone was right 261 times. In 186 of the 262 games the actual opener was already blue lion, which is also Blackstag's normal opening. Copying alone changed only 31 final scores.
- **Protecting a lead mattered once.** In match 7397 the agent had 96 chips and estimated 85 for the rival. It kept the normal dealer play instead of using Chaos + Phoenix. It finished at 3,465,924 instead of 1,050,159 against 3,224,287. The rival actually held 91 chips. This game supplied the entire gain of copy-read over copy-open. The earlier replay study had already identified this game as a loss for Chaos + Phoenix.
- **Hail Mary** shifted chips on the penultimate round when the model said Blackstag was behind. It rescued three wins and lost eleven. Paired geometric chip growth fell 12%. Even a favorable payout on the last two cards is little help when the estimate of who needs to catch up is wrong.
- **Copy and duel** earned a large advantage against an exact simulated clone with a different opener. It finished 296/96/120 compared with 158/161/193 for Chaos + Phoenix, an improvement of 19.8 percentage points with half credit for ties. Against recorded opponents it lost one net win and over 8% of geometric growth. A strong result against a known clone does not establish a general advantage.

## Recorded games

We kept the 355 common Season 1 games through match 12070. Games 4303, 4401, 7182 and 10537 failed the dealer rotation check. The last 119 games overlap the full sample. This same archive has been explored repeatedly. The first eight challengers were measured before adding the last five. No strategy was deployed.

| Strategy | W/L/T | Latest 119 W/L/T | Wins gained/lost | Different final chips | Geometric change |
|---|---:|---:|---:|---:|---:|
| control | 231/121/3 | 71/45/3 | 1/11 | 29 | -5.00% |
| chaos-phoenix | 241/111/3 | 73/43/3 | 0/0 | 0 | 0.00% |
| read-nine | 242/110/3 | 73/43/3 | 1/0 | 1 | +0.34% |
| copy-open | 243/109/3 | 74/42/3 | 8/6 | 31 | -0.19% |
| tie-thirteen | 239/113/3 | 68/48/3 | 5/7 | 30 | -1.26% |
| duel-thirteen | 237/117/1 | 70/48/1 | 16/20 | 194 | -2.43% |
| duel-seventeen | 236/116/3 | 71/45/3 | 5/10 | 33 | -3.69% |
| last-split | 238/114/3 | 71/45/3 | 0/3 | 42 | -0.24% |
| hail-mary | 233/119/3 | 68/48/3 | 3/11 | 44 | -12.00% |
| relay | 238/116/1 | 70/48/1 | 17/20 | 202 | -7.54% |
| copy-read | 244/108/3 | 74/42/3 | 9/6 | 32 | +0.15% |
| penny | 243/109/3 | 74/42/3 | 10/8 | 126 | -0.27% |
| copy-duel | 240/114/1 | 70/48/1 | 24/25 | 222 | -8.19% |
| gated-relay | 241/112/2 | 72/45/2 | 4/4 | 42 | -0.98% |
| gated-copy | 243/110/2 | 73/44/2 | 10/8 | 52 | -0.97% |

All changes use Chaos + Phoenix as the reference. A win gained includes a former tie, and a win lost includes a new tie. Geometric change uses the geometric mean of paired ratios after adding one chip to each score. A few very large swings can dominate the chip metric. The latest 74 games showed 45/26/3 for copy-read, 44/27/3 for Chaos + Phoenix and 42/29/3 for Integer Dealer.

## What the model knew

Take the last ten known games against that opponent resolved more than 24 hours before the earliest available play or resolution timestamp. Exclude the same deal. Require at least three examples and at least two thirds sharing one opening zone. Model the opening stake with the upper median for that zone. Otherwise assume Integer Dealer's normal opening. Use the same player and dealer rules as Integer Dealer afterward. Advance the estimated balance using only already-revealed cards and the house calls visible at Blackstag's table. The two tables can diverge. Current rival moves and balances enter evaluation only after replay.

| Entering round | Rival stack within 10% | Correct ahead/close/behind group | Within 10% on gated games |
|---|---:|---:|---:|
| 9 | 163/355 | 188/355 | 54/67 |
| 13 | 131/355 | 177/355 | 45/67 |
| 17 | 111/355 | 163/355 | 40/67 |
| 18 | 93/355 | 149/355 | 36/67 |

The lead groups compare Chaos + Phoenix's stack with the rival's stack, with a 10% band for close games. The gate checks up to five earlier rival tables using the proposed opening and requires pre-round-13 balance estimates within 10% at least two thirds of the time, with at least three tables. Only 67 games qualified. Even there, gated-relay merely exchanged four wins for four losses.

## Decision rules

All experiments start from Chaos + Phoenix unless stated otherwise. See [policy code](shadow-policies.mjs) for the decision windows and exact thresholds.

- **control** uses Integer Dealer throughout.
- **read-nine** skips the aggressive round 9 change when Blackstag has over 110% of the forecast stack.
- **copy-open** copies the predicted opening zone when available while retaining Blackstag's stake. **copy-read** adds read-nine. **penny** tries one chip above the predicted stake when that stays within 10% of the usual amount.
- **tie-thirteen** chooses only among round 13 calls with the same full payout distribution. **duel-thirteen** and **duel-seventeen** consider other dealer calls and nearby stakes at the specified turn. They try to get ahead of the forecast while limiting expected log growth loss to 0.025.
- **last-split** considers moving chips between two exact or Wild bets on round 18, limiting expected log growth loss to 0.04. **hail-mary** removes that cap when more than 10% behind the forecast. Both keep legal minimum bets.
- **relay** combines both unrestricted-zone dealer duels with the capped last split. **copy-duel** adds the predicted opener. **gated-relay** and **gated-copy** enable the corresponding strategy only when the historical accuracy test passes.

## Synthetic stress test

We used 2,048 new deals, equally divided among four scenarios. Each table used the same sampled calls across all strategies. Five-chip and Joint Kelly used the default forecast. Red eagle is an Integer Dealer clone opening red eagle with an accurate profile. The stale scenario retained that profile after a simulated switch to the ordinary blue lion strategy. Both clone scenarios assumed a previously trusted profile. This is a deliberately clone-heavy stress test. It does not estimate the makeup of the live field.

| Policy | Five-chip | Joint Kelly | Red eagle | Stale profile |
|---|---:|---:|---:|---:|
| control | 330/182/0 | 306/206/0 | 138/157/217 | 0/0/512 |
| chaos-phoenix | 329/183/0 | 309/203/0 | 158/161/193 | 37/29/446 |
| read-nine | 329/183/0 | 309/203/0 | 159/160/193 | 35/28/449 |
| copy-open | 329/183/0 | 309/203/0 | 34/30/448 | 149/141/222 |
| tie-thirteen | 336/176/0 | 310/202/0 | 171/148/193 | 51/44/417 |
| duel-thirteen | 324/188/0 | 309/203/0 | 270/188/54 | 192/87/233 |
| duel-seventeen | 331/181/0 | 311/201/0 | 178/157/177 | 70/46/396 |
| last-split | 330/182/0 | 309/203/0 | 158/161/193 | 37/29/446 |
| hail-mary | 331/181/0 | 309/203/0 | 159/160/193 | 67/64/381 |
| relay | 343/169/0 | 315/197/0 | 287/176/49 | 210/91/211 |
| copy-read | 329/183/0 | 309/203/0 | 34/30/448 | 149/141/222 |
| penny | 329/183/0 | 309/203/0 | 188/75/249 | 243/167/102 |
| copy-duel | 343/169/0 | 315/197/0 | 296/96/120 | 287/183/42 |
| gated-relay | 329/183/0 | 309/203/0 | 287/176/49 | 210/91/211 |
| gated-copy | 329/183/0 | 309/203/0 | 296/96/120 | 287/183/42 |

Each cell gives wins/losses/ties on 512 deals. For example, copy-read produced 448 ties in the red-eagle scenario, so comparing raw wins alone would be misleading.

## Reproduce

```sh
node --test test/*.test.mjs
node analysis/shadow-bench.mjs data/field 2048 > shadow.json
```

The JSON includes the common cohort, win changes by rival ID for copy-read, forecast accuracy, exclusions and paired scores. For a forward check after more data arrives, keep the older replays in place for profile building and run the following command.

```sh
node analysis/shadow-bench.mjs data/field 0 12070 > shadow-forward.json
```

Only newer match IDs enter that comparison. Inspect the results both with and without ReviewForge. An empty newer cohort raises an error rather than reporting an empty win rate.
