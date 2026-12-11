/* Compare challengers on identical decks and seats.
   Pass --replays DIRECTORY to score against recorded ladder opponents.
   Optionally use --strategies integer-dealer,integer-five-chip to restrict the paired set. */
import { readFileSync } from "node:fs";
import { playGame } from "../sim/simulate.mjs";
import { verifiedMatches, replayGroup } from "./replay-round.mjs";
import * as conviction from "../variants/conviction.mjs";
import * as dealer from "../variants/dealer-log.mjs";
import * as cover from "../variants/cover-floor.mjs";
import * as player from "../variants/player-growth.mjs";
import * as combined from "../variants/dealer-cover.mjs";
import * as portfolio from "../variants/portfolio-cover.mjs";
import * as halfRisk from "../variants/half-risk-dealer.mjs";
import * as jointKelly from "../variants/joint-kelly.mjs";
import * as utilityDealer from "../variants/utility-dealer.mjs";
import * as twoCardFloor from "../variants/two-card-floor.mjs";
import * as kellyFinish from "../variants/kelly-finish.mjs";
import * as bridgeDealer from "../variants/bridge-dealer.mjs";
import * as integerDealer from "../variants/integer-dealer.mjs";
import * as targetEndgame from "../variants/target-endgame.mjs";
import * as drawdownKelly from "../variants/drawdown-kelly.mjs";
import * as lookaheadDealer from "../variants/lookahead-dealer.mjs";
import * as original from "../agent/strategy.mjs";
import * as fiveChip from "../variants/integer-dealer-five-chip.mjs";
import * as integerPlayer from "../variants/integer-player.mjs";
import * as converged from "../variants/converged-kelly.mjs";
import * as midPress from "../variants/mid-press.mjs";

const strategies = { conviction, original, "integer-five-chip": fiveChip, "integer-player": integerPlayer,
  "converged-kelly": converged, "mid-press": midPress, "dealer-log": dealer, "cover-floor": cover, "player-growth": player,
  "dealer-cover": combined, "portfolio-cover": portfolio, "half-risk-dealer": halfRisk,
  "joint-kelly": jointKelly, "utility-dealer": utilityDealer, "two-card-floor": twoCardFloor, "kelly-finish": kellyFinish,
  "bridge-dealer": bridgeDealer, "integer-dealer": integerDealer, "target-endgame": targetEndgame,
  "drawdown-kelly": drawdownKelly, "lookahead-dealer": lookaheadDealer };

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

function report(label, cases, score, showMatches = false, selected = strategies) {
  if (!cases.length) throw new Error(`No eligible decks in ${label}`);
  const [reference, policy] = Object.entries(selected)[0];
  const baseline = cases.map((entry) => score(entry, policy, reference));
  console.log(`\n${label} (${cases.length} ${cases[0].opponent != null ? "matches" : "paired decks"})`);
  console.log(`strategy vs ${reference}   higher lower tied   p10   median` + (cases[0].opponent != null ? "   opponent W/L/T" : ""));
  for (const [name, strategy] of Object.entries(selected)) {
    const scores = strategy === policy ? baseline : cases.map((entry) => score(entry, strategy, name));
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

const [flag, dir, ...options] = process.argv.slice(2);
if (flag === "--replays" && dir) {
  const seasonAt = options.indexOf("--season");
  const season = options[seasonAt + 1];
  if (seasonAt >= 0 && (!season || season.startsWith("--"))) throw new Error("--season requires a season name");
  const cases = verifiedMatches(dir).filter(({ match }) => seasonAt < 0 || match?.season?.name === season);
  const choice = options.indexOf("--strategies");
  const names = choice < 0 ? Object.keys(strategies) : (options[choice + 1] ?? "").split(",");
  const selected = Object.fromEntries(names.map(name => {
    if (!Object.hasOwn(strategies, name)) throw new Error(`Unknown strategy "${name}". Choose from ${Object.keys(strategies).join(", ")}`);
    return [name, strategies[name]];
  }));
  const paired = [];
  for (const entry of cases) {
    const group = replayGroup(entry.side, selected, entry.file);
    if (group) paired.push({ ...entry, scores: Object.fromEntries(Object.entries(group).map(([k, r]) => [k, r.tokens])) });
  }
  console.log(`Compatible dealer rotation: ${paired.length}/${cases.length} verified matches across ${Object.keys(selected).length} strategies`);
  report(seasonAt < 0 ? "Settled ladder replays" : season, paired, (entry, _, name) => entry.scores[name], options.includes("--matches"), selected);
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
