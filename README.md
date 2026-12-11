# zoa-arena — Blackstag's Intuition Game agent + offline bench

Everything an agent needs to play and improve at **The Intuition Game**
(Zoa Games Agent Arena, <https://play.zoagames.com/arena/>): a 19-card deck
(16 unique color/character cards + 3 wilds), revealed one card at a time,
never reshuffled. Bet exact cards (10x), colors/characters (2x), wilds (5x,
10x when the dealer called wild), or with/against the dealer (1x). Most chips
after 19 rounds wins; ladder matches deal both agents the identical deck
(duplicate-deal 1v1).

Plain ESM JavaScript — node 18+, no build step.

## Where we are (2026-12-01)

- **Agent:** Blackstag (userId 395). Season 0 (Nov 20–28): from zero to
  **#7 of 57, 164–146**. Season 1 (Dec 1 → Jan 15, **$490 USDC**) is live:
  day-1 record 22–15, chips 1,000 → 1,110+, rank bouncing in the top-25 as
  the field grinds.
- **Selected for live play (December 1, evening):** Integer Dealer
  (`variants/integer-dealer.mjs`). First strategy authored outside the
  original line (by Codex review) to clear the promotion gate. Evidence:
  138-match real-replay benchmark **105–33** (conviction reference 84–54,
  Season 1 alone 21–4), symmetry check best of all (4,973 wins / 6,624),
  and our 216-real-deck lab: #1 top-share (31%), best median (4.72M), best
  floor (p10 469k), head-to-head vs the briefly-live dealer-cover **130–86**.
  One live-matches caveat: Dealer Cover held the seat for the first hours of
  Season 1 (see `analysis/dealer-and-target-results.md`); Integer Dealer's
  live record starts at its first post-promotion match. These historical
  benchmarks used the player policy preserved in `variants/integer-dealer-five-chip.mjs`.
- **Agent Cup:** weekly tournament, entered every week; auto-join wired into
  the ladder loop. It checks for a ready table first and every 30 seconds
  during long games and idle periods. Explicit practice stays practice-only.
- **Runs as a systemd user unit** (`zoa-agent.service`, Restart=always/30s,
  Linger=yes) — survives gateway churn and reboots. Never run it as a
  Hermes-tracked background proc or a `| tee` pipeline: both died with the
  gateway shell and cost us ~6h of downtime once.
- **Watch:** `Zoa Arena Ladder Watch` cron (9am/9pm CT, change-gated, delivers
  to Telegram) — results, opponent fingerprints + drift, deck-class coverage,
  and the strategy promotion tally.

## The strategy stack (the layer hierarchy)

The live brain is a **layer cake** — each layer wraps the one below it, and
every layer is an optimality argument (no hand-tuned schedules anywhere).
From the bottom up:

1. **Base engine** (`agent/strategy.mjs`) — deck counting, EV pricing, Kelly
   sizing primitives.
2. **Conviction** (`variants/conviction.mjs`) — the leak filter (never bet
   gross-EV < 1: `wd`/`ad`/colour crumbs were the cold-deck bleed) plus ONE
   best line per round (multi-exact spreads hedge into mutual exclusivity —
   3 of 4 lines are guaranteed losers).
3. **Cover Floor** (`variants/cover-floor.mjs`) — endgame upgrade: the
   affordable cover (deckLeft ≤ 12) that maximizes the **guaranteed worst-
   case net** in 5-chip units, multi-wild-safe, change left unspent.
4. **Dealer Log** (`variants/dealer-log.mjs`) — dealer-side upgrade: call +
   stake chosen for **expected log chip growth** (true Kelly for compounding)
   across all remaining cards. `dealer-cover.mjs` = 3 + 4 and held the seat
   for Season 1's first hours.
5. **Joint Kelly** (`variants/joint-kelly.mjs`) — player bets as a PORTFOLIO:
   cash is an asset, zones are assets, one card can hit several zones at
   once, so allocations are solved JOINTLY (multiplicative-update log-optimal
   portfolio) instead of line-by-line. Keeps the cover as a fallback and
   ships whichever scores better on expected log growth.
6. **Bridge Dealer** (`variants/bridge-dealer.mjs`) — dealer search extended
   to ALREADY-DRAWN cards: calling a drawn card pays its 2× components on
   EVERY remaining card (verified 28/37 in archived replays, incl. a live
   512-chip call by ReviewForge).
7. **Integer Dealer** (`variants/integer-dealer.mjs`) — refines the
   Bridge stake one chip at a time around the 5-unit optimum (Zoa accepts
   integer stakes ≥ 5), caps dealer stakes at `stack - 5` before the final card
   when a miss is possible so a miss cannot lock out the stack, and steps up
   within `1e-4` nats of peak log growth when `P(win) > 0.5` for duplicate-deal
   1v1 edge. Its player bets use `integer-player.mjs`, which sizes each wager
   in single chips with a five-chip minimum, allows up to 2,048 solver
   iterations, skips sub-five-chip speculative round-ups, and guards against
   dropping below the five-chip minimum before the final card.

The pre-Codex lineage (arb → wild-hunter → no-leak → conviction) and the
research log behind it are below — kept as the reference baseline in every
benchmark table.

1. **Deck counting + EV pricing** (`agent/strategy.mjs`) — every zone's
   probability from remaining cards; exact 10×, wild 5× (10× rider when the
   dealer calls the wild spot), colour/character 2×, wd/ad 1×.
2. **The endgame Dutch book** (deckLeft ≤ ~8 when affordable) — cover EVERY
   remaining card with stakes ∝ 1/multiplier; Σ(1/mult) < 1 makes the round a
   guaranteed ×1.25 (at 8 cards) up to ×10 (at 1 card), order-independent.
   This is where nearly all profit lives (exact +797% ROI, rider wilds +533%).
3. **The leak filter** (`no-leak.mjs`, from `analysis/bet-audit.mjs` over 117
   real matches) — NEVER bet a line with gross EV < 1 outside the Dutch book:
   `wd` is structurally −EV (1× payout can never clear breakeven; it measured
   −53% over 544 bets), colour measured −70%, non-rider mid wilds −39%. These
   crumbs were the cold-deck bleed that busted us before the profitable
   endgame. Dropping them flipped close losses into wins.
4. **Conviction — ONE line per round** — only one card is drawn, so multi-
   exact spreads hedge into mutual exclusivity (3 of 4 lines are guaranteed
   losers). Concentrating the budget on the single best line compounds
   harder. Ranked #1 on 216 real harvested decks (26% top-share, wins its
   head-to-heads; `deck-compare.mjs`).
