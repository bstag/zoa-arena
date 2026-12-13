# Blackstag defense and changing opponents

Use the score audit before tuning defense. The supplied 347-game analysis and this 358-game Season 1 archive differ. Reconcile match IDs, roles, dates, score types and winner IDs before comparing rates. The local archive ends at 12070. Treat newer games as a forward test.

## Score integrity

Use `verifiedMatches` or `normalizeReplayScores` before comparing scores. Check both reconstructed balances and `match.winnerId` for settled score decisions. Match 11475 records Blackstag defending with 14,055,364 chips against 3,290. Both scores arrive as strings. A direct string comparison incorrectly reports a loss. The merged replay reader already normalizes scores. Independent scripts should use that reader.

All 358 numeric results agreed with the recorded winner. Raw comparison alone would mislabel 26 defensive wins and 12 defensive losses. The other agent's exact input and comparison code are unknown.

| Recorded role | Wins | Losses | Win rate | Loss within 3% | Loss over 25% |
| --- | ---: | ---: | ---: | ---: | ---: |
| Challenger | 91 | 49 | 65.0% | 5 | 30 |
| Defender | 132 | 86 | 60.6% | 8 | 55 |

The denominator for the margin is the winner's score. Of 55 defensive blowouts, 41 crossed the 25% deficit for the last time on a dealer turn, 13 while betting as a player and one while sitting. The lasting deficit started on round 1 in 17 games, round 5 in six, round 9 in seven, round 13 in four and round 17 in seven. This describes timing. The draw and the rival's choices also affect the gap. The JSON includes the 20 worst defensive IDs ranked by proportional margin, the calls, before/after balances and largest relative drop.

## Paired policy tests

Three defensive games and one challenge had incompatible dealer rotations. All arms used the same 215 defenses and 139 challenges. Outcomes below show wins, losses and ties.

| Policy | Defense | Defensive blowouts | Challenges |
| --- | ---: | ---: | ---: |
| Recorded | 132/83/0 | 52 | 91/48/0 |
| Integer Dealer | 137/77/1 | 51 | 94/43/2 |
| Chaos + Phoenix | 145/69/1 | 49 | 96/41/2 |
| Chaos + Phoenix with predicted opening zone | 151/63/1 | 40 | 94/43/2 |
| Press to at least 65% on risky rounds 5, 9 and 13 | 125/90/0 | 71 | 85/54/0 |

The opening variant uses our usual integer stake on the predicted exact zone, then Chaos + Phoenix. It keeps the standard opening when the profile is missing or predicts wild. It rescued 13 recorded blowouts and surrendered seven recorded wins. Against Chaos + Phoenix it gained nine defensive wins and lost three. ReviewForge supplied five of the six net points. Challenges lost two points. Keep this as a defense-only candidate for forward evaluation. Track results with and without ReviewForge, including losses introduced, and check whether profile changes precede losses.

## Opponent evolution

The learner scores six dealer models and five player models against recorded actions at each opponent's pre-turn stack. Player allocations include retained cash. Opening, dealer, early, middle and finish are fitted separately. A forecast uses only games resolved more than 24 hours before the earliest available play or resolution time, excluding the current seed. The model discounts older evidence with half-lives of eight games and seven days. Three consecutive observations favoring another model can override the fit. A profile with no eligible activity for over 14 days beyond the cutoff falls back to defaults. A switch is an inference about behavior, not proof of a code deployment.

Across 593 Blackstag games, round-9 estimates within 10% improved from 225 with opening history alone to 288 with static fitting and 316 with adaptive fitting. The adaptive model flagged a component switch in 47 forecasts. On the 354 Season 1 games, it identified the round-9 leader in 76.5% of 342 decisive positions with half credit for predicted ties. Adaptive Alignment still tied opening-only Alignment at 442/148/3 overall. Use forecast accuracy and realized match points as separate checks.

## Reproduce

Overlay the supplied analysis and test files on the merged research checkout. Run from the root using Node 22. The commands use the local replay directory. Use a new output directory or filenames for each archive snapshot.

```sh
node --test test/*.test.mjs
node analysis/field-seat-trial.mjs data/field > seat-results.json
node analysis/learn-opponents.mjs seat-results.json data/field > actions.json
node analysis/opponent-backtest.mjs actions.json seat-results.json data/field > model-trials.json
node analysis/defense-audit.mjs data/field model-trials.json > defense-final.json
```

The defense audit accepts a replay directory alone for the scoring and pressure comparisons. The opening comparison requires forecasts from the same corpus. The policy tests are offline. The agent's live default requires separate promotion.
