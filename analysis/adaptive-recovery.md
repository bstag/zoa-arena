# Adaptive opening and short-stack recovery

The recommended test keeps the usual Integer Dealer stake and uses Blue Lion whenever a ladder opponent cannot be identified reliably, has fewer than three prior games, or has no exact-card majority. Use only settled history available before play. A player new to us may already have public games. Match by stable opponent ID and retain only the latest three distinct eligible observations. Do not apply to Cup tables. The current runner passes only a match ID into ladder play, so this remains an offline candidate.

The historical proxy uses the same [opening history](dealer-recovery-results.md) boundary as the previous study. Before match 12085 it requires an earlier ID and a resolution over two hours earlier. Later games use a frozen profile. Of 451 Blackstag decisions, 12 had zero observations, one had one, two had mixed histories, and 436 had a majority including Blue Lion. No two-game cases tested the accelerated fallback in this sample.

## Recovery rule

On player rounds 10, 11, 12 and 14 with at most 100 chips, consider adding five chips to one color or character whose remaining probability exceeds one third. Include already held positions. Fund from cash or one bet, dropping an entire donor line if the remainder would be under five. Require at least five chips on every outcome, or ten before our next dealer round. Choose the eligible change with best expected log growth, even if it sacrifices some growth versus abstaining. Without an eligible change retain the normal bets. Repeat after recounting each round. Dealer policy after opening remains Integer Dealer.

| Blackstag Season 1 | Wins | Ties | Losses | Blowouts | Defense wins / 271 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Integer Dealer | 292 | 3 | 156 | 87 | 171 |
| Adaptive | 302 | 3 | 146 | 67 | 181 |
| Adaptive plus one intervention | 304 | 2 | 145 | 70 | 184 |
| Adaptive plus repeated interventions | 307 | 2 | 142 | 68 | 186 |

Repeated intervention changed 38 games, gaining seven wins and giving up two versus Adaptive. Five gains and no lost wins came from 22 changed defenses. The newer 97 Blackstag games gained two wins. On 352 newer other-player seats, both had 253 wins and five ties, with one additional blowout for repeated interventions.

Across 19,596 compatible seats, the repeated rule gained 19 wins and lost six ties for +16 half-tie points with an approximate match-clustered 95% margin of ±23.6. Blowouts rose from 1,926 to 1,952. Two incompatible rotations were excluded. The result is exploratory, with multiple variants tested, repeated opponents and an archive already used for research. Validate prospectively before deployment.

## Reading the loss ledger

The CSV contains 193 distinct cases with a loss in recorded play, Adaptive, or repeated recovery. The 169 recorded losses include games played with older strategies. The combined replay converted 49 of those to wins and one to a tie, but lost 23 recorded wins. Fixed rival scores and house calls limit counterfactual interpretation.

For the 146 Adaptive losses, the last round falling behind is the first round after the final tie or lead in chips, comparing Adaptive to the recorded rival. It does not establish causation. On 82 this was a dealer turn, on 56 a player wager, on eight a sit. The rival balance is used for diagnosis only. 54 occurred in rounds 9–13.

The hindsight columns start from the Adaptive trajectory and vary only one decision, then resume normal play. Each column records the first winning example found, not the best possible choice. Dealer columns cover rounds 5, 9 and 13. Equal means an alternate zone with identical payout distribution, call means a different distribution, cut and raise vary the stake by roughly 20% within limits. Player columns use the five-chip rule without the stack cap. Categories overlap. The CSV uses c for color, s for character, x for exact, ad for against dealer and wd for with dealer. When a donor line is under ten, the stake beyond five returns to cash.

In hindsight 20 losses had a winning color or character change, including two of 67 blowouts. A dealer zone or sizing change was sufficient for 142 losses, including 63 blowouts. Four losses had no winning single change in the tested set. Future draws are unknown. The systematic rules in the last column were separately applied to every game. Fast uses two matching observations, missing adds an unheld position from cash, short is repeated recovery, guard caps log sacrifice at 0.0001, cut9 and press9 resize the round-nine wager on stacks up to 200. Color and shape separately test only that family without the 100-chip cap.

## Reproduce

Use Node 22 and the archive snapshots from the opening study. Each simulation accepts an optional second directory for later replays.

~~~sh
node analysis/loss-ledger.mjs opening-recovery.json data/field > ledger.json
node analysis/short-replay.mjs opening-recovery.json data/field > short.json
node analysis/short-once.mjs short.json data/field
node analysis/loss-summary.mjs ledger.json adaptive-losses.csv short.json
node --test test/adaptive-recovery.test.mjs
~~~
