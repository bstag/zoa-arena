/* Opponent fingerprinting + drift detection.
   Harvests every replay of our ladder matches and profiles each opponent's
   actual play. Duplicate-deal caveat: each side's table is recorded
   separately - the opponent's real bets live in THEIR side of the replay.

   Storage model (opponents.json):
     { "<name>": {
         samples: { "<matchId>": {at, won, score, dealerStakes[], betStakes[],
                    sitRounds, betRounds, lines[], zones{}, endStakes[],
                    earlyStakes[]} },
         summary: { matches, class, drift, ...rolling aggregates }
       } }

   Drift rule: with >= MIN_FOR_DRIFT samples, compare dealer/bet stake and
   sit-rate of the older half vs the newer half; a shift beyond threshold
   flags a behavior change (reported in summary.drift and on stdout).
   Pruning: keep at most KEEP samples per opponent, newest kept.
   Reporting rule: assign a class at >= 3 samples. The live strategies
   do not currently select bets using these historical labels.

   Usage: node analysis/fingerprint.mjs [--out opponents.json]
   --rebuild rescans data/field and .replay-cache offline, keeping corrected
   samples whose raw replay is only available on another machine. */
import { readFileSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cachedReplay, writeAtomic } from "../agent/replay-cache.mjs";

import { profileGame } from "./profile-game.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const envFile = join(HERE, "..", ".env");
for (const line of (existsSync(envFile) ? readFileSync(envFile, "utf8") : "").split("\n")) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const BASE = process.env.ZOA_URL || "https://play.zoagames.com";
const KEY = process.env.IN2IT_API_KEY;
const args = process.argv.slice(2);
const outPath = args.includes("--out") ? args[args.indexOf("--out") + 1] : join(HERE, "..", "opponents.json");
const KEEP = 10;                    // prune cap per opponent (newest kept)
const DRIFT_PCT = 15;               // stake-field drift threshold (points)
const DRIFT_SIT = 10;               // sit-rate drift threshold (points)
const MIN_FOR_DRIFT = 4;            // samples before drift is meaningful
const MIN_FOR_CLASS = 3;            // samples before a class label is trusted
const cacheDir = join(HERE, "..", ".replay-cache");
mkdirSync(cacheDir, { recursive: true });

const H = { authorization: `Bearer ${KEY}` };
const rebuild = args.includes("--rebuild");
const store = Object.assign(Object.create(null), existsSync(outPath) ? JSON.parse(readFileSync(outPath, "utf8")) : {});
const pending = new Set();
for (const entry of Object.values(store)) {
  entry.samples ??= {};
  for (const [id, sample] of Object.entries(entry.samples)) {
    if (sample.stakeBasis !== "opening") {
      pending.add(id);
      delete entry.samples[id];
    }
  }
}

function ingest(replay, id) {
  if (String(replay.match?.id) !== String(id)) throw Error("match ID mismatch");
  let result;
  try { result = profileGame(replay); }
  catch (error) { console.warn(`Excluded replay ${id}: ${error.message}`); }
  pending.delete(String(id));
  if (result) {
    const entry = store[result.name] ??= { samples: {} };
    entry.samples[id] = result.sample;
  }
}

