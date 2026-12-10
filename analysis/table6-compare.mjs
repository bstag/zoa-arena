// 6-seat tournament-table comparison: integer-dealer vs challengers on the
// real deck corpus, mimicking Agent Cup table shape (6 seats, dealer rotation
// every 6th round instead of every 4th).
process.argv.splice(2, 0, "--table", "6");
const { playGame } = await import("../sim/simulate.mjs");
import { readFileSync } from "node:fs";

const decks = readFileSync(new URL("../agent/decks.jsonl", import.meta.url), "utf8")
  .split("\n").filter(Boolean).map(JSON.parse);
const strategies = {
  "integer-dealer": await import("../variants/integer-dealer.mjs"),
  "five-chip-player": await import("../variants/integer-dealer-five-chip.mjs"),
  "drawdown-kelly": await import("../variants/drawdown-kelly.mjs"),
  "conviction": await import("../variants/conviction.mjs"),
};
const scores = {};
for (const [name, mod] of Object.entries(strategies)) {
  const s = decks.map((d) => playGame(d.deckSeed, mod).tokens);
  scores[name] = s;
  const sorted = [...s].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const p10 = sorted[Math.floor(sorted.length * 0.1)];
  const profitable = (100 * s.filter((x) => x >= 250).length / s.length).toFixed(1);
  console.log(`${name.padEnd(15)} median ${median.toLocaleString().padStart(12)}  p10 ${p10.toLocaleString().padStart(10)}  profitable ${profitable}%`);
}
// Compare against the historical five-chip player on the same decks.
const base = scores["five-chip-player"];
for (const [name, s] of Object.entries(scores)) {
  if (name === "five-chip-player") continue;
  const hi = s.filter((x, i) => x > base[i]).length;
  const lo = s.filter((x, i) => x < base[i]).length;
  console.log(`H2H vs five-chip-player: ${name} higher ${hi}, lower ${lo}`);
}
