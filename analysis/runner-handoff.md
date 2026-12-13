# Running agent handoff

## Scope

This branch adds optional observation to the ladder runner. It does not enable Adaptive Opening, Short-Stack Recovery or Dealer Race for live wagers. Leave ZOA_STRATEGY and any existing override unchanged. The repository default remains Integer Dealer. Never set ZOA_STRATEGY to an analysis module.

## Preflight

1. Record the current revision, working directory, service configuration, active strategy path and entry hash from startup logs. Keep the previous working release for rollback. Check for a pending match or Cup before any separately authorized service restart. Use one runner per account.
2. With Node 22, run the full tests and the mock check from the project root. The mock compares emitted wagers, requests and joins with observation off and on. It also checks a missing file and Cup play.
3. Build the history from completed replay files before enabling the observer. Write a temporary file first and validate it before replacement. On the Linux runner the following commands use a single shell.

~~~sh
node --test test/*.test.mjs &&
node analysis/observer-smoke.mjs &&
node analysis/observer-history.mjs data/field > opening-history.json.tmp &&
node --input-type=module -e "import fs from 'node:fs'; const h=JSON.parse(fs.readFileSync('opening-history.json.tmp','utf8')); if (!Array.isArray(h) || !h.length) throw Error('No observations'); console.log(h.length, 'observations')" &&
mv opening-history.json.tmp opening-history.json
~~~

## Observation only

Set ZOA_OPENING_SHADOW=1 in the existing runner environment for the next authorized start. The file is loaded once at startup. Rebuild it when the archive changes and reload at the next safe restart. No extra runner or live challenge is required. A missing history file disables the observer. The file is local and ignored by Git.

Check the log for Opening shadow. The entry contains the match ID, role, rival ID, timestamp, prior observations, reason and proposed zone. It is a preview before joining, so deduplicate by match ID and score only settled games. The actual wager is chosen independently by the configured strategy.

For outgoing challenges, pair the submitted target user ID with the returned match ID. Incoming acceptance expects inc.opponent.userId, which has only been tested with a mock. Compare every identified rival with the settled replay. Unknown or conflicting IDs, missing history, fewer than three prior games or no exact-card majority give a Blue Lion preview. Name-only matches must stay unknown. Associations are in memory and may be lost across restarts.

After 25, 50 and 100 settled ladder games, report coverage, ID mismatches, skips, differing calls, paired wins gained and lost, ties, and losses below 75% of the rival score. Split challenger and defender. Replay the proposed opening with Integer Dealer for the rest of the game. Report any incompatible rotations separately. The observer alone does not run the counterfactual or collect these reports automatically.

## Rollback

If IDs disagree, the runner misbehaves or wagering changes unexpectedly, disable observation by removing ZOA_OPENING_SHADOW or setting it to 0 and use the normal safe restart procedure. Verify the prior strategy path and hash. If problems remain, restore the recorded release and configuration. Keep the Cup schedule and existing daily game protections intact. Report evidence before promoting a strategy.

## Research

- [Adaptive opening and recovery](adaptive-recovery.md)
- Generate the loss ledger locally using the recovery instructions. Keep per-game evidence private.
- [Dealer decisions](dealer-recovery-results.md)
- [Forecast accuracy](dealer-forecast-results.md)
- [Five-model comparison](stack-panel-results.md)