if (rebuild || pending.size) {
  for (const dir of [join(HERE, "..", "data", "field"), cacheDir]) {
    if (!existsSync(dir)) continue;
    for (const file of readdirSync(dir).filter(f => /^\d+\.json$/.test(f))) {
      ingest(JSON.parse(readFileSync(join(dir, file), "utf8")), file.slice(0, -5));
    }
  }
}
if (!rebuild) {
  const response = await fetch(`${BASE}/api/agent/ladder/matches`, { headers: H, signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error(`Recent matches: HTTP ${response.status}`);
  const { recent } = await response.json();
  if (!Array.isArray(recent)) throw new Error("Recent matches unavailable");
  for (const id of new Set([...pending, ...recent.map(m => String(m.id))])) {
    try { ingest(await cachedReplay(cacheDir, id, BASE, H), id); }
    catch (error) { console.error(`Replay ${id}: ${error.message}`); }
  }
}
if (pending.size) throw Error(`Missing replays for legacy samples: ${[...pending].join(", ")}. Prior profiles preserved.`);

// summarize + drift + prune
const summary = {};
const drifted = [];
for (const [name, entry] of Object.entries(store)) {
  const all = Object.values(entry.samples).sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.matchId - b.matchId);
  if (!all.length) { delete store[name]; continue; }
  const kept = all.slice(-KEEP);                       // prune: newest KEEP kept
  for (const old of all.slice(0, -KEEP)) delete entry.samples[old.matchId];

  const agg = (samples) => {
    const d = [], b = [], e = [], ea = [], z = {};
    let sit = 0, rounds = 0, lineCount = 0;
    for (const s of samples) {
      d.push(...s.dealerStakes); b.push(...s.betStakes);
      e.push(...s.endStakes); ea.push(...s.earlyStakes);
      sit += s.sitRounds; rounds += s.sitRounds + s.betRounds; lineCount += s.lines.reduce((sum, n) => sum + n, 0);
      for (const [k, v] of Object.entries(s.zones)) z[k] = (z[k] || 0) + v;
    }
    const avg = (a) => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    return { dealerPct: avg(d) * 100, betPct: avg(b) * 100, endPct: avg(e) * 100, earlyPct: avg(ea) * 100,
      sitRate: rounds ? (sit / rounds) * 100 : 0,
      linesPerRound: rounds ? lineCount / rounds : 0, zones: z };
  };
  const sum = agg(kept);
  const n = kept.length;
  const theirWins = kept.filter((s) => s.won).length;
  const out = { matches: n, theirWinRateVsUs: n ? Math.round((theirWins / n) * 100) : 0,
    avgScoreVsUs: Math.round(kept.reduce((s, x) => s + (x.score || 0), 0) / Math.max(1, n)),
    dealerStakePct: +sum.dealerPct.toFixed(1), betStakePct: +sum.betPct.toFixed(1),
    earlyStakePct: +sum.earlyPct.toFixed(1), endStakePct: +sum.endPct.toFixed(1),
    sitRate: +sum.sitRate.toFixed(1), linesPerRound: +sum.linesPerRound.toFixed(2),
    zonePref: sum.zones, class: null, drift: null };

  if (n >= MIN_FOR_CLASS) {
    out.class = sum.betPct >= 70 ? "overbetter"
      : sum.betPct >= 30 && sum.sitRate < 25 ? "steady-presser"
      : sum.sitRate >= 25 ? "wait-then-fire"
      : "cautious";
  }
  if (n >= MIN_FOR_DRIFT) {
    const half = Math.floor(n / 2);
    const o = agg(kept.slice(0, half)), w = agg(kept.slice(half));
    for (const [field, oldV, newV, thr] of [
      ["dealerStakePct", o.dealerPct, w.dealerPct, DRIFT_PCT],
      ["betStakePct", o.betPct, w.betPct, DRIFT_PCT],
      ["sitRate", o.sitRate, w.sitRate, DRIFT_SIT],
    ]) {
      if (Math.abs(newV - oldV) >= thr) {
        out.drift = { field, oldPct: +oldV.toFixed(1), newPct: +newV.toFixed(1) };
        drifted.push(`${name}: ${field} ${oldV.toFixed(0)}% -> ${newV.toFixed(0)}% (older half vs newer half)`);
        break;
      }
    }
  }
  entry.summary = out;
  summary[name] = out;
}
await writeAtomic(outPath, JSON.stringify(store, null, 1));
console.log(JSON.stringify(summary, null, 1));
if (drifted.length) console.log("DRIFT DETECTED:\n" + drifted.join("\n"));

// This collector already runs under the ladder watch. Refresh the report
// here so replaying the growing archive never competes with live play.
if (!rebuild) {
  const bench = spawnSync(process.execPath, [join(HERE, "paired-bench.mjs"), "--replays", cacheDir], { encoding: "utf8" });
  if (bench.status === 0) {
    await writeAtomic(join(cacheDir, "strategy-results.txt"), `Updated ${new Date().toISOString()}\n${bench.stderr}${bench.stdout}`);
  } else {
    console.error("Replay comparison was not refreshed:", bench.error?.message ?? bench.stderr);
  }
}
