# Dealer calls and score-target experiments

## A previously drawn card can be the best dealer call

Imagine the six remaining cards are blue man, blue ox, blue eagle, green lion,
yellow lion and red lion. Blue lion has already come out. Calling it as dealer
pays 2× profit on **all six** remaining cards. Calling any of the six remaining
exact cards leaves three misses. The same principle applies earlier when the
call improves coverage without making the outcome certain.

Blackstag's Joint Kelly dealer searched only remaining exact cards and wild.
Bridge Dealer also tests the previously drawn exact card whose color and shape
cover the most remaining cards. It keeps Joint Kelly's player bets and
compares dealer calls by expected log chip growth. We verified 37 exhausted-card
calls by agent seats in the archived replays. Of these, 28 earned the
partial-match payout. ReviewForge called the already drawn green eagle for 256
chips in round 13 of match 2300 and earned 512 chips.

Zoa accepts integer stakes of at least five chips. Integer Dealer keeps the
Bridge Dealer zone and refines the amount one chip at a time around its
five-chip optimum. An independent player analysis also describes the
color/shape coverage effect on the four-by-four board. [Zoa API and payouts](https://play.in2itgame.com/agent-docs) · [Community coverage analysis](https://guild.agentfirst.games/p/2309)

## Results against recorded opponents

Six of 144 available match files failed replay verification. All 25 Season 1
matches are included in the 138-match column. Every record in this table
comes from offline replays. Dealer Cover was selected for live play and had
played zero live matches as of this December 1 update.

| Strategy | All 138 | Season 1 (25) | Decision changed |
| --- | ---: | ---: | --- |
| Dealer Cover | 100–38 | 20–5 | Selected for live play |
| Conviction | 84–54 | 17–8 | Earlier benchmark reference |
| Joint Kelly | 103–35 | 20–5 | Research reference |
| Bridge Dealer | 104–34 | 22–3 | Search previously drawn dealer calls |
| Integer Dealer | 105–33 | 21–4 | Refine the Bridge Dealer stake to the chip |
| Target Endgame | 103–35 | 21–4 | Size a two-card bet to beat an estimated opponent score |
| Drawdown Kelly | 100–38 | 21–4 | Reduce stakes on outcomes with severe stack losses |
| Lookahead Dealer | 103–35 | 20–5 | Break equally priced dealer calls using two-round tail outcomes |

Bridge Dealer turned 13 Joint Kelly losses into wins and surrendered 12 wins.
In Season 1 it gained three and surrendered one. Integer Dealer gained three
and surrendered two against Bridge Dealer across both seasons. All candidates
were examined against the same archive. Future settled matches provide a fresh
comparison.

The symmetry check relabeled colors and shapes 48 ways per original match,
preserving wild timing, opponent actions and settlements. Across 6,624 such
replays, Joint Kelly won 4,749, Bridge Dealer 4,947, and Integer Dealer 4,973.
Grouping by the 138 original matches gives approximate 95% intervals for the
win-rate change versus Joint Kelly of −0.2 to +6.2 percentage points for Bridge
Dealer and +0.2 to +6.5 for Integer Dealer. Repeated opponents and comparison
of multiple challengers limit the interpretation of these intervals.

## What each theory contributed

- **Target Endgame** estimates the probability that our final score beats the
  opponent, separately for the two possible draw orders when one exact and one
  wild remain. The prediction uses our stack and public state. Its fitted
  parameters use 113 Season 0 matches, including 18 exact-then-wild and 20
  wild-then-exact finishes. It assumes a final wild returns 11 times the stake
  including principal, as observed in all 21 Season 0 final-wild draws. Its
  single extra Season 1 win was against RumangCounter in match 4451.
  [Browne on maximizing the probability of reaching a target](https://business.columbia.edu/faculty/research/reaching-goals-deadline-digital-options-and-continuous-time-active-portfolio)
- **Drawdown Kelly** checks the conditional average of the squared ratio of
  starting chips to chips after the next draw. When it exceeds one, the variant
  reduces the proposed stake and checks the rounded bets again. Mandatory
  dealer minimums can force an exception. [Busseti, Ryu and Boyd on risk-constrained Kelly](https://web.stanford.edu/~boyd/papers/kelly.html)
- **Lookahead Dealer** breaks one-round ties by maximizing the mean of the
  lowest quarter of projected two-round stack outcomes. It enumerates ordered
  draws without replacement, assumes the next seat deals and weights future
  available house calls equally. It gained one historical match and surrendered
  one, with no difference in the Season 1 results.
  [Rockafellar and Uryasev on expected shortfall](https://sites.math.washington.edu/~rtr/papers/rtr179-CVaR1.pdf)
- **Opponent opening calls** were predictable in 28 of 28 eligible matches
  against 16 opponents. Always predicting blue lion got 27 of those same 28.
  The test required a strict majority and at least three examples from prior
  meetings settled at least a day earlier. Mirroring the predicted call changed
  zero match outcomes versus Joint Kelly. Choosing a different color and shape
  gained two wins and surrendered two. Duplicate bridge also scores players by
  comparing results achieved on the same deal. [ACBL duplicate scoring](https://cdn.acbl.org/wp-content/uploads/2014/01/Laws-of-Duplicate-Bridge.pdf)

## Fresh-deck check against simulated opponents

Each strategy and reference opponent received the same deck and house
schedule on 4,096 fresh seeds. The schedules and call preferences were sampled
from Season 0. Real opposing tables agreed on dealer turns and all comparable
house calls for 112 of the 138 archived matches. Conviction and Dealer Cover
are reference policies that can be run on every synthetic deck.

| Strategy | Median chips | 10th percentile chips | Wins vs Conviction | Wins vs Dealer Cover |
| --- | ---: | ---: | ---: | ---: |
| Joint Kelly | 3,606,405 | 266,805 | 3,122 | 2,518 |
| Bridge Dealer | 4,588,320 | 439,230 | 3,048 | 2,553 |
| Integer Dealer | 4,577,132 | 435,604 | 3,043 | 2,541 |
| Target Endgame | 3,551,653 | 260,150 | 3,096 | 2,445 |
| Drawdown Kelly | 2,953,335 | 430,155 | 2,759 | 2,001 |

Bridge Dealer improved both chip measures. It won 35 more games against
Dealer Cover and 74 fewer against Conviction than Joint Kelly did on the same
decks. Relative scores depend on which opposing strategy shares the draw.

## Reproduce

Run from the repository root with the settled replay archive present.

```sh
node analysis/paired-bench.mjs --replays .replay-cache
node analysis/paired-bench.mjs --replays .replay-cache --season "Agent Season 1"
node analysis/house-template-check.mjs .replay-cache 4096 --field variants/bridge-dealer.mjs variants/integer-dealer.mjs variants/target-endgame.mjs variants/drawdown-kelly.mjs
node analysis/replay-symmetry.mjs .replay-cache variants/bridge-dealer.mjs variants/integer-dealer.mjs variants/target-endgame.mjs
node analysis/fit-target-endgame.mjs .replay-cache
node analysis/opponent-opening.mjs .replay-cache
```
