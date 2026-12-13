# Blackstag field research, December 13

Keep Integer Dealer as the default. These offline studies leave the production runner and strategy unchanged. Recorded decks, rival scores and other dealer turns remain fixed. Results measure hypothetical substitutions under those conditions.

## Forward check

The 82 Blackstag games in the opponent profiles after match 12084 at commit 6751c6b form a separate sample from the earlier field research. This is a profile-based sample and may omit matches. The script freezes the IDs so later profile pruning cannot change the cohort.

| Policy | Overall W/L | Challenger W/L | Defender W/L | Defensive losses below 75% of rival score |
| --- | --- | --- | --- | --- |
| Recorded | 48/34 | 19/10 | 29/24 | 8 |
| Integer Dealer | 50/32 | 19/10 | 31/22 | 8 |
| Chaos + Phoenix | 47/35 | 18/11 | 29/24 | 10 |

No ties or incompatible rotations. Integer Dealer reproduced all 19 balances in 53 games. Its wins over Chaos + Phoenix came from 12493, 13484 and 13808. In 13484 Integer Dealer hit green lion on round nine while Chaos + Phoenix called green ox. In 13808 both missed yellow eagle, but Integer Dealer retained 36 chips against 34. Three changed outcomes give limited evidence for future games.

## Earlier experiments

- [Field substitutions](field-seat-results.md) and [house calls](house-control-results.md)
- [Defense and opponent drift](defense-handoff.md)
- [Guaranteed profit](profit-results.md) and [asymmetric overlap](asymmetric-results.md)
- [Evolution on historical opponents](field-evolution-results.md)

Run with Node 22 from the repository root. For the earlier evolution and comparison use the original field snapshot through match 12084. Additional games change the chronological split. The evolution audit checks the specific stake-only finalist from that snapshot.

~~~sh
node analysis/profile-forward.mjs data/field
node --test test/*.test.mjs
node analysis/profit-replays.mjs data/field > profit-final.json
node analysis/profit-replays.mjs data/field --overlap > asymmetric-final.json
node analysis/field-evolution.mjs profit-final.json > field-holdout.json
node analysis/field-evolution-audit.mjs
node analysis/current-comparison.mjs
~~~
