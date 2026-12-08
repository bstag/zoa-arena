/* Race mid-press (several multipliers) vs live integer-dealer on real decks. */
import { readFileSync } from "node:fs";
import { playGame } from "../sim/simulate.mjs";

const decks = readFileSync(new URL("../agent/decks.jsonl", import.meta.url), "utf8")
  .split("\n").filter(Boolean).map(JSON.parse).slice(0, 216);
const live = await import("../variants/integer-dealer.mjs");
const mults = [1.5, 2, 3];

const med = (x) => x.slice().sort((a, b) => a - b)[Math.floor(x.length / 2)];
const p10 = (x) => x.slice().sort((a, b) => a - b)[Math.floor(x.length / 10)];

const base = decks.map((d) => playGame(d.deckSeed, live).tokens);
console.log(`live integer-dealer: median ${med(base).toLocaleString()}  p10 ${p10(base).toLocaleString()}`);

for (const m of mults) {
  process.env.MID_MULT = String(m);
  const mod = await import(`../variants/mid-press.mjs?m=${m}`);
  const res = decks.map((d) => playGame(d.deckSeed, mod).tokens);
  let hi = 0, lo = 0;
  for (let i = 0; i < base.length; i++) {
    if (res[i] > base[i]) hi++;
    else if (res[i] < base[i]) lo++;
  }
  console.log(`mid-press x${m}: H2H higher ${hi} / lower ${lo}  |  median ${med(res).toLocaleString()}  p10 ${p10(res).toLocaleString()}`);
}
