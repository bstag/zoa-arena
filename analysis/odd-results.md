# Twenty unusual opening and mid-game policies

**Keep Integer Dealer as the default.** The most interesting follow-up is a single change to round 9 when short on chips. It turned four losses into wins in the archive, but reduced the lower end of scores. Four favorable flips across twenty exploratory policies are weak evidence. Retest on future games before any promotion.

## What the current engine already does

[Integer Dealer](../variants/integer-dealer.mjs) inherits the one-chip dealer optimizer, compares calls including already-drawn intersections, and can increase a wager slightly when a majority of cards pay. [Integer Player](../variants/integer-player.mjs) prices overlapping bets together and protects minimum balances. The [mid-press](../variants/mid-press.mjs) experiment scales all lines together, which does little when the original portfolio already uses the entire stack. This study isolates the timing of risk, the impact of minimum bets, and reallocations within a fixed budget. No live settings change.

## What to carry forward

- **The timing of a recovery bet matters.** The 65% round 5 rule gained 16 wins and lost 12. Moving it to round 9 alone gained four and lost none. Only 21 final scores changed in that second test. The 10th percentile fell from 713,262 to 593,021. The smaller increase in `braked-chase` gained seven wins and lost three, with a 10th percentile of 626,142. Those are the two candidates to monitor.
- **Tiny edges often stay tiny.** `both-chips` beat the control's chip count on 231 deals and trailed on 105, yet gained and lost seven wins apiece. A slight lead over a similar strategy rarely changes the outcome against an opponent with a very different score.
- **A minimum wager creates sharp changes.** In match 6783, the extra dealer chip on rounds 1 and 5 contributed to a 14-chip stack entering round 12. The control had 16, enough for three five-chip lines. It finished at 1,474,506 while the adjusted policy finished at 372,438, just 726 below the opponent. In match 11972 the same adjustment helped. The altered stack changed the round 10 portfolio and the final score rose from 181,742 to 762,663. Both won that game.
- **Insurance has a cost.** Holding back 50 chips on round 9 when feasible raised the synthetic 10th percentile from 402,567 to 521,026 (+29.4%). The same rule gave up eight historical wins while gaining three. The real 10th percentile was unchanged. A useful next experiment would price the minimum cost of a particular upcoming cover instead of reserving a fixed amount.
- **The opening is expensive to distort.** Opening Wild, betting only five, and risking 165 each cost at least 22 wins. Merely changing the opening card to red eagle had a strong later split but trailed the control on synthetic growth. All 16 exact cards start with the same payoff frequencies.

### Four round 9 reversals

All four resulted from partial hits. The strategy knew only the current stack and public game state when it decided. It kept the original dealer zone.

| Match | Starting chips | Stake change | Control final | Opponent | Candidate final |
|---|---:|---:|---:|---:|---:|
| 5184 | 77 | 48 → 50 | 3,138,498 | 3,139,950 | 3,326,169 |
| 6169 | 114 | 42 → 74 | 1,778,821 | 2,054,349 | 2,365,792 |
| 9844 | 93 | 47 → 60 | 808,522 | 818,565 | 874,467 |
| 12055 | 66 | 32 → 42 | 772,948 | 790,614 | 893,948 |

## Paired results

The 359 verified Season 1 games through match 12070 yielded 355 shared comparisons. We removed matches 4303, 4401, 7182 and 10537 because the simulated stack would have changed dealer rotation. All candidates used the same recorded house calls, decks and opponent scores. No decisions used future cards, opponent final scores or inferred deck order.

W/L/T compares each policy with the recorded opponent. Wins gained/lost counts changes into or out of a win versus the control. Higher/lower compares final chips with the control. The later batch is the last third by resolution time before exclusions, leaving 119 games, with 236 earlier. The first 12 experiments preceded the eight follow-ups. Both batches were inspected during exploration. They cannot independently validate the follow-ups.

