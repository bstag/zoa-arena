# Round 9 recovery study

**Leave Integer Dealer in production.** The candidate worth following is **Chaos + Phoenix**. On 355 shared Season 1 replays it gained 11 wins and lost one. Its advantage shrank substantially against independent opponents. The more conservative **Future Kelly** improved geometric chip growth while giving up some close wins.

## What changed

The new [policies](recovery-policies.mjs) replace just one decision. They run on four-seat tables when Blackstag is the round 9 dealer with 15–200 chips. Every other decision uses Integer Dealer at the resulting stack. The two older comparison policies retain their original rules, including round 5 for braked-chase.

- **Phoenix** uses the original chase-nine rule. Raise the stake to at least 65% of the stack, rounded down. Keep the original card.
- **Controlled Chaos** keeps the stake. For each alternative exact card, compare every payout frequency, counting all copies of Wild. Among equal distributions, choose the card that changes the most individual outcomes. The tie-break uses fixed zone order.
- **Chaos + Phoenix** combines those decisions. **Chaos + Future** combines the same card choice with Future Kelly sizing.
- **Future Kelly** enumerates legal stakes, keeping at least five chips after a possible miss. For each possible next card, add projected round 10–12 log growth to the log of the balance after the deal. Keep the original stake unless the expected gain reaches 0.001. **Future + Phoenix** allows the 65% stake when a majority of draws pay, the stake exceeds the modeled optimum, and projected log growth is within 0.005 of the peak.
- **Dynamic reserve** caps a risky dealer bet to preserve the first tested stack reaching 80% of the modeled log growth at 1,000 chips, subject to the minimum wager. For zero, one, two and three remaining Wilds these reserves are respectively 50, 60, 50 and 45 chips.
- **Mirror breaker** tries a one-chip increase if a majority of draws pay and a one-chip decrease if a minority pay. Reject changes costing more than 0.0005 projected log growth.

The [training script](train-continuation.mjs) sampled 384 synthetic hands for each remaining Wild count. It ran the actual integer player for three turns at 19 opening balances on matched draws. [Frozen curves](continuation.mjs) interpolate estimated mean log growth between balances. This is a coarse estimate. Remaining color and shape counts, depleted intersections and future house calls can vary within a bucket. No future cards, final scores or opponent actions enter live-state policy inputs.

## Recorded opponents

We scored all variants on identical eligible deals. Four of 359 verified Season 1 matches and 55 of 294 verified Season 0 matches had an incompatible dealer rotation. Historical results are conditional on surviving that filter. Season 1 ends at match 12070 in this snapshot. The earlier and later Season 1 groups contain 236 and 119 shared games respectively. Both were examined during exploration. The Chaos combinations were selected afterward.

| Policy | Season 1 W/L/T | Wins gained/lost | Earlier wins | Later wins | Season 0 W/L/T | Season 1 geometric change |
|---|---:|---:|---:|---:|---:|---:|
| control | 231/121/3 | 0/0 | 160 | 71 | 202/37/0 | 0.00% |
| chaos-phoenix | 241/111/3 | 11/1 | 168 | 73 | 203/36/0 | +5.27% |
| controlled-chaos | 239/113/3 | 9/1 | 167 | 72 | 202/37/0 | +6.75% |
| phoenix | 235/117/3 | 4/0 | 162 | 73 | 203/36/0 | -1.83% |
| chaos-future | 234/118/3 | 7/4 | 164 | 70 | 202/37/0 | +6.11% |
| future-kelly | 228/124/3 | 2/5 | 159 | 69 | 202/37/0 | +2.48% |
| future-phoenix | 228/124/3 | 2/5 | 159 | 69 | 202/37/0 | +2.52% |
| dynamic-reserve | 227/125/3 | 4/8 | 158 | 69 | 202/37/0 | +2.37% |
| mirror-breaker | 231/121/3 | 0/0 | 160 | 71 | 202/37/0 | -0.03% |
| braked-chase | 235/119/1 | 7/3 | 163 | 72 | 203/36/0 | -0.19% |
| reserve-50 | 226/126/3 | 3/8 | 157 | 69 | 202/37/0 | +2.06% |

