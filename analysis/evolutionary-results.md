# Evolutionary Blackstag and Parallel Futures

This experiment started from the adaptive strategy study. It kept Integer Dealer, Chaos + Phoenix and Repeat Race as controls. The search changed dealer calls on four-seat tables at rounds 5, 9 and 13 and used the research branch's Integer Player for player turns. [Research baseline at `dc7ef37`](https://github.com/bstag/zoa-arena/commit/dc7ef370f71e045c49075a53c2d63aae3d4fd950)

## Results

**Keep Chaos + Phoenix as the primary research challenger.** The evolved four-draw policy earned fewer match points in both simulated fields and both replay cohorts. The evolved one-draw policy gained 2.59 percentage points over Chaos + Phoenix on the familiar field and fell 1.17 points behind it in the shifted field.

Each cell reports wins/losses/ties. A tie earns half a match point.

| Policy | Familiar simulations (2,048) | Shifted simulations (1,024) | Season 1 (354) | Season 0 (239) |
| --- | ---: | ---: | ---: | ---: |
| Integer Dealer | 1295/712/41 | 719/305/0 | 231/120/3 | 202/37/0 |
| Chaos + Phoenix | 1314/699/35 | 720/304/0 | 241/110/3 | 203/36/0 |
| Repeat Race | 1413/614/21 | 695/329/0 | 242/111/1 | 196/43/0 |
| Selective Race | 1327/702/19 | 693/331/0 | 237/116/1 | 199/40/0 |
| Full-game Parallel Futures | 1255/768/25 | 703/321/0 | 238/115/1 | 197/42/0 |
| Evolved one-draw | 1373/652/23 | 708/316/0 | 238/116/0 | 201/38/0 |
| Evolved four-draw | 1289/752/7 | 683/341/0 | 234/119/1 | 196/43/0 |
| Four-draw genome with a one-draw forecast | 1421/610/17 | 690/334/0 | 246/107/1 | 195/44/0 |

Repeat Race gained 4.49 percentage points over Chaos + Phoenix in the familiar simulations. Bridge Nine and the alternate opener supplied 73.5 of its 92 extra match points. In the shifted simulations, Repeat Race lost 2.44 percentage points. The shifted suite changes the rival roster and gives the rival its own house calls. Dealers in that suite can also call wild with a separate probability.

Chaos + Phoenix and Repeat Race earned 242.5 points each on Season 1. Repeat Race finished with 11.12% less geometric chip growth. The evolved four-draw policy earned 234.5 points and finished with 14.95% less geometric chip growth than Chaos + Phoenix. Geometric growth compares final balances plus one chip.

Changing only the winning genome's horizon from four draws to one gained 6.69 percentage points on the familiar holdout and 3.39 points on Season 1. The approximate paired 95% margins were 1.84 and 3.21 points respectively. On Season 1, the one-draw version earned 246.5 match points, four more than Chaos + Phoenix, with 13.07% lower geometric chip growth. It earned eight fewer points than Chaos + Phoenix on Season 0 and 30 fewer in the shifted simulations.

The Season 1 archive ends at match 12070. The 653 eligible replay files matched their blobs in the research commit. The paired comparison excluded four Season 1 games and 56 Season 0 games where a policy changed whether Blackstag could take a recorded dealer turn. These archive cohorts overlap earlier research.

### Sampling audit

The same 256 additional simulated deals compared three sampling budgets for the evolved four-draw policy.

| Suffixes per possible next card | Match points | Change from six suffixes | Approximate paired 95% margin |
| ---: | ---: | ---: | ---: |
| 6 | 157 | — | — |
| 32 | 153.5 | −1.37 percentage points | ±3.77 points |
| 256 | 162 | +1.95 percentage points | ±3.51 points |

At 256 suffixes per next card, round 5 evaluates up to 3,840 sampled paths. Both changes in match points were smaller than their paired margins. The matched one-draw policy earned 174.5 points on these deals.

## How the search worked

The search bred six generations of 24 new configurations in each of two families. One family optimized the next draw. The other projected either four draws including the current one, or the entire remaining game. The genes selected the dealer turns, the immediate log-growth budget, the minimum modeled rank gain, whether to smooth rank by the chip gap, how much to value growth, and whether to preserve Phoenix on round 9 with 200 chips or fewer.

Each configuration faced four rival strategies on each of 128 training deals. The fitness function used paired match points, with half a point for a tie, plus 0.05 times the paired log final-chip ratio. The top 12 configurations in each family advanced to a separate 384-deal selection set. Each winner was frozen before scoring the holdouts or replays.

All 12 shortlisted multi-draw configurations used four draws, and all scored below the Chaos + Phoenix control on selection fitness.

| Selected policy | Dealer rounds | Draws per forecast | Maximum immediate log-growth loss | Rank scoring |
| --- | --- | ---: | ---: | --- |
| Evolved one-draw | 9, 13 | 1 | 0.020 | Half rank, half smooth chip comparison |
| Evolved four-draw | 5, 9, 13 | 4 | 0.020 | Rank with a 0.15 weight on immediate log growth |

Both keep Chaos + Phoenix at 200 chips or fewer on round 9. The matched one-draw comparison changes only the four-draw genome's forecast length.

## How the forecast worked

- The 24 reference players advanced using the cards and dealer calls observed at Blackstag's table. Each candidate dealer action used exact settlement on every possible next card, weighted by its multiplicity.
- The forecast sampled the rest of the deck without replacement. Every candidate saw the same sampled paths. It projected both tables using modeled house calls and used continuous Kelly allocations for later player rounds. The reference players used three risk levels. Later rounds assumed regular four-seat rotation.
- The search used two suffixes per possible next card. Selection and the principal evaluations used six. The precision audit used a larger suffix budget against the same policy and deals.
- The candidate's next-draw expected log growth had to stay within its allowed loss relative to Integer Dealer. Each changed call also had to leave at least five chips on every possible next draw. Chaos + Phoenix supplied the fallback wager.
- Probabilities, projected ranks and the sampled dealer calls all used the public prefix. The actual rival's result and the recorded future sequence were used only to score a completed replay.

## How to reproduce

Apply the research patch to the cited Git commit. From the project root, run the tests and the tournament.

```sh
node --test test/*.test.mjs
node analysis/evolutionary-blackstag.mjs --replays data/field --audit-suffixes 256 --audit-games 256 > evolutionary-results.json
```

Use `--frozen evolutionary-results.json` to reuse the selected genomes. To evaluate only newly added replays, pass their directory to `--replays` and set `--holdout 0 --shifted 0`.

All 48 tests passed. The refactored house schedule also matched the pinned version across 256 seeded decks.