| Policy | W/L/T | Wins gained/lost | Later W/L/T | Higher/lower | 10th percentile | Paired growth |
|---|---:|---:|---:|---:|---:|---:|
| control | 231/121/3 | 0/0 | 71/45/3 | 0/0 | 713,262 | 0.00% |
| wild-open | 209/146/0 | 33/55 | 70/49/0 | 167/186 | 604,879 | -15.90% |
| five-open | 207/148/0 | 36/60 | 67/52/0 | 167/186 | 567,006 | -16.40% |
| big-open | 207/148/0 | 26/50 | 61/58/0 | 188/166 | 429,308 | -14.04% |
| red-eagle | 230/125/0 | 28/29 | 77/42/0 | 96/78 | 593,021 | +5.12% |
| switch-ties | 231/121/3 | 20/20 | 67/49/3 | 39/50 | 593,021 | -4.37% |
| chase-loss | 235/119/1 | 16/12 | 71/47/1 | 121/43 | 535,788 | -0.80% |
| majority-chip | 233/121/1 | 4/2 | 72/46/1 | 216/32 | 713,262 | -0.38% |
| sit-eight | 213/142/0 | 15/33 | 61/58/0 | 123/181 | 642,873 | -4.01% |
| no-fliers | 220/132/3 | 6/17 | 66/50/3 | 76/83 | 620,972 | -2.16% |
| wild-probe | 225/129/1 | 7/13 | 68/50/1 | 29/79 | 658,845 | -0.89% |
| cash-chip | 229/123/3 | 0/2 | 70/46/3 | 111/96 | 713,262 | -0.23% |
| spread-chip | 232/121/2 | 6/5 | 71/46/2 | 226/95 | 665,346 | -0.17% |
| reserve-25 | 231/121/3 | 0/0 | 71/45/3 | 1/8 | 713,262 | +0.25% |
| reserve-50 | 226/126/3 | 3/8 | 69/47/3 | 17/29 | 713,262 | +2.06% |
| chase-five | 235/119/1 | 16/12 | 71/47/1 | 121/42 | 535,788 | -0.48% |
| chase-nine | 235/117/3 | 4/0 | 73/43/3 | 11/10 | 593,021 | -1.83% |
| majority-open | 233/119/3 | 4/2 | 71/45/3 | 109/53 | 718,740 | +0.21% |
| majority-mid | 232/122/1 | 3/2 | 71/47/1 | 207/33 | 713,262 | -0.48% |
| both-chips | 231/120/4 | 7/7 | 70/47/2 | 231/105 | 674,058 | -0.56% |
| braked-chase | 235/119/1 | 7/3 | 72/46/1 | 121/35 | 626,142 | -0.19% |

Paired growth is the geometric mean ratio of final scores after adding one chip to each score, expressed as a percentage change. Ties in chip comparisons are omitted. Every policy finished with at least five chips on these shared games.

## Synthetic check

512 deterministic, four-seat shuffles use identical house calls across policies. Seat 1 samples a remaining ordinary card uniformly. Seats 2 and 3 sample all 16 exact zones 15% of the time and remaining ordinary cards otherwise. They call Wild when no ordinary cards remain. This approximation comes from earlier replay frequencies. House stakes are fixed at five and seats rotate without modeling house bankrolls. This measures sensitivity to fresh deals, with no historical opponent to beat.

