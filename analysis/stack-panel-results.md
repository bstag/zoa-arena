# Five opponent stack estimates

Keep Integer Dealer as the known fallback. Test Adaptive Opening plus repeated Short-Stack Recovery in shadow first. Compare the four-vote option separately before adding any dealer change. No strategy was enabled or deployed.

The trial replays the same 19,596 compatible seats as the prior dealer forecast. It checks that both control scores and single-model intervention counts agree with the earlier run. Match outcomes stay fixed for the rival. The five estimates use adaptive history, an unweighted fit, the five most recent observations, an Integer Dealer reference and an adaptive dealer paired with Joint Kelly player decisions. Identical configurations share computation. Votes are correlated and cannot be interpreted as probabilities.

The primary model must propose an alternative with the same stake and identical distribution of dealer payouts while our stack is below 90% of its predicted rival stack. Four votes requires that at least four estimates including the primary forecast show that deficit. Same call also requires four models to recommend the same replacement zone. Distinct requires four votes representing at least three distinct predicted rival balances. No forecasts change the opening.

| Policy | Blackstag wins / 451 | Defense wins / 271 | Defensive blowouts | Latest 97 wins | Full field wins | Full field blowouts |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Integer Dealer | 292 | 171 | 59 | 61 | 16026 | 2142 |
| Adaptive + recovery | 307 | 186 | 43 | 66 | 16163 | 1952 |
| Single forecast | 310 | 189 | 42 | 64 | 16188 | 2056 |
| Four votes | 310 | 189 | 41 | 66 | 16148 | 2029 |
| Five votes | 308 | 188 | 43 | 65 | 16118 | 2007 |
| Same call | 309 | 189 | 41 | 65 | 16158 | 2021 |
| Distinct | 308 | 186 | 44 | 66 | 16138 | 1994 |

Of 267 Blackstag turns flagged by the primary deficit estimate, 192 were actually behind and 166 met the estimated deficit threshold. Four votes flagged 171 turns with 131 actually behind and 115 meeting the threshold. In 20 of those 171 all qualifying estimates were the same stack. These diagnostics cover eligible baseline turns before checking whether a legal improvement exists.

Four votes changed 48 Blackstag games, gaining seven wins and losing four. It changed seven of the newest 97, gaining one win and losing one. Its +3 points over adaptive recovery has an approximate match-clustered 95% margin of ±6.5. In the full archive it lost 15 wins and added 77 blowouts. This historical study reuses opponents and previously examined deals. Treat the comparisons as exploratory.

For a future test log the chosen policy and version, known rival ID, prior match IDs, forecast votes and proposed move before the draw. Score on newly completed paired deals against the default. Revert to the unmodified Integer Dealer configuration if live play shows invalid wagers or identity mismatches. No automated rollback or live monitoring is installed.

## Reproduce

Use the input files described in dealer-forecast-results.md and the matching opening-recovery.json. Use Node 22.

~~~sh
node analysis/dealer-forecast-trial.mjs short.json actions.json data/field --panel > panel-test.json
node analysis/dealer-forecast-summary.mjs panel-test.json
node analysis/stack-panel-check.mjs panel-test.json dealer-full.json opening-recovery.json
~~~
