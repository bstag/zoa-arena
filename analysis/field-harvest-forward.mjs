/* Forward field harvest: walk NEW match ids upward from the last harvested
   id until we run past the newest real match (30 consecutive misses = stop).
   Companion to field-harvest.mjs (which walks backward). Same politeness:
   rate-limited, resumable via data/field/progress.json (field "newest"). */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = join(HERE, "..", "data", "field");
const PROGRESS = join(DIR, "progress.json");
const DELAY = Number(process.env.FIELD_DELAY_MS ?? 200);
const MAX = Number(process.env.FIELD_MAX_FWD ?? 5000);
const GAP_LIMIT = Number(process.env.FIELD_GAP ?? 30);
mkdirSync(DIR, { recursive: true });

const progress = existsSync(PROGRESS) ? JSON.parse(readFileSync(PROGRESS, "utf8"))
  : { oldest: null, newest: null, harvested: 0, failed: [] };
let cursor = progress.newest ? progress.newest + 1 : 6404;

let ok = 0, miss = 0, gap = 0, pauses = 0;
for (let i = 0; i < MAX && gap < GAP_LIMIT; i++, cursor++) {
  const file = join(DIR, `${cursor}.json`);
  if (existsSync(file)) { continue; }
  try {
    const r = await fetch(`https://play.zoagames.com/api/ladder/matches/${cursor}/replay`);
    if (r.status === 404) { miss++; gap++; continue; }      // genuinely no match here
    if (!r.ok) {                                            // 429/5xx: back off, keep going
      pauses++;
      if (pauses % 10 === 0) console.error(`pause ${pauses} at id ${cursor} (HTTP ${r.status})`);
      await new Promise((res) => setTimeout(res, 2500));
      continue;
    }
    const j = await r.json();
    writeFileSync(file, JSON.stringify(j));
    ok++; gap = 0;
  } catch { miss++; gap++; }
  await new Promise((res) => setTimeout(res, DELAY));
}
progress.newest = cursor - 1;
progress.harvested += ok;
writeFileSync(PROGRESS, JSON.stringify(progress, null, 1));
console.log(`forward harvest: +${ok} replays (${miss} misses) -> data/field, newest id now ${progress.newest}`);
