// Compare both tables of archived, completed human-first four-seat deals.
// No dependencies on a particular version of the strategy or simulator.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const directory = process.argv[2] ?? "data/field";
const cardKey = card => card.wild ? "wild" : `x:${card.color}:${card.shape}`;
const exacts = ["blue", "green", "yellow", "red"].flatMap(color =>
  ["lion", "man", "ox", "eagle"].map(shape => ({ color, shape })));
const deck = [...exacts.map(cardKey), "wild", "wild", "wild"].sort().join(",");
function complete(side) {
  return side?.table?.length === 4 && side.table.every(p => p.isAI === (p.seat !== 0)) &&
    side.rounds?.length === 19 && side.rounds.every((r, i) =>
      r.round === i + 1 && r.card && r.dealerBet?.zone && Number.isFinite(r.dealerBet.amount) &&
      side.table.some(p => p.seat === r.dealerSeat));
}

function summary() {
  return { games: 0, sameRotation: 0, sameCalls: 0, sameCallsAndAmounts: 0,
    rotationSplitWithOneSeatZeroBelowFive: 0, differentOpener: 0, differentOpenerSameCalls: 0,
    firstMismatch: {}, bots: {}, examples: [] };
}
function count(bucket, key) {
  bucket[key] = (bucket[key] ?? 0) + 1;
}
function compare(stats, match, a, b) {
  stats.games++;
  let rotation = true, zones = true, stakes = true;
  const seen = new Set();
  const openingDiffers = a.rounds[0].dealerBet.zone !== b.rounds[0].dealerBet.zone;
  if (openingDiffers) stats.differentOpener++;
  for (const [i, r] of a.rounds.entries()) {
    const s = b.rounds[i];
    const seat = r.dealerSeat;
    if (seat !== s.dealerSeat) {
      if (rotation) {
        count(stats.firstMismatch, r.round);
        const aStack = a.rounds[i - 1]?.tokens?.[0];
        const bStack = b.rounds[i - 1]?.tokens?.[0];
        if ((aStack < 5) !== (bStack < 5)) stats.rotationSplitWithOneSeatZeroBelowFive++;
      }
      rotation = false;
    } else if (seat !== 0) {
      const name = a.table.find(p => p.seat === seat).name;
      const bot = stats.bots[name] ??= { calls: 0, sameZone: 0, sameAmount: 0, onlyWildLeft: 0,
        topCoverage: 0, randomLiveExpected: 0, expectedDiscardedAt15Percent: 0,
        wildWithExactsLeft: 0, secondRound: {},
        sameZoneBeforeRotationSplit: 0, beforeSplit: 0, wild: 0, discarded: 0, amounts: {} };
      bot.calls++;
      const same = r.dealerBet.zone === s.dealerBet.zone;
      bot.sameZone += Number(same);
      bot.sameAmount += Number(r.dealerBet.amount === s.dealerBet.amount);
      if (rotation) {
        bot.beforeSplit++;
        bot.sameZoneBeforeRotationSplit += Number(same);
      }
      if (!same && stats.examples.length < 5) stats.examples.push([match.id, r.round, name, r.dealerBet.zone, s.dealerBet.zone]);
      const live = exacts.filter(c => !seen.has(cardKey(c)));
      if (!live.length) bot.onlyWildLeft++;
      else {
        bot.expectedDiscardedAt15Percent += 0.15 * (1 - live.length / exacts.length);
        if (r.dealerBet.zone === "wild") bot.wildWithExactsLeft++;
        // The remaining multiset is determined by the public prefix.
        const coverage = live.map(c => live.filter(other => other.color === c.color || other.shape === c.shape).length);
        const best = Math.max(...coverage);
        const top = live.filter((_, j) => coverage[j] === best);
        bot.randomLiveExpected += top.length / live.length;
        if (top.some(c => cardKey(c) === r.dealerBet.zone)) bot.topCoverage++;
      }
      if (r.round === 2) {
        const key = cardKey(a.rounds[0].card);
        count(bot.secondRound[key] ??= {}, r.dealerBet.zone);
      }
      if (r.dealerBet.zone === "wild") bot.wild++;
      else if (seen.has(r.dealerBet.zone)) bot.discarded++;
      count(bot.amounts, r.dealerBet.amount);
      zones &&= same;
      stakes &&= r.dealerBet.amount === s.dealerBet.amount;
    }
    seen.add(cardKey(r.card));
  }
  if (rotation) stats.sameRotation++;
  if (rotation && zones) {
    stats.sameCalls++;
    if (stakes) stats.sameCallsAndAmounts++;
    if (openingDiffers) stats.differentOpenerSameCalls++;
  }
}

const groups = {}, ids = new Set();
for (const file of readdirSync(directory).filter(f => /^\d+\.json$/.test(f))) {
  const { match, challenger: a, defender: b } = JSON.parse(readFileSync(join(directory, file), "utf8"));
  if (!match?.id || ids.has(match.id) || !complete(a) || !complete(b)) continue;
  if (a.rounds.map(r => cardKey(r.card)).sort().join(",") !== deck) continue;
  if (!a.table.every(p => !p.isAI || b.table.some(q => q.seat === p.seat && q.name === p.name))) continue;
  if (!a.rounds.every((r, i) => cardKey(r.card) === cardKey(b.rounds[i].card))) continue;
  ids.add(match.id);
  const season = match.season.name;
  compare(groups[season] ??= summary(), match, a, b);
  if (a.userId === 395 || b.userId === 395) compare(groups[season + " Blackstag"] ??= summary(), match, a, b);
}
if (!ids.size) throw Error("No comparable replay pairs");
console.log(JSON.stringify(groups, null, 2));
