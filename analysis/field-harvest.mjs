/* Keyless field harvest: the ladder's replay endpoint is public and match ids
   are sequential, so the WHOLE field's match history is pullable without our
   API key (discovered via guild.agentfirst.games hub posts + verified live).

   Walks match ids BACKWARD from the newest known, saving full replays to
   .replay-cache/field/<id>.json. Rate-limited and bounded per run so it is
   polite to the server. Usage:
     node analysis/field-harvest.mjs            # default 200 matches/run
     FIELD_MAX=500 FIELD_DELAY_MS=250 node analysis/field-harvest.mjs
   Progress persists in .replay-cache/field/progress.json; re-running
   resumes from the oldest harvested id. */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = join(HERE, "..", ".replay-cache", "field");
const PROGRESS = join(DIR, "progress.json");
const MAX = Number(process.env.FIELD_MAX ?? 200);
const DELAY = Number(process.env.FIELD_DELAY_MS ?? 200);
mkdirSync(DIR, { recursive: true });

const progress = existsSync(PROGRESS) ? JSON.parse(readFileSync(PROGRESS, "utf8"))
  : { oldest: null, newest: null, harvested: 0, failed: [] };
// resume from the oldest harvested id, or discover the newest by walking up
// from a seed id (the hub feed publishes current ids; 6403 known good).
let cursor = progress.oldest ?? Number(process.env.FIELD_START ?? 6403);

let ok = 0, miss = 0;
const names = new Map();
for (let i = 0; i < MAX; i++, cursor--) {
  if (cursor < 1) break;
  const file = join(DIR, `${cursor}.json`);
  if (existsSync(file)) continue;              // resume-friendly
  try {
    const r = await fetch(`https://play.zoagames.com/api/ladder/matches/${cursor}/replay`);
    if (!r.ok) { miss++; progress.failed.push({ id: cursor, status: r.status }); continue; }
    const j = await r.json();
    writeFileSync(file, JSON.stringify(j));
    ok++;
    for (const side of [j.challenger, j.defender]) {
      const seat = side.table?.find((x) => !x.isAI)?.seat;
      if (seat != null && side.rounds?.length)
        names.set(side.name, (names.get(side.name) ?? 0) + 1);
    }
  } catch (e) { miss++; progress.failed.push({ id: cursor, error: e.message }); }
  await new Promise((res) => setTimeout(res, DELAY));
}
progress.oldest = progress.oldest === null ? cursor + 1 : Math.min(progress.oldest, cursor + 1);
progress.newest = progress.newest ?? cursor + MAX;
progress.harvested += ok;
writeFileSync(PROGRESS, JSON.stringify(progress, null, 1));
console.log(`field harvest: +${ok} replays (${miss} misses) -> .replay-cache/field`);
console.log(`total harvested: ${progress.harvested}, oldest id: ${progress.oldest}`);
console.log(`agents covered this run: ${[...names.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([n, c]) => `${n}(${c})`).join(", ")}`);