| Policy | Higher/lower | 10th percentile | Paired growth |
|---|---:|---:|---:|
| control | 0/0 | 402,567 | 0.00% |
| wild-open | 228/284 | 318,593 | -19.76% |
| five-open | 230/281 | 344,124 | -17.29% |
| big-open | 280/226 | 289,674 | -11.89% |
| red-eagle | 126/152 | 305,976 | -8.92% |
| switch-ties | 53/72 | 353,441 | -10.39% |
| chase-loss | 156/70 | 329,670 | -3.73% |
| majority-chip | 321/40 | 394,218 | -0.23% |
| sit-eight | 179/274 | 394,218 | -5.33% |
| no-fliers | 143/120 | 411,279 | -1.09% |
| wild-probe | 24/113 | 407,286 | -1.36% |
| cash-chip | 186/123 | 402,567 | -0.01% |
| spread-chip | 319/130 | 402,567 | -0.03% |
| reserve-25 | 4/18 | 445,159 | +0.20% |
| reserve-50 | 20/59 | 521,026 | +2.12% |
| chase-five | 155/69 | 343,398 | -3.04% |
| chase-nine | 26/13 | 354,772 | -1.36% |
| majority-open | 170/82 | 402,567 | -0.32% |
| majority-mid | 292/40 | 394,218 | -0.61% |
| both-chips | 334/132 | 394,218 | -0.37% |
| braked-chase | 173/54 | 355,377 | -0.87% |

## Policies

| Name | Decision rule |
|---|---|
| control | Integer Dealer, including the existing dealer stake increase and player reserves. |
| wild-open | Call Wild for 18 chips on the opening deal. |
| five-open | Risk only the five-chip minimum on the opening call. |
| big-open | Risk 165 of the starting 250 chips on the opening call. |
| red-eagle | Keep the opening stake and switch blue lion to red eagle. The two calls have the same distribution before any draw. |
| switch-ties | At 250 chips or below, pick another exact call with identical payout frequencies on rounds 5, 9 and 13 when one exists. |
| chase-loss | On dealer rounds 5 and 9 with 15–200 chips, raise the stake to at least 65% of the stack, rounded down. |
| majority-chip | Through round 13, add one dealer chip when more than half of the remaining cards pay, subtract one when fewer pay. Respect the minimum stake and leave five chips after a possible miss. |
| sit-eight | Skip all optional player wagers through round 8. Keep mandatory deals. |
| no-fliers | Through round 10, skip a player portfolio that loses chips on more than half of the remaining cards. |
| wild-probe | On round 3, bet 10% on Wild if all three Wilds are still available, the stack is at least 50 and the control would pass. |
| cash-chip | On rounds 6–14, take one chip from the largest eligible exact-card bet and keep it as cash. |
| spread-chip | On rounds 6–14, take enough chips from one eligible exact-card bet to add one chip to each other line. |
| reserve-25 | On a risky round 9 deal above 25 chips, cap the stake to retain 25 when the minimum permits. |
| reserve-50 | Repeat with 50 chips, enough to place ten minimum bets. |
| chase-five | Apply the 65% rule on round 5 only. |
| chase-nine | Apply the 65% rule on round 9 only. |
| majority-open | Apply the one-chip dealer adjustment solely on round 1, moving the stake from 94 to 95. |
| majority-mid | Apply the one-chip dealer adjustment on dealer turns after the opener through round 13. |
| both-chips | Combine majority-chip with spread-chip. |
| braked-chase | On rounds 5 and 9 at 200 chips or less, add 10% of the uncommitted balance to the dealer stake only when more than half the remaining cards pay. Round down. |

The cash and spread adjustments preserve the reserve, retain at least 85% of control wealth in each possible next outcome and cap expected log-growth loss at 0.0005 per adjustment. All experimental decisions end after round 14. Later chip balances can still differ.

## Reproduce from the project root

```sh
node --test test/strategy.test.mjs test/runner.test.mjs test/odd-policies.test.mjs
node analysis/odd-bench.mjs data/field 512 > odd-results.json
node analysis/odd-bench.mjs data/field 0 chase-nine braked-chase > recovery.json
```

The JSON contains individual scores and reports for pairwise comparisons, the shared cohort, both time splits and synthetic games. Results will change as the archive grows. For future validation, freeze the two candidate rules now, log the control and candidates on newly settled games, and report both win reversals and lower-tail scores. Keep the production entry point unchanged during that check.