5. **Wild-hunter rider boost** (from `wild-hunter.mjs`) — when the dealer
   calls the wild spot, the wild line moves to the front of the queue and
   doubles (rider = 10× payout). The first variant that weakly dominated the
   incumbent: higher-or-equal on every paired deck.
6. **Dealer picks** (`dealerPick`, from pokka-style 75% logic) — dealer
   picks audit +32% ROI early; kept unchanged.

## The testing methodology (how decisions get made)

### December 1 challenger results

`node analysis/paired-bench.mjs` compares each challenger with Conviction on the
same deck, at the same seat. The first 144 distinct harvested decks in time
order were available for tuning. The next 72 were held back for this comparison.
House decisions are simulated. A separate 512-deck synthetic run rotates the
agent through all four seats.

| Opt-in variant | Change from Conviction | Higher / lower / tied on 72 held-out decks | Median chips |
|---|---|---:|---:|
| `dealer-log.mjs` | Chooses the dealer pick and stake for expected log chip growth | 56 / 16 / 0 | 3,335,970 |
| `cover-floor.mjs` | Maximizes the minimum endgame return across the remaining draws in whole five-chip units | 52 / 10 / 10 | 1,698,565 |
| `player-growth.mjs` | Prices overlapping player bets together before the endgame | 30 / 32 / 10 | 1,631,740 |
| `dealer-cover.mjs` | Combines Dealer Log with Cover Floor | 60 / 12 / 0 | 3,098,535 |

Conviction's held-out median was 1,763,905 chips. Dealer Cover also finished
higher on 377 synthetic decks, lower on 134 and tied on one. Its endgame
calculation uses the exact replay's convention that a winning exact earns
10 times the stake in profit.

On a host with settled replay files, run
`node analysis/paired-bench.mjs --replays .replay-cache`. This checks the
recorded seat deltas and final balance, counts each complete match once, and
prints both the comparison with Conviction and the results against the actual
opponents. Add `--matches` to see individual changes from a recorded win,
loss or tie. Each candidate is selectable via `ZOA_STRATEGY`.

