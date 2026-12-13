# Dealer forecasts and opening observer

Keep the Adaptive Opening + repeated short-stack recovery candidate unchanged for prospective testing. No live runner was restarted. The optional observer is integrated in this branch, disabled by default. See [runner handoff](runner-handoff.md).

## What the agent can infer

The replay model reconstructs a rival stack from previously revealed cards, our own observed house calls and the rival's earlier tendencies. It fits separate dealer and player policies with recent observations carrying more weight. It uses up to 32 earlier samples and a one-day lag for dealer modeling. Later profiles freeze at the old archive boundary. The existing opening comparison separately uses its earlier two-hour lag. Rival scores and actions enter evaluation only.

Among 1,632 modeled Blackstag dealer turns in rounds 5, 9, 13 and 17, the model predicted 1,457 exact rival zones (89.3%). Assuming the opponent picked our own zone got 1,328 (81.4%). Only 949 rival stacks (58.1%) were within 10%. When it estimated that we had less than 90% of their chips, we were actually behind on 192 of 267 turns. Missing profiles or exhausted predicted stacks are outside these accuracy counts.

## Paired replay

All changes preserve the original stake and the entire distribution of dealer payouts, including duplicate wilds. A race move maximizes a smooth score for drawing ahead of the projected opponent on the next card, requiring a 0.01 improvement. Strict requires at least eight prior matches and modeled dealer allocation error at most 0.05. Late means rounds 13 and 17. The deeper deficit variants were explored after the first results. Blowouts finish below 75% of the rival score.

| Rule | Field wins / 19,596 | Field blowouts | Blackstag wins / 451 | Blackstag blowouts | Defensive wins / 271 | Newer Blackstag wins / 97 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Baseline | 16163 | 1952 | 307 | 68 | 186 | 66 |
| Mirror projected payouts | 16162 | 1954 | 307 | 68 | 186 | 66 |
| Mirror with a 10% lead | 16163 | 1953 | 307 | 68 | 186 | 66 |
| Race | 16219 | 2323 | 301 | 98 | 182 | 62 |
| Race below 90% | 16188 | 2056 | 310 | 70 | 189 | 64 |
| Strict | 16238 | 2100 | 308 | 79 | 188 | 65 |
| Late | 16270 | 2075 | 304 | 85 | 182 | 61 |
| Race below 75% | 16187 | 1966 | 307 | 73 | 186 | 65 |
| Race below 50% | 16177 | 1935 | 305 | 70 | 185 | 66 |
| Late below 75% | 16204 | 1938 | 303 | 74 | 184 | 65 |
| Strict below 75% | 16183 | 1946 | 307 | 69 | 186 | 66 |

Race below 90% gained 11 Blackstag wins but lost eight. In the newer subset it gained one and gave up three. Its +3 points is smaller than the approximate paired 95% margin of 8.5 points. The field includes both seats from many deals, and outcomes repeat by opponent. The archive has also informed previous experiments.

## Four missed recoveries

In the late-below-75% rule, four Blackstag wins became losses. All first changed on round 13. The rival stack was overestimated each time. An accurate estimate would have prevented one of the four changes.

## Shadow observation

The opt-in observer records proposed round-one calls before joining a ladder game. It pairs the returned challenge ID with target.userId on outgoing matches or inc.opponent.userId after a successful incoming acceptance. The incoming field is only a hypothesis tested with a mock. Unknown, conflicting or lost IDs, including after restarts, default to Blue Lion. No name-based guessing. Observer history is loaded at startup and needs refresh for new results. A preview is not proof of a successful game. Match previews to completed replays by ID before scoring. No new network requests, strategy selection or Cup hooks.

For the isolated research checkout, use the analysis modules alongside the previous recovery study. Build opening-history.json locally using observer-history.mjs. The observer defaults off and requires ZOA_OPENING_SHADOW=1. The smoke test uses a local mock. Verify identity coverage and mismatches on future settled games before considering live selection.

~~~sh
node analysis/dealer-forecast-trial.mjs short.json actions.json data/field > dealer-full.json
node analysis/dealer-forecast-summary.mjs dealer-full.json
node analysis/observer-history.mjs data/field > opening-history.json
node analysis/observer-smoke.mjs
node --test test/*.test.mjs
~~~
