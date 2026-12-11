/* Forward field harvest: walk NEW match ids upward from the last harvested
   id until we run past the newest real match (GAP_LIMIT consecutive 404s =
   stop). Rate-limit failures (403/429/5xx) do NOT advance the cursor — the
   same id is retried (up to RETRY_LIMIT consecutive failures, then it is
   recorded in progress.failed and skipped) so bursts of rate limiting can
   never silently skip a swath of matches. progress.newest only advances to
   the highest id actually written. */
import { readFileSync, mkdirSync, existsSync } from "node:fs";
import { writeAtomic } from "../agent/replay-cache.mjs";
import { syncProfileReplays } from "./sync-profile-replays.mjs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const DIR = join(HERE, "..", "data", "field");
const PROGRESS = join(DIR, "progress.json");
const DELAY = Number(process.env.FIELD_DELAY_MS ?? 200);
const MAX = Number(process.env.FIELD_MAX_FWD ?? 5000);
const GAP_LIMIT = Number(process.env.FIELD_GAP ?? 30);
const RETRY_LIMIT = Number(process.env.FIELD_RETRY ?? 5);
mkdirSync(DIR, { recursive: true });

const progress = existsSync(PROGRESS) ? JSON.parse(readFileSync(PROGRESS, "utf8"))
  : { oldest: null, newest: null, harvested: 0, failed: [] };
if (!Array.isArray(progress.failed)) progress.failed = [];
let cursor = progress.newest ? progress.newest + 1 : 6404;

const BUDGET_S = Number(process.env.FIELD_BUDGET_S ?? 480);
const started = Date.now();
const profilesOnly = process.argv.includes("--profiles-only");
const profiles = await syncProfileReplays(join(HERE, ".."), {
  limit: MAX, deadline: started + BUDGET_S * 1000, delayMs: DELAY,
});
console.log(`Blackstag replays: +${profiles.saved}, ${profiles.missing} still missing`);
let ok = 0, miss = 0, gap = 0, pauses = 0, retry = 0, lastWritten = null;
for (let i = profiles.requests; !profilesOnly && !profiles.failure && i < MAX && gap < GAP_LIMIT;) {
  if ((Date.now() - started) / 1000 > BUDGET_S) { console.error("time budget reached, stopping cleanly"); break; }
  const file = join(DIR, `${cursor}.json`);
  if (existsSync(file)) {
    if (cursor > (lastWritten ?? 0)) lastWritten = cursor;
    gap = 0; i++; cursor++; continue;
  }
  try {
    const r = await fetch(`https://play.zoagames.com/api/ladder/matches/${cursor}/replay`, { signal: AbortSignal.timeout(15_000) });
    if (r.status === 404) { miss++; gap++; retry = 0; i++; cursor++; continue; }
    if (!r.ok) {
      pauses++; retry++;
      if (retry >= RETRY_LIMIT) {
        progress.failed.push({ id: cursor, status: r.status, at: new Date().toISOString() });
        if (progress.failed.length > 200) progress.failed = progress.failed.slice(-200);
        // Giving up counts toward the stop-gap: a persistent 403/5xx zone past
        // the live edge must look like running out of matches, or the walker
        // chases it forever (that bug made every run time out and never write
        // progress). Recorded failures are retried on a later run.
        retry = 0; gap++; i++; cursor++; continue;
      }
      if (pauses % 10 === 0) console.error(`pause ${pauses} at id ${cursor} (HTTP ${r.status}, retry ${retry}/${RETRY_LIMIT})`);
      await new Promise((res) => setTimeout(res, 2500));
      continue;                                   // retry the SAME id
    }
    const j = await r.json();
    if (String(j.match?.id) !== String(cursor)) throw new Error("Replay ID mismatch");
    await writeAtomic(file, JSON.stringify(j));
    ok++; gap = 0; retry = 0;
    lastWritten = cursor;
  } catch (e) {
    retry++;
    if (retry >= RETRY_LIMIT) { progress.failed.push({ id: cursor, error: String(e).slice(0, 120) }); retry = 0; gap++; i++; cursor++; continue; }
    await new Promise((res) => setTimeout(res, 2500));
    continue;
  }
  i++; cursor++;
  await new Promise((res) => setTimeout(res, DELAY));
}
if (lastWritten && (!progress.newest || lastWritten > progress.newest)) progress.newest = lastWritten;
progress.harvested += ok + profiles.saved;
if (!profilesOnly || profiles.saved) await writeAtomic(PROGRESS, JSON.stringify(progress, null, 1));
if (profiles.failure) {
  console.error(profiles.failure);
  process.exitCode = 1;
}
console.log(`forward harvest: +${ok} replays (${miss} misses, ${pauses} pauses) -> data/field, newest actually written ${lastWritten ?? "none"} (progress.newest ${progress.newest})`);