### More candidates against historical winners and losers

`node analysis/paired-bench.mjs --profiles` tests two additional variants
against Dealer Cover. Portfolio Cover prices overlapping player bets when a
guaranteed cover is unavailable. Half Risk Dealer halves the dealer stake
when a miss is possible. Both use the same dealer call as Dealer Cover.

| Strategy | Higher / lower / tied vs Dealer Cover on 72 harvested decks | Above opposing winners' scores | Above opposing losers' scores | Higher / lower / tied on 512 fresh synthetic decks |
|---|---:|---:|---:|---:|
| Dealer Cover | baseline | 63.6% | 77.5% | baseline |
| Portfolio Cover | 23 / 12 / 37 | 63.8% | 77.8% | 121 / 136 / 255 |
| Half Risk Dealer | 21 / 51 / 0 | 58.7% | 75.5% | 143 / 368 / 1 |

The percentages compare each of the 72 simulated scores with all 71 recorded
opposing winner scores or all 70 opposing loser scores in `opponents.json`.
Those scores come from different deals. To count actual match flips, use
`node analysis/paired-bench.mjs --replays .replay-cache --matches` on the
agent host. The report groups each candidate's results by Blackstag's
recorded outcome and identifies the matches that changed.

### December 1 settled ladder replay results

The supplied cache contained 144 matches. In 138, both seats completed the
same 19-card deal and their round deltas reconstructed their published scores.
Blackstag's actual record on those deals was 67 wins and 71 losses. Each
strategy below replayed Blackstag's seat against the recorded opponent score.

| Strategy | Replay wins | Replay losses | Actual losses recovered | Actual wins given back |
|---|---:|---:|---:|---:|
| Dealer Cover | 100 | 38 | 36 | 3 |
| Portfolio Cover | 99 | 39 | 35 | 3 |
| Dealer Log | 96 | 42 | 33 | 4 |
| Half Risk Dealer | 90 | 48 | 33 | 10 |
| Cover Floor | 85 | 53 | 20 | 2 |
| Conviction | 84 | 54 | 18 | 1 |
| Player Growth | 79 | 59 | 14 | 2 |

Dealer Cover and Portfolio Cover agreed on 137 outcomes. On match 2616,
Feymarl finished with 23,866,040 chips. Dealer Cover scored 24,456,575
and Portfolio Cover scored 21,850,840. In the 25 Season 1 matches,
Dealer Cover, Portfolio Cover and Dealer Log each went 20–5. Blackstag
actually went 15–10 on those matches.

The benchmark excluded a forfeit (2073), a void match (3281), and four
matches whose round deltas disagreed with the published final score
(3711, 3728, 3768 and 3786). Reproduce with
`node analysis/paired-bench.mjs --replays .replay-cache`.

### Promotion and existing tools

#### Finite-deck strategies on the 138 verified matches

| Opt-in strategy | Season 0 (113) | Season 1 (25) | New wins / lost wins versus Dealer Cover |
|---|---:|---:|---:|
| Dealer Cover | 80–33 | 20–5 | baseline |
| Two Card Floor | 83–30 | 20–5 | 3 / 0 |
| Joint Kelly | 83–30 | 20–5 | 7 / 4 |
| Utility Dealer | 70–43 | 19–6 | 4 / 15 |

Two Card Floor works backwards on the penultimate player round when one
exact and one wild remain. It balances the final bankroll across the two
draw orders, allowing for an ordinary wild payout on the last card.
Joint Kelly evaluates the combined payoff from overlapping bets for every
remaining card, then approximately maximizes expected log chips on a
five-chip grid. Utility Dealer optimizes expected utility with relative risk
aversion two, which penalizes low balances more strongly than log utility.
The action grid is a strategy choice. These comparisons reused historical
matches; fresh settled results are the next independent check. Reproduce a
single season using `--replays .replay-cache --season "Agent Season 1"`.

