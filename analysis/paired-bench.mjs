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
import * as portfolio from "../variants/portfolio-cover.mjs";
import * as halfRisk from "../variants/half-risk-dealer.mjs";

const strategies = { conviction, "dealer-log": dealer, "cover-floor": cover, "player-growth": player,
  "dealer-cover": combined, "portfolio-cover": portfolio, "half-risk-dealer": halfRisk };

function outcome(ours, theirs) {
  if (ours === theirs) return "T";
  return ours > theirs ? "W" : "L";
}

function replayChanges(cases, scores, showMatches) {
  const transitions = { W: { W: 0, L: 0, T: 0 }, L: { W: 0, L: 0, T: 0 }, T: { W: 0, L: 0, T: 0 } };
  cases.forEach(({ side, opponent, file }, i) => {
    const before = outcome(side.score, opponent);
    const after = outcome(scores[i], opponent);
    transitions[before][after]++;
    if (showMatches && before !== after) console.log(`    ${file} ${before}->${after}: ${side.score} -> ${scores[i]}, opponent ${opponent}`);
  });
  for (const [from, to] of Object.entries(transitions)) {
    console.log(`    recorded ${from} -> candidate W/L/T: ${to.W}/${to.L}/${to.T}`);
  }
}

function report(label, cases, score, showMatches = false) {
  if (!cases.length) throw new Error(`No eligible decks in ${label}`);
  const baseline = cases.map((entry) => score(entry, conviction));
  console.log(`\n${label} (${cases.length} ${cases[0].opponent != null ? "matches" : "paired decks"})`);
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
    console.log(`${name.padEnd(20)}${higher} ${lower} ${tied}   ${sorted[Math.floor(sorted.length / 10)]}   ${median}${opponent}`);
    if (opponent) replayChanges(cases, scores, showMatches);
  }
}

function scoreProfileReport(seeds) {
  const profiles = JSON.parse(readFileSync(new URL("../opponents.json", import.meta.url), "utf8"));
  const samples = new Map();
  for (const profile of Object.values(profiles)) {
    for (const sample of Object.values(profile.samples ?? {})) {
      if (sample.matchId != null && Number.isFinite(sample.score) && typeof sample.won === "boolean") samples.set(sample.matchId, sample);
    }
  }
  const thresholds = (won) => [...samples.values()].filter((s) => s.won === won).map((s) => s.score);
  const winners = thresholds(true), losers = thresholds(false);
  if (!winners.length || !losers.length) throw new Error("Both opponent score groups are required");
  const cases = seeds.map((seed) => ({ seed, seat: 0 }));
  const fresh = Array.from({ length: 512 }, (_, i) => ({ seed: `zoa-dec01-profile-check-${i}`, seat: i % 4 }));
  const scoresFor = (cases, strat) => cases.map(({ seed, seat }) => playGame(seed, strat, 4, seat).tokens);
  const exceed = (scores, targets) => {
    const count = scores.reduce((sum, x) => sum + targets.filter((t) => x > t).length, 0);
    return (100 * count / (scores.length * targets.length)).toFixed(1) + "%";
  };
  for (const [label, deals] of [["harvested comparison decks", cases], ["fresh synthetic decks, rotating seats", fresh]]) {
    const baseline = scoresFor(deals, combined);
    console.log(`\n${deals.length} ${label}; unmatched historical scores from ${winners.length} opposing winners and ${losers.length} opposing losers`);
    console.log("strategy            higher/lower/tied vs dealer-cover   above winner scores   above loser scores");
    for (const [name, strategy] of Object.entries(strategies)) {
      const scores = strategy === combined ? baseline : scoresFor(deals, strategy);
      const higher = scores.filter((x, i) => x > baseline[i]).length;
      const lower = scores.filter((x, i) => x < baseline[i]).length;
      console.log(`${name.padEnd(20)}${higher}/${lower}/${scores.length - higher - lower}   ${exceed(scores, winners)}   ${exceed(scores, losers)}`);
    }
  }
}

const [flag, dir, detail] = process.argv.slice(2);
if (flag === "--replays" && dir) {
  const cases = [];
  const seen = new Set();
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const replay = JSON.parse(readFileSync(join(dir, file), "utf8"));
    if (!replay.challenger || !replay.defender) continue;
    const sides = [replay.challenger, replay.defender];
    const side = sides.find((s) => s?.userId === 395);
    const opponent = sides.find((s) => s && s !== side)?.score;
    if (!side) continue;
    if (sides.some((s) => s.rounds?.length !== 19 || !Number.isFinite(s.score))) {
      console.warn(`Excluded ${file}: incomplete match`);
      continue;
    }
    const deck = (rounds) => rounds.map(({ card }) => card.wild ? "wild" : `${card.color}/${card.shape}`).join(",");
    if (deck(sides[0].rounds) !== deck(sides[1].rounds)) {
      console.warn(`Excluded ${file}: different deals`);
      continue;
    }
    // Keep separate matches against different opponents on the same deal.
    const key = String(replay.match?.id ?? JSON.stringify([replay.challenger.userId, replay.defender.userId,
      side.rounds.map((r) => r.card.wild ? "wild" : [r.card.color, r.card.shape]), opponent, side.score]));
    if (seen.has(key)) continue;
    const errors = [];
    for (const player of sides) {
      const seat = humanSeat(player);
      if (player.rounds.some((rd) => !rd.deltas)) {
        errors.push(`${player.name}: missing round deltas`);
        continue;
      }
      const total = player.rounds.reduce((balance, rd) => balance + (rd.deltas[seat] ?? 0), 250);
      if (total !== player.score) errors.push(`${player.name}: reconstructed ${total}, recorded ${player.score}`);
    }
    if (errors.length) {
      console.warn(`Excluded ${file}: ${errors.join(", ")}`);
      continue;
    }
    seen.add(key);
    cases.push({ side, file, opponent });
  }
  report("Settled ladder replays", cases, ({ side, file }, strat) => replayStrategy(side, strat, file).tokens, detail === "--matches");
} else {
  if (flag && flag !== "--profiles") throw new Error("Usage: node analysis/paired-bench.mjs [--profiles | --replays DIRECTORY [--matches]]");
  const rows = readFileSync(new URL("../agent/decks.jsonl", import.meta.url), "utf8").trim().split("\n")
    .map((line) => JSON.parse(line)).sort((a, b) => a.at.localeCompare(b.at) || a.gameId.localeCompare(b.gameId));
  const seeds = [...new Set(rows.map((r) => r.deckSeed))];
  if (seeds.length < 216) throw new Error("The reference split requires 216 distinct harvested decks");
  if (flag === "--profiles") {
    scoreProfileReport(seeds.slice(144, 216));
  } else {
    const simulate = ({ seed, seat }, strategy) => playGame(seed, strategy, 4, seat).tokens;
    const firstSeat = (seed) => ({ seed, seat: 0 });
    report("Training, first 144 harvested decks", seeds.slice(0, 144).map(firstSeat), simulate);
    report("Holdout, next 72 harvested decks", seeds.slice(144, 216).map(firstSeat), simulate);
    if (seeds.length > 216) report("Later harvested decks", seeds.slice(216).map(firstSeat), simulate);
    const synthetic = Array.from({ length: 512 }, (_, i) => ({ seed: `zoa-independent-seat-v1-${i}`, seat: i % 4 }));
    report("Synthetic check, alternating through all four seats", synthetic, simulate);
  }
}
