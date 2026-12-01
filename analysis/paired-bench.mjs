/* Compare opt-in challengers with Conviction on identical decks and seats.
   Pass --replays DIRECTORY to score against recorded ladder opponents. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { playGame } from "../sim/simulate.mjs";
import { humanSeat, replayStrategy } from "./replay-round.mjs";
import * as conviction from "../variants/conviction.mjs";
import * as dealer from "../variants/dealer-log.mjs";
import * as cover from "../variants/cover-floor.mjs";
import * as player from "../variants/player-growth.mjs";
import * as combined from "../variants/dealer-cover.mjs";

const strategies = { conviction, "dealer-log": dealer, "cover-floor": cover, "player-growth": player, "dealer-cover": combined };

function report(label, cases, score) {
  if (!cases.length) throw new Error(`No eligible decks in ${label}`);
  const baseline = cases.map((entry) => score(entry, conviction));
  console.log(`\n${label} (${cases.length} paired decks)`);
  console.log("strategy       higher lower tied   p10   median" + (cases[0].opponent != null ? "   opponent W/L/T" : ""));
  for (const [name, strategy] of Object.entries(strategies)) {
    const scores = strategy === conviction ? baseline : cases.map((entry) => score(entry, strategy));
    const higher = scores.filter((x, i) => x > baseline[i]).length;
    const lower = scores.filter((x, i) => x < baseline[i]).length;
    const tied = scores.length - higher - lower;
    let opponent = "";
    if (cases[0].opponent != null) {
      const wins = scores.filter((x, i) => x > cases[i].opponent).length;
      const losses = scores.filter((x, i) => x < cases[i].opponent).length;
      opponent = `   ${wins}/${losses}/${scores.length - wins - losses}`;
    }
    const sorted = [...scores].sort((a, b) => a - b);
    const median = (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
    console.log(`${name.padEnd(15)}${higher} ${lower} ${tied}   ${sorted[Math.floor(sorted.length / 10)]}   ${median}${opponent}`);
  }
}

const [flag, dir] = process.argv.slice(2);
if (flag === "--replays" && dir) {
  const cases = [];
  const seen = new Set();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const replay = JSON.parse(readFileSync(join(dir, file), "utf8"));
    const sides = [replay.challenger, replay.defender];
    const side = sides.find((s) => s?.userId === 395);
    const opponent = sides.find((s) => s && s !== side)?.score;
    if (side?.rounds?.length !== 19 || !Number.isFinite(opponent)) continue;
    const key = side.rounds.map(({ card }) => card.wild ? "wild" : `${card.color}:${card.shape}`).join("/");
    if (seen.has(key)) continue;
    const seat = humanSeat(side);
    if (side.rounds.some((rd) => !rd.deltas)) throw new Error(`${file}: missing recorded deltas`);
    const total = side.rounds.reduce((balance, rd) => balance + (rd.deltas[seat] ?? 0), 250);
    if (total !== side.score) throw new Error(`${file}: round deltas reconstruct ${total}, recorded final score ${side.score}`);
    seen.add(key);
    cases.push({ side, file, opponent });
  }
  report("Settled ladder replays", cases, ({ side, file }, strat) => replayStrategy(side, strat, file).tokens);
} else {
  if (flag) throw new Error("Usage: node analysis/paired-bench.mjs [--replays DIRECTORY]");
  const rows = readFileSync(new URL("../agent/decks.jsonl", import.meta.url), "utf8").trim().split("\n")
    .map((line) => JSON.parse(line)).sort((a, b) => a.at.localeCompare(b.at) || a.gameId.localeCompare(b.gameId));
  const seeds = [...new Set(rows.map((r) => r.deckSeed))];
  if (seeds.length < 216) throw new Error("The reference split requires 216 distinct harvested decks");
  const simulate = ({ seed, seat }, strategy) => playGame(seed, strategy, 4, seat).tokens;
  const firstSeat = (seed) => ({ seed, seat: 0 });
  report("Training, first 144 harvested decks", seeds.slice(0, 144).map(firstSeat), simulate);
  report("Holdout, next 72 harvested decks", seeds.slice(144, 216).map(firstSeat), simulate);
  if (seeds.length > 216) report("Later harvested decks", seeds.slice(216).map(firstSeat), simulate);
  const synthetic = Array.from({ length: 512 }, (_, i) => ({ seed: `zoa-independent-seat-v1-${i}`, seat: i % 4 }));
  report("Synthetic check, alternating through all four seats", synthetic, simulate);
}
