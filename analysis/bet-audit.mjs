/* Bet-type audit: every bet we've made across all cached replays, scored
   against the actual winners[] of its round. Extends the owner dashboard
   (which pools 90 days) with per-type, per-phase, rider-split economics.

   Dealer picks are settled separately (they win four ways: exact 10x,
   colour 2x, character 2x, wild-auto 5x/10x) using component compare.

   Usage: node analysis/bet-audit.mjs [--cache .replay-cache] */
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { humanSeat, recordedActions, checkRecordedDelta } from "./replay-round.mjs";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const cacheDir = args.includes("--cache") ? args[args.indexOf("--cache") + 1] : join(HERE, "..", ".replay-cache");
const OUR_USER = 395;

const bucket = () => ({
  staked: 0, net: 0, hits: 0, n: 0,
  add(amount, delta) {
    this.staked += amount;
    this.net += delta;
    this.n++;
    if (delta > 0) this.hits++;
  },
});
const byType = { exact: bucket(), wild: bucket(), colour: bucket(), character: bucket(), wd: bucket(), ad: bucket(), dealer: bucket() };
const byPhase = { early: {}, mid: {}, end: {} };
const phase = (deckLeft) => (deckLeft > 12 ? "early" : deckLeft > 6 ? "mid" : "end");
const phaseType = (p, t) => (byPhase[p][t] ??= bucket());

let matches = 0;
for (const f of readdirSync(cacheDir).filter((x) => x.endsWith(".json"))) {
  let r;
  try { r = JSON.parse(readFileSync(join(cacheDir, f), "utf8")); } catch { continue; }
  const ours = r.challenger?.userId === OUR_USER ? r.challenger : r.defender;
  if (!ours?.rounds?.length) continue;
  matches += 1;
  const mySeat = humanSeat(ours);
  for (const rd of ours.rounds) {
    const ph = phase(20 - rd.round);
    const actions = recordedActions(rd, mySeat);
    checkRecordedDelta(rd, mySeat, actions, f);
    for (const { bet, delta, dealer } of actions) {
      const prefix = bet.zone.split(":")[0];
      const type = dealer ? "dealer" : ({ x: "exact", c: "colour", s: "character" }[prefix] ?? prefix);
      byType[type].add(bet.amount, delta);
      phaseType(ph, type).add(bet.amount, delta);
    }
  }
}

const fmt = (b) => `${String(b.n).padStart(4)} | ${String(Math.round(b.staked)).padStart(9)} | ${(100 * b.hits / Math.max(1, b.n)).toFixed(1).padStart(5)}% | ${String(Math.round(b.net)).padStart(10)} | ${(b.staked ? (100 * b.net / b.staked).toFixed(1) : "0").padStart(7)}%`;
console.log(`matches: ${matches}\n`);
console.log("type      bets |     staked |  hit% |        net |     ROI");
for (const [t, b] of Object.entries(byType)) console.log(`${t.padEnd(9)} ${fmt(b)}`);
console.log("\nby phase:");
for (const [p, types] of Object.entries(byPhase)) {
  console.log(`-- ${p} (deckLeft ${p === "early" ? "13-19" : p === "mid" ? "7-12" : "1-6"})`);
  for (const [t, b] of Object.entries(types)) console.log(`  ${t.padEnd(9)} ${fmt(b)}`);
}
