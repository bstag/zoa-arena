# Evolutionary Blackstag on recorded games

Keep Chaos + Phoenix. All nine finalists lost points on validation. The highest-ranked challenger also trailed on both halves of the chronological holdout. This is a historical replay comparison with fixed opponent scores, house calls and draws. Previous studies used the same archive, so the holdout is independent of this evolution run only.

## Chronological design

Use the eligible seat substitutions from profit-replays.mjs. Sort matches by resolvedAt, keep seats together and skip repeated decks (none here). All timestamps below are UTC.

- Training pool of 5,803 matches, starting November 20, 2026. Each of five generations used a fresh shuffled batch of 320 matches from this pool. Six elites survived between generations of 24. Crossover and 25% per-gene mutation produced 96 distinct configurations in 120 evaluations.
- Validation began December 4 at 08:38 UTC. The top two per generation yielded nine distinct finalists for 1,934 matches and 3,835 seat substitutions. The best trailed by 24 points, including one incompatible rotation scored as a loss.
- Freeze the best challenger before scoring the last 1,935 matches from December 6 at 11:23 UTC through December 9 at 22:44 UTC. All 3,830 seats had compatible rotations. The independent stake-only audit matched every challenger balance and rival score.

Fitness sums the point change (half credit for ties), half the defender point change, minus 0.25 per additional defensive blowout and two per incompatible rotation. Blowouts finish below 75% of rival chips. A null replay also counts as a loss. The search varied dealer sizing, short-stack recovery, equivalent dealer calls and extra with/against-dealer exposure funded from spare cash. Opponent scores never enter decisions.

## Frozen candidate

Keep Chaos + Phoenix calls and player bets. On risky dealer turns with at least 15 chips, add 2%, 6% and 1% of the stack to the baseline stakes on rounds 5, 9 and 13 respectively. Round to whole chips and reserve at least five.

| Holdout measure | Chaos + Phoenix | Evolved |
|---|---:|---:|
| Wins / losses / ties | 2924 / 894 / 12 | 2900 / 927 / 3 |
| Defender wins / 1914 | 1492 | 1479 |
| Defensive blowouts | 254 | 266 |
| Blackstag defender wins / 81 | 52 | 52 |
| Blackstag defensive blowouts | 20 | 22 |

The challenger gained 89 wins and gave up 113. Its paired point difference was −28.5 with an approximate 95% margin of ±30.2 clustered by match. This includes zero and does not address repeated opponents across matches. The first half lost 11 points, the second 17.5.

Of 72 opponents, 62 appeared in both halves. Weight each by its smaller appearance count across halves (1,562 per half). Baseline points per seat fell from 76.50% to 74.96%, and the challenger fell from 76.04% to 74.41%. Changes in deal difficulty and sampling noise remain possible. The decline alone cannot establish opponent learning.

## Reproduction

Use the merged research checkout containing recovery-policies.mjs, integer-player.mjs and the data/field snapshot through match 12084. Run from that checkout after copying the analysis scripts. The audit specifically checks the frozen stake-only candidate.

~~~sh
node analysis/profit-replays.mjs data/field > profit-final.json
node analysis/field-evolution.mjs profit-final.json > field-holdout.json
node analysis/field-evolution-audit.mjs
~~~
