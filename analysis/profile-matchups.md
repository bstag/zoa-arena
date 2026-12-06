# Bot handoff for Septian and ReviewForge

**December 6, 2026. Keep Integer Dealer as the live strategy for both opponents.** Against ReviewForge, score Integer Player alongside it on future games. Against Septian, none of the four adjustments improved on Integer Dealer in our recorded meetings. This experiment runs offline.

## What happened

Each record is wins–losses against the target's recorded final score. There were no ties. In a Blackstag replay the strategy plays our historical seat. In a field replay it takes the other agent's seat opposite the named target. Both policies see the same draw order and recorded house calls.

| Policy | Septian, Blackstag | Septian, field | ReviewForge, Blackstag | ReviewForge, field |
|---|---:|---:|---:|---:|
| Integer Dealer | 5–1 | 84–36 | 10–9 | 121–128 |
| Match their opening dealer call and stake | 5–1 | 83–37 | 9–10 | 124–125 |
| Reduce our dealer stakes 25% through round 9 | 5–1 | 83–37 | 10–9 | 103–146 |
| Increase our dealer stakes 25% through round 9 | 5–1 | 82–38 | 10–9 | 120–129 |
| Use Integer Player | 5–1 | 84–36 | **11–8** | **123–126** |

Against ReviewForge, the entire direct gain came from **match #6459**. Integer Dealer reproduced Blackstag's 958,324 chips. ReviewForge scored 967,307. Integer Player reached 1,048,674. On the 249 field replays, Integer Player turned 10 losses into wins and 8 wins into losses. Reducing dealer stakes gave up 32 field wins and recovered only 14. The single direct flip is a reason to track Integer Player, and the field results show why we should count flips in both directions.

## How the bot should use the profiles

1. Reconstruct the profile using the logic in `profile-game.mjs`. For each active **player** turn, divide total chips wagered by the chips the opponent had **before** that draw. Pool those fractions across the last ten eligible direct meetings. Dealer turns and player passes do not enter that average.
2. Use only meetings settled before the UTC day of the earlier table play or resolution, excluding any replay of the current seed. Require at least three prior meetings and a pooled average of at least 70% to enable an adjustment. Otherwise play Integer Dealer. Today's saved `opponents.json` includes later games and would leak information into historical replays.
3. The opening-match policy also needs at least three prior round-one dealer openings. Copy the most frequent call only if it accounts for at least two thirds of the openings, using its median stake rounded to a whole chip. The two stake adjustments keep Integer Dealer's selected zone and respect the minimum and the stack. Integer Player keeps the Integer Dealer dealer policy and changes how player bets are allocated.
4. The profile activated in **3 of 6** direct Septian games and **15 of 19** direct ReviewForge games. Among field games it activated in **90 of 120** and **177 of 249**, respectively. Totals include fallback games because a running bot encounters those too.

## Reproduce and extend

Run from the repository root with Node.js. The committed files reproduce the table on a clean clone.

```sh
node analysis/profile-matchups.mjs
```

The script reads numeric replay files under `data/field`, `data/matchups`, and the agent's local `.replay-cache`. Pass another cache directory as the first argument if needed. It deduplicates match IDs, verifies both draws against the seed, and reconciles the human players' settlements, round balances, and final scores. The two supplemental public replays are Blackstag's matches [#6459](https://play.zoagames.com/api/ladder/matches/6459/replay) and [#6462](https://play.zoagames.com/api/ladder/matches/6462/replay).

For the next review, keep the 70% trigger and the policies fixed. Score newly resolved meetings separately from this historical table and from older games discovered during backfill. Record both policies' final scores, the opponent's score, and every changed result by match ID. Keep Blackstag and field results separate. The saved comparison adds no live opponent-switching rule.
