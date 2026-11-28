/* Strategy comparison on REAL harvested decks.
   decks.jsonl holds (gameId, deckSeed) pairs from practice tables — the
   provably-fair shuffle reconstructs the exact deck. Simulate every strategy
   on every deck (house-fill table), rank by win count and mean/median.
   Usage: node analysis/deck-compare.mjs [strategyA] [strategyB] ... */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deckFromSeed, playGame } from "../sim/simulate.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const strategies = args.length ? args : ["../variants/no-leak.mjs", "../variants/conviction.mjs", "../variants/top2.mjs"];
const logPath = join(HERE, "..", "agent", "decks.jsonl");
const decks = existsSync(logPath)
  ? readFileSync(logPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l))
  : [];
if (!decks.length) { console.error("no decks harvested yet"); process.exit(1); }

const loaded = [];
for (const s of strategies) {
  const mod = await import(s);
  loaded.push({ name: s.split("/").pop().replace(".mjs", ""), s, mod });
}
const results = loaded.map((l) => ({ name: l.name, scores: [] }));

decks.forEach((d, i) => {
  const deck = deckFromSeed(d.deckSeed);
  loaded.forEach((l, j) => {
    const { tokens } = playGame(d.deckSeed, l.mod);
    results[j].scores.push(tokens);
  });
});

const median = (a) => { const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
console.log(`decks: ${decks.length}\n`);
for (const r of results) {
  const s = r.scores;
  const wins = s.filter((x) => x > 250).length;
  console.log(`${r.name.padEnd(12)} median ${median(s).toLocaleString().padStart(12)}  mean ${Math.round(s.reduce((a, b) => a + b, 0) / s.length).toLocaleString().padStart(14)}  p10 ${median(s.filter((x) => x <= median(s) ? x : 0)) ? "" : ""}${Math.round([...s].sort((a, b) => a - b)[Math.floor(s.length * 0.1)]).toLocaleString().padStart(10)}  profitable ${(100 * s.filter((x) => x >= 250).length / s.length).toFixed(1)}%`);
}
// head-to-head: fraction of decks each strategy scores strictly highest
const names = results.map((r) => r.name);
const best = {};
for (const r of results) best[r.name] = 0;
for (let i = 0; i < decks.length; i++) {
  let top = -1, winners = [];
  for (const r of results) if (r.scores[i] > top) { top = r.scores[i]; winners = [r.name]; }
  else if (r.scores[i] === top) winners.push(r.name);
  winners.forEach((w) => best[w] += 1 / winners.length);
}
console.log("\ndecks where strategy scores highest (split ties):");
for (const [n, c] of Object.entries(best)) console.log(`  ${n.padEnd(12)} ${c.toFixed(1)} (${(100 * c / decks.length).toFixed(0)}%)`);