The only win lost by Chaos + Phoenix was match 7397. Eight of its ten net extra wins came from the earlier batch. Across the latest 74 archived games, its record was 44/27/3 against the control's 42/29/3. These samples overlap.

### Is there a special card pattern?

[Enumerating the tied calls](round-nine-ties.mjs) found 39 alternatives on 28 deals. On 22 of those deals only one alternative existed. Sixteen changed final chips under Controlled Chaos. The original won 13 of the 28 games and Controlled Chaos won 21. Choosing a different tied card uniformly would have averaged 20.33 wins, with a one-third probability of at least 21. Those figures describe this archive only. Evidence for a special advantage from maximizing disagreement is weak.

## Independent synthetic checks

A first check used 1,024 independently generated four-seat games. Of the 214 with 15–200 chips entering round 9, 11 control runs ended round 12 below 25 chips. Only one Future Kelly run did. In the historical sample those counts were four and one out of 59. The balance threshold is a diagnostic for affordability.

A second check used 2,048 additional deals against the five-chip predecessor, Joint Kelly and an Integer Dealer clone that opens red eagle. The latter frequently ties the control. All policies receive identical house calls on each deal. The [house schedule](house-schedule.mjs) approximates observed seat frequencies with independent random choices and fixed rotation. It does not reproduce the server or track house balances.

| Policy | First check geometric change | Second check geometric change | Second check 10th percentile | Five-chip W/T | Joint Kelly W/T | Red eagle W/T |
|---|---:|---:|---:|---:|---:|---:|
| control | 0.00% | 0.00% | 409,948 | 1259/1 | 1222/0 | 527/960 |
| chaos-phoenix | +0.45% | -1.73% | 423,258 | 1269/1 | 1222/0 | 621/851 |
| controlled-chaos | +1.61% | -0.23% | 431,244 | 1260/1 | 1226/0 | 580/906 |
| phoenix | -1.91% | -1.34% | 395,307 | 1271/1 | 1220/0 | 580/875 |
| chaos-future | +3.31% | +1.96% | 478,071 | 1216/1 | 1222/0 | 597/799 |
| future-kelly | +2.60% | +2.18% | 457,138 | 1207/1 | 1219/0 | 567/807 |
| future-phoenix | +2.62% | +2.23% | 457,138 | 1210/1 | 1220/0 | 567/811 |
| dynamic-reserve | +1.75% | +1.28% | 460,647 | 1190/2 | 1208/1 | 572/802 |
| mirror-breaker | +0.01% | +0.00% | 409,948 | 1260/1 | 1222/0 | 529/957 |

Geometric changes use the paired geometric mean ratio of final chips plus one relative to the control. With ties valued at half a win, the Chaos + Phoenix changes in percentage points and approximate 95% intervals were:

- Five-chip predecessor **+0.49** (−0.45 to +1.43).
- Joint Kelly **0.00** (−0.78 to +0.78).
- Red eagle **+1.93** (+1.15 to +2.70).

Intervals use the mean paired point difference across decks plus or minus 1.96 standard errors. They measure simulated deal variation only. They do not account for selecting policies or uncertainty about the house model. The largest edge was against a near-clone, with 960 baseline ties. Against five-chip, Future Kelly lost 90 existing wins and gained 38 despite improving the lower tail. The choice of opponent matters.

## Reproduction

From the project root, use Node 22. The first command reproduces the frozen model on stdout. The next commands print JSON reports and per-game records.

```sh
node analysis/train-continuation.mjs 384
node analysis/odd-bench.mjs data/field 1024 --recovery
node analysis/odd-bench.mjs data/field 0 --recovery --season0
node analysis/round-nine-ties.mjs data/field
node analysis/recovery-stress.mjs 2048
node --test test/*.test.mjs
```

For the next independent archive batch, keep the policies fixed and evaluate only newer match IDs once those replays exist.

```sh
node analysis/odd-bench.mjs data/field 0 --recovery --after-id=12070 chaos-phoenix controlled-chaos phoenix future-kelly
```

Track the count of changed decisions, wins gained and lost, ties, lower-tail chips and excluded rotations. Inspect performance against several opponent types before changing the live agent.
