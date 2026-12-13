# Consistency study, December 13

Keep Integer Dealer. The most interesting follow-up is midMicro, a single chip moved between existing bets or cash through round 12. It requires a better next-draw payoff than the baseline on more than half the remaining cards, caps expected log growth sacrificed at 0.0001 per decision, and retains the survival reserve. It leaves dealer policy unchanged. An improved payoff can still mean losing chips.

## Paired comparison

Wins in each group. Blackstag includes Season 1 only. The final column is for the full sample and counts ties as half. The full sample includes Blackstag and uses both eligible perspectives in the broader field. It is not a count of independent games.

| Rule | Blackstag / 451 | Defense / 271 | All / 19,598 | Point change |
| --- | ---: | ---: | ---: | ---: |
| Integer Dealer | 292 | 171 | 16028 | 0 |
| Five from cash | 293 | 172 | 16027 | −1 |
| Five from cash or one other bet | 290 | 172 | 16018 | −18.5 |
| Same, at most 100 chips | 291 | 171 | 16024 | −6 |
| Exact, color and shape overlap | 293 | 172 | 16007 | −24.5 |
| Improve log growth | 293 | 171 | 16022 | −6.5 |
| Improve log growth early on short stacks | 291 | 170 | 16023 | −5.5 |
| Improve worst case with bounded growth cost | 293 | 171 | 16023 | −5.5 |
| One chip all player rounds | 297 | 173 | 16027 | −4 |
| One chip through round 12 | 297 | 173 | 16026 | −4 |
| One chip after round 12 | 291 | 171 | 16027 | −1.5 |
| One chip protecting the worst case | 294 | 173 | 16017 | −14.5 |

The five-chip rules consider positive standalone expected returns on rounds 10–14 unless marked early. Cash, transfer and short target missing colors or shapes. The other growth searches also consider exact cards, wilds and side bets. The solver tests one funding source per proposal, returning sub-minimum remainders to cash. The overlap rule funds three five-chip additions.

## What changed

MidMicro converted five losses and one tie into wins, and surrendered one win. The net was +4.5 points with an approximate match-clustered 95% margin of ±4.9 before accounting for multiple candidates or repeated opponents. Defense had 58 losses below 75% of the rival's score versus 59. The cash rule gained one win in the same exploratory sample.

The gains were concentrated in one matchup and disappeared in the broader comparison for that opponent.

Across the previous 82 Blackstag games midMicro went from 50 to 53 wins. In the additional 15 available games both won 11. On the 352 newer non-Blackstag seats it earned 258 wins and one tie versus 256 wins and five ties, equal points. The rule was explored after reviewing the five-chip studies. Treat all findings as exploratory. Test the unchanged rule on future games before considering promotion.

## Reproduction

Use Node 22 on the merged research code with archived field JSON. The earlier cohort uses the prior profit study's eligible seats through 12084. The original private sample adds 97 Blackstag games from profile snapshots (82 previously studied plus 15 of 29 additional IDs available) and 179 other matches from every eleventh ID starting at 12085 through 14494, excluding Blackstag and unavailable files. The fresh command uses all available newer games by default. To supply a particular local sample, append its JSON array filename after the archive directory. Counts will vary with that sample. Seven older and six newer seat attempts failed eligibility or rotation checks. Across 19,142 overlapping seats every baseline score matched the earlier seat study. All 449 eligible newer seat results reproduced on a second run. Replays keep recorded opponent scores and house actions fixed.

~~~sh
node analysis/profit-replays.mjs data/field > profit-final.json
node analysis/consistent-replay.mjs profit-final.json data/field > older.json
node analysis/consistent-replay.mjs fresh data/field > newer.json
node analysis/consistent-summary.mjs older.json newer.json
node --test test/consistent-play.test.mjs
~~~

Summary columns are mode, wins, ties, blowouts, seats with changes, wins gained, wins lost, net points and approximate 95% margin in points.
