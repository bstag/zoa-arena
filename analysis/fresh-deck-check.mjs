/* Match the simulator to recorded deals, then compare chip scores on fresh
   paired shuffles. Run: node analysis/fresh-deck-check.mjs [count] [cache] */
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { humanSeat, recordedActions, replayGroup, verifiedMatches } from "./replay-round.mjs";
import { playerWinners } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import * as dealerCover from "../variants/dealer-cover.mjs";
import * as twoCardFloor from "../variants/two-card-floor.mjs";
import * as jointKelly from "../variants/joint-kelly.mjs";
import * as kellyFinish from "../variants/kelly-finish.mjs";

const strategies = { "dealer-cover": dealerCover, "two-card-floor": twoCardFloor,
  "joint-kelly": jointKelly, "kelly-finish": kellyFinish };
const count = Number(process.argv[2] ?? 4096);
if (!Number.isSafeInteger(count) || count < 1) throw new Error("Deck count must be a positive integer");
const cache = process.argv[3] ?? fileURLToPath(new URL("../.replay-cache", import.meta.url));
const games = verifiedMatches(cache);
if (!games.length) throw new Error("No verified ladder matches for calibration");

const cardKey = ({ wild, color, shape }) => wild ? "wild" : color + "/" + shape;
const deals = new Set();
const outcomes = [];
let matchingCards = 0, matchingDecks = 0, rounds = 0, sameDealer = 0, sameHouseZone = 0, bothHouse = 0, settlements = 0;
for (const { side, otherSide, file, match, opponent } of games) {
  for (const table of [side, otherSide]) {
    for (const rd of table.rounds) {
      const where = `${file}, round ${rd.round}`;
      assert.deepEqual(new Set(playerWinners(rd.card, rd.dealerBet)), new Set(rd.winners), where);
      for (const { seat } of Object.values(table.table)) {
        const delta = recordedActions(rd, seat).reduce((sum, action) => sum + action.delta, 0);
        assert.equal(delta, rd.deltas[seat] ?? 0, `${where}, seat ${seat}`);
      }
      settlements++;
    }
  }
  const seat = humanSeat(side);
  const size = Object.keys(side.table).length;
  const observedDeal = side.rounds.map((r) => cardKey(r.card)).join(",");
  deals.add(observedDeal);
  const paired = replayGroup(side, strategies, file);
  for (const [name, strat] of Object.entries(strategies)) {
    const sim = playGame(match.seed, strat, size, seat);
    if (strat === dealerCover) {
      matchingDecks += Number(sim.trace.map((r) => cardKey(r.card)).join(",") === observedDeal);
      side.rounds.forEach((r, i) => {
        const t = sim.trace[i];
        rounds++;
        if (cardKey(r.card) === cardKey(t.card)) matchingCards++;
        if (r.dealerSeat === t.dealerBet.seat) sameDealer++;
        if (r.dealerSeat !== seat && !t.isDealer) {
          bothHouse++;
          if (r.dealerBet.zone === t.dealerBet.zone) sameHouseZone++;
        }
      });
    }
    if (!paired) continue;
    const exact = paired[name].tokens;
    outcomes.push({ name, season: match.season.name, exact: Math.sign(exact - opponent), sim: Math.sign(sim.tokens - opponent) });
  }
}
console.log(`Decks reproduced ${matchingDecks}/${games.length}; matching cards ${matchingCards}/${rounds}; validated winning zones and every seat delta on ${settlements} table-rounds; same dealer seat ${sameDealer}/${rounds}; same zone when both dealers are house ${sameHouseZone}/${bothHouse}.`);
if (!outcomes.length) throw new Error("No compatible rotations");
if (matchingDecks !== games.length) throw new Error("Shuffle does not reproduce all archived deals");
for (const season of ["All", ...new Set(outcomes.map((x) => x.season))]) {
  console.log(`\n${season} calibration against recorded opponent final scores`);
  console.log("strategy       exact W/L/T    sim W/L/T    same outcome    sim higher/lower outcome");
  for (const name of Object.keys(strategies)) {
    const rows = outcomes.filter((x) => x.name === name && (season === "All" || season === x.season));
    const record = (field) => [1, -1, 0].map((v) => rows.filter((x) => x[field] === v).length).join("/");
    const higher = rows.filter((x) => x.sim > x.exact).length;
    const lower = rows.filter((x) => x.sim < x.exact).length;
    console.log(`${name.padEnd(15)}${record("exact")}   ${record("sim")}   ${rows.length - higher - lower}/${rows.length}   ${higher}/${lower}`);
  }
}

const finals = Object.fromEntries(Object.keys(strategies).map((name) => [name, []]));
let finishOpportunities = 0;
for (let i = 0; i < count; i++) {
  const seed = `zoa-20261201-fresh-calibration-v1-${i}`;
  for (const [name, strat] of Object.entries(strategies)) {
    const sim = playGame(seed, strat, 4, 0);
    if (strat === dealerCover) {
      const key = sim.trace.map((r) => cardKey(r.card)).join(",");
      if (deals.has(key)) throw new Error(`Duplicate deck for ${seed}`);
      deals.add(key);
      const penultimate = sim.trace[17];
      if (!penultimate.isDealer && penultimate.history.filter((c) => c.wild).length === 2) finishOpportunities++;
    }
    finals[name].push(sim.tokens);
  }
}
console.log(`\n${count} distinct fresh shuffles, four seats, agent deals first. Paired chip scores against Dealer Cover.`);
console.log("strategy       higher/lower/tied    p10    median");
const base = finals["dealer-cover"];
for (const [name, scores] of Object.entries(finals)) {
  const higher = scores.filter((score, i) => score > base[i]).length;
  const lower = scores.filter((score, i) => score < base[i]).length;
  const sorted = [...scores].sort((a, b) => a - b);
  const median = (sorted[Math.floor((count - 1) / 2)] + sorted[Math.floor(count / 2)]) / 2;
  console.log(`${name.padEnd(15)}${higher}/${lower}/${count - higher - lower}   ${sorted[Math.floor(count / 10)]}   ${median}`);
}
const joint = finals["joint-kelly"];
const finish = finals["kelly-finish"];
const higher = finish.filter((x, i) => x > joint[i]).length;
const lower = finish.filter((x, i) => x < joint[i]).length;
console.log(`Kelly Finish versus Joint Kelly: ${higher}/${lower}/${count - higher - lower} higher/lower/tied; ${finishOpportunities} deals reached the two-card player condition.`);