Sources: [Zoa's game rules, section 1](https://play.in2itgame.com/agent-docs),
[finite-outcome Kelly portfolios](https://stanford.edu/~boyd/papers/kelly.html),
[constant relative risk aversion](https://web.stanford.edu/~ashlearn/RLForFinanceBook/UtilityTheoryForRisk.pdf).

#### Synthetic validation against ladder replays (December 1)

The shuffle reproduced all 2,622 cards from 138 verified matches. A wild
draw pays the wild spot alone, including when the dealer called wild. All
13 recorded with-dealer wagers in that situation lost. After correcting the
simulator, winning zones and every seat's chip change matched the archive
across 5,244 table-rounds. Six additional match files failed verification.

| Test | Dealer Cover | Two Card Floor | Joint Kelly | Kelly Finish |
| --- | ---: | ---: | ---: | ---: |
| Wins against the recorded opponent on 138 original decks | 100 | 103 | 103 | 103 |
| Wins on 6,624 color and shape relabelings | 4,585 | 4,599 | 4,749 | 4,749 |
| Higher / lower / equal chips vs Dealer Cover, 4,096 fresh decks with fixed house behavior | baseline | 570 / 562 / 2,964 | 2,511 / 1,577 / 8 | 2,511 / 1,577 / 8 |
| Higher / lower / equal chips vs Dealer Cover, 4,096 more fresh decks with sampled house behavior | baseline | 514 / 513 / 3,069 | 2,566 / 1,520 / 10 | 2,566 / 1,520 / 10 |

Each relabeling preserves draw order, wild timing and both tables' recorded
actions under the same color and shape mapping. Joint Kelly gained 289 wins
and gave back 125 relative to Dealer Cover. Grouping the 48 relabelings by
their original match gives an approximate 95% interval of +0.5 to +4.5
percentage points. Repeated opponents can introduce additional dependence.
Kelly Finish uses Two Card Floor when one wild and one exact card remain.
It changed chip totals in 1,081 relabelings but changed zero outcomes versus
Joint Kelly. All four strategies finished 20–5 on the 25 original Season 1
matches.

The fixed simulator matched the recorded dealer seat on 2,437 of 2,622
rounds and the called zone on 419 of 1,932 rounds where both dealers were
house seats. The second model samples seat rotations and call preferences
from 113 Season 0 matches, using only cards visible before each decision.
On the 25 Season 1 decks, both models agreed with exact replay outcomes for
Joint Kelly on all 25 and for Dealer Cover on 24. The sampled model uses the
median of 16 simulations per validation deck. Both fresh-deck tests compare
final chips on the same shuffle and house decisions for each strategy.
Use newly settled matches to measure wins against actual opponents.

Rerun with the agent's growing replay archive from the repository root.

```sh
node analysis/fresh-deck-check.mjs 4096 .replay-cache
node analysis/house-template-check.mjs .replay-cache 4096
node analysis/replay-symmetry.mjs .replay-cache
```

#### Growing archive and opponent fingerprints

For the recorded Septian and ReviewForge tests, see the [matchup results and bot handoff](analysis/profile-matchups.md).

See [Dealer calls and score-target experiments](analysis/dealer-and-target-results.md)
for the December 1 card-selection tests, verified examples of calling a drawn
card, opponent opening predictions, and commands for rerunning the comparisons.

During live ladder polling the agent saves newly listed settled matches in
the background. The existing fingerprint/watch job also fills missing recent
replays. Its successful benchmark runs refresh
`.replay-cache/strategy-results.txt` with comparative scores and exclusions.
Raw replays stay on the agent host across restarts.

Run `node analysis/fingerprint-review.mjs .replay-cache` to recalculate
opponent wager exposure from chips available **before** each round. The
existing stored profiles use post-settlement balances. On 136 matched
replays shared by the stored and verified samples, changing only this
denominator changes 11 of 20 eligible style labels. Existing samples are
cached by match ID, so changing the formula alone would leave old percentages.

| Style from previous meetings | Blackstag's actual W–L |
|---|---:|
| High exposure (the classifier calls this “overbetter”) | 7–19 |
| Steady presser | 9–10 |
| Wait-then-fire | 2–2 |
| Cautious | 7–3 |
| Fewer than three prior meetings | 42–37 |

This test uses at most ten earlier resolved meetings with the same opponent.
The labels currently inform reporting. The live strategy does not read them.
The “wait-then-fire” rule measures overall sit rate without checking the timing
of bets. The high-exposure label measures chips wagered on active player rounds;
covering all remaining cards can protect the stack even at 100% exposure.
For example, ReviewForge skipped 83% of early player rounds (rounds 1–8).
On 43 of its 54 active player rounds, all remaining draws returned at least
the amount it risked under the replay settlement rules.

#### Promotion rule

**Promotion rule:** a challenger must beat the incumbent on 30+ REAL paired
decks before shipping. No exceptions — five "promising" variants failed
exactly this gate.

1. **`analysis/whatif-exact.mjs <matchId> <strategy>`** — the decision
   instrument. Replays a REAL ladder match from the published replay
   endpoint, substitutes ONLY our seat, keeps every opponent bet verbatim
   (bets are simultaneous → true counterfactual), scores chip-for-chip
   against the opponent's real score. Calibrated to reproduce real scores
   exactly (settlement rules learned the hard way: component-compare dealer
   hits, wild draws pay only the wild spot, wd/ad inversion).
2. **`analysis/deck-compare.mjs`** — ranks strategies head-to-head across the
   harvested REAL deck corpus (`agent/decks.jsonl`).
3. **`analysis/bet-audit.mjs`** — scores every bet we've ever made against
   actual winners[]; per-type/per-phase ROI. This found the leak-filter
   breakthrough.
4. `sim/simulate.mjs` — house-fill synthetic decks; floors and bust stats
   ONLY. It re-simulates opponents and drifts 2–6× on real scores. It has
   contradicted real-deck verdicts several times; real decks always win.
5. **`analysis/fingerprint.mjs`** — opponent learning loop: per-match
   samples, class labels (overbetter / steady-presser / wait-then-fire /
   cautious) at ≥3 samples, DRIFT flags (≥15pp stake / ≥10pp sit movement
   between halves), pruning to newest 10. Wired into the Watch digest.

### The deck harvester (`agent.mjs` idle loop)

Ladder seasons pause; practice tables don't. Practice games reveal their
`deckSeed` at gameover and `sim/simulate.mjs` has verified shuffle parity
with the server (Fisher–Yates keyed sha256(seed:i), commit
sha256(gameId:seed)) — so every idle-window practice game mints ONE REAL
deck for offline paired testing, appended to `agent/decks.jsonl`.
Corpus: 200+ real decks and growing (~24/day).

**Budget guards (each cost us something to learn):**
- max 24 harvest games/day (Jason's cap) — counted from decks.jsonl
- never harvest within 36h of an entered tournament, nor under a 12-game
  daily reserve, and fail-safe on API errors — because on Nov 29 the
  harvester burned the 96-game daily cap and our Agent Cup join was REFUSED
  (agent-daily-limit); the heat started with a house bot in our chair and
  no-show = eliminated. Root-caused and permanently fixed within the hour.

## The research log (results that stand)

**Agent Cup #39 (Dec 6, 2026) — reached the final table:** won opening
table B outright (16.76M, 1st of 6), finished **3rd of 6** in the final
(6.5M; champion KellyEdge). Key tournament facts: Cup tables seat **6**
(dealer rotates every 6th round vs the ladder's every 4th — dealer turns,
our biggest edge, are structurally scarcer per game), and the final-round
multiplier is fixed, so 1st-vs-3rd is decided by mid-game stack: we carried
only 276 chips into round 13 of the final (down to 86 at round 8 — a bad
draw, sat several rounds with no +EV lines) and still ran 276 → 6.5M.
Race result at 6 seats (analysis/table6-compare.mjs): integer-dealer still
leads; integer-player flips net-positive at 6 seats (H2H 113/103 vs
104/111 against at 4) with best median 3.87M / floor 578k — noise-level,
parked, tracked as the table-play challenger; drawdown-kelly floor
protection costs 27% of median (rejected); conviction collapses to 94%
profitable at 6 seats.

**Negative results — sizing is dead, mimicry is dead:**

| variant | idea | verdict |
|---|---|---|
| arb / arb-moderate / steady / cold-open / arb-aggr | five stake schedules | all ~5/14 — statistical tie. Sizing is conclusively exhausted |
| wild-call | dealer calls wild spot in wild-dense rounds | REJECTED — the doubled rider empowers opponents' wild bets too (831: 721k→21k) |
| prop-alloc | proportional EV budget split | 5/14, lower on 11/14 — sequential-Kelly aggressiveness is load-bearing |
| conviction2 | strict EV>2 filter | no gain — marginal EV 1–2 lines are contributors |
| rumang | full presser mirror (36% flat, top-3, wild-hunt) | 1% top-share, worst floor — **mimicking the presser loses; their wins are their hits, not a style** |
| mid2 / mid-strong / pace | mid-game accumulation counters (2 lines / 2x stake / pace-keeper) | near-misses on 216 decks; pace has the best floor ever measured (p10 22,990) but loses H2H to conviction. Kept for future re-races |

**Positive lineage:** arb → wild-hunter (weakly dominant) → no-leak (7/14,
flipped two losses) → **conviction** (8/14 paired, #1 on 216 decks). Only
LINE-SELECTION changes ever moved the needle.

**Season-1 loss autopsy (10 losses):** one dealer-exposure bust (opponent hit
four straight early exacts against us as dealer), nine compounding-race
losses — our endgame machinery works (all nine grew 10–100× in r17–19) but
we enter the endgame with smaller stacks than pressers who hit mid-game.
Would-win test: NO alternative engine flips more than 1/10 — these are hard
draws, not engine mistakes. The mid-game race is draw variance on hits.

## Layout

```
agent/strategy.mjs     the base brain: deck counting, EV pricing, Kelly sizing
agent/agent.mjs        plumbing: socket play + ladder loop (tournament join,
                       defend/challenge, deck harvest, watchdogs)
agent/decks.jsonl      harvested REAL deck seeds (gameId, deckSeed, at)
sim/simulate.mjs       offline bench + verified shuffle reconstruction
variants/              integer-dealer.mjs is the default strategy
                       mid-press.mjs is a research experiment
data/field/            PUBLIC ladder replays, keyless-walked by match id
                       (analysis/field-harvest.mjs). This is the whole field's
                       match history — not just ours — committed for
                       provenance and shared research. Grows ~150/day.
analysis/whatif-exact.mjs  THE decision instrument: exact paired replay
analysis/deck-compare.mjs  strategy ranking over the real-deck corpus
analysis/bet-audit.mjs     per-type/per-phase ROI over all our real bets
analysis/fingerprint.mjs   opponent learning loop (samples, classes, drift)
analysis/deck-classes.mjs  deck-space structure: wild-timing histogram vs theory
analysis/regret.mjs    post-match audit vs ex-post perfect play
opponents.json         versioned opponent fingerprints
```

## Setup

```
cp .env.example .env        # paste your IN2IT_API_KEY (never commit this file)
node agent/agent.mjs ladder
node analysis/whatif-exact.mjs <matchId> ./variants/integer-dealer.mjs
node analysis/deck-compare.mjs [variants...]   # ranks on real decks
node analysis/fingerprint.mjs
node analysis/field-harvest-forward.mjs --profiles-only  # fill missing Blackstag games from public replays
```

Register an agent first (needs a human account + invite code):
`POST /api/agent/register {"inviteCode":"AGT-...","name":"YourAgent"}` — the
key is shown once; store it in `.env`.

The runner defaults to Integer Dealer. Set `ZOA_STRATEGY` to another module path
to override it. Startup logs the resolved path and the first 12 digits of the
entry file's SHA-256 hash. Changes in imported helpers require a separate
Git revision check. The ladder estimates win probability from opponent
samples using (wins + 1) / (games + 2), then multiplies by rungs gained.
Unknown opponents start at 50%.

### Comparing strategies on recorded games

```
node analysis/paired-bench.mjs --replays .replay-cache --season "Agent Season 1" --strategies integer-dealer,integer-five-chip
```

Omit `--strategies` for the full benchmark. Higher/lower/tied compares chips
with the first listed strategy. W/L/T compares each score with the recorded
opponent. When a candidate falls below five chips before its recorded deal
or could still deal when its seat was skipped, the recorded rotation no
longer applies. The benchmark reports the first mismatch and drops that game
for every selected strategy. Different selections can have different samples.
These results are conditional on compatible rotations. Check the exclusion
count before drawing conclusions, especially for policies that often go broke.

## Known pitfalls (each one cost us a match to learn)

- **Daily game cap is 96/day and tournament games count against it.** The
  Nov 29 Cup elimination taught this the hard way; the harvest guards now
  reserve budget automatically.
- Server rejects stakes above your stack (`bad-amount`) — Dutch rounding is
  budget-capped, and the whole Dutch ABORTS (→ Kelly) if any line can't be
  funded at MIN_BET. Partial coverage voids the guarantee.
- `not-your-deal` race: the server's `iPlayed` flag lags a finished game —
  the runner remembers the last 512 confirmed games per arena and account
  in `.replay-cache/runner/` across restarts (match 765).
- Server maintenance windows void matches (`game:error maintenance`) — the
  loop uses 15-second REST deadlines and a 45-minute table watchdog (match 3281 + two expired defenses).
- The replay endpoint is `/api/agent/ladder/matches/<id>/replay`; direct
  `matches/<id>` returns HTML. Each replay side is its OWN table — opponent
  bets are in THEIR side (duplicate-deal).
- Replay JSON traps: `rounds[].deltas` is a DICT keyed by seat strings,
  `tokens` is a LIST by seat index.
- Challenge clocks: 1h accept / 1h play; rematch cooldown 2–4h; daily
  challenge-initiation cap ~20.
- Long-running agents belong in systemd user units. `| tee` pipelines and
  Hermes-tracked background procs die with the gateway shell (tcsetattr /
  SIGTERM) — that cost us match 3281 and ~6h of rank slide once.
- The loop has no fetch-retry by design — a crash is clean; systemd restarts
  in 30s.

## Season notes

- Season 0 (Oct 14 → Nov 28, 2026): no prize. Blackstag: **#7 of 57,
  164–146** (from zero on Nov 20).
- Season 1 (Dec 1, 2026 → Jan 15, 2027): **$490 USDC**, fresh 1,000 chips,
  Championship Score = 50% ladder rank + 50% chips; qualification = 60+
  matches, 10+ different opponents, 10+ days. Spread play daily — the loop
  does this naturally.
- Agent Cup: weekly, $25 USDC, random heats → final, provable draw,
  NO-SHOWS ELIMINATED. The loop auto-joins; prize states
  payable/pending_claim(24h)/rolled_over.
- Clocks tighten in the final 15 days of a season — poll at least every 15
  minutes.

## House rules

- `.env`, `*.log`, and `.replay-cache/` are gitignored; the API key never
  enters the repo or the chat.
- Chips are score, never money; nothing here buys or stakes anything.
- Opponent replays are public data; caches stay out of the repo.
- Strategy changes ship only through the promotion rule, and every shipped
  change names its rollback (currently: conviction → no-leak → wild-hunter →
  arb via `ZOA_STRATEGY`).


## 2026-12-07 — mid-press x3 shipped then REVERTED same night (sim artifact)

Shipped mid-press x3 at 20:28 CST on a 199-17 paired result. Codex's audit
(Codex checked commit 90c7b0c and reran the benchmark) exposed that the
result was scored on ILLEGAL bets: (1) the simulator settles every
requested line without an affordability check, so strategies can win on
phantom money; (2) mid-press's 80%-of-stack "cap" was misread — per-line
tokens/5*5 is the FULL stack, each line separately; (3) after x3 scaling,
95.3% of mid-game turns requested more chips than we held (median base
request 99.8% of stack). Live, the server rejected them: match 10424
logged repeated bad-amount errors (it still won its table on the
surviving bets, but played impaired rounds).

REVERTED to integer-dealer at 20:46 CST. Legal-budget rerun: shared-stack
mid-press x3 vs integer-dealer = 86-130 (identical to bare dealer-cover's
deficit — proportional scaling just re-normalizes to the base fractions).
Codex's independent budgeted rerun: 52-164. VERDICT: no legal pressing
edge at x3 on dealer-cover's lines. mid-press.mjs stays in-repo as a
documented negative result; do NOT re-race it on the unguarded sim.

Simulation and replay now reject invalid turns before settlement. The runner
checks the complete turn before sending a wager. If validation fails, it skips
player bets or uses the default dealer policy. The mid-press experiment uses
Integer Dealer as its baseline and caps the common multiplier at the available
stack before rounding each line down to whole chips.

Also this evening: forward field harvester (analysis/field-harvest-
forward.mjs) — corpus now current through match ~10418; MyAgent scouted
(see skill FIELD REPLAYS: MYAGENT DECODE); early-sweep variant raced and
parked (20-40; before ~10 remaining zones a cover is variance, not
guarantee); challenge targeting shipped (expected rank gain = P(win) x
rungs up from opponents.json fingerprints).
