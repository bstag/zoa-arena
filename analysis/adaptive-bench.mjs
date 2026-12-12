// node analysis/adaptive-bench.mjs data/field 2048 [after-match-id] [--validation]
// Replay each arm before reading the opponent's comparison result.
import { adaptiveGame, names as primary, followups } from "./adaptive-policies.mjs";
import { verifiedMatches, replayStrategy, RotationMismatch, humanSeat } from "./replay-round.mjs";
import { sampleSchedule } from "./house-schedule.mjs";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import * as bridge9 from "../variants/bridge9.mjs";
import * as integerPlayer from "../variants/integer-player.mjs";
import * as finish from "../variants/kelly-finish.mjs";
import * as utility from "../variants/utility-dealer.mjs";

import * as base from "../variants/integer-dealer.mjs";
import * as halfRisk from "../variants/half-risk-dealer.mjs";
import * as logDealer from "../variants/dealer-log.mjs";
import * as fiveChip from "../variants/integer-dealer-five-chip.mjs";

const extended = process.argv[5] === "--validation";
const names = extended ? followups : primary;
const n = Number(process.argv[3] ?? 0), cutoff = Number(process.argv[4] ?? 0);
if (![n,cutoff].every(x => Number.isSafeInteger(x) && x >= 0)) throw Error("Invalid count or cutoff");
const rows = [], excluded = [];
function evaluate(play) {
  const { policies, diagnostics } = adaptiveGame(extended);
  const scores = {};
  for (const name of names) scores[name] = play(policies[name]).tokens;
  return { scores, ...diagnostics };
}

const games = verifiedMatches(process.argv[2] ?? "data/field")
  .filter(x => x.match.id > cutoff && humanSeat(x.side) === 0 && x.side.table.length === 4)
  .sort((a,b) => Date.parse(a.match.resolvedAt) - Date.parse(b.match.resolvedAt));
for (const { side, file, match, opponent, otherSide } of games) {
  const group = match.season.name;
  try {
    const result = evaluate(p => replayStrategy(side,p,file));
    rows.push({ group, id: match.id, ...result, opponent, rival: otherSide.userId,
      other8: otherSide.rounds[7].tokens[humanSeat(otherSide)] });
  } catch (e) {
    if (!(e instanceof RotationMismatch)) throw e;
    excluded.push({ group, id: match.id, reason: e.message });
  }
}
const alternate = { bets: base.bets, dealerPick(g) {
  const pick = base.dealerPick(g);
  return g.round === 1 ? { zone: "x:green:eagle", amount: 101 } : pick;
} };
const rivals = { bridge9, integerPlayer, finish, utility };
if (extended) Object.assign(rivals, { alternate, fiveChip, halfRisk, logDealer });
for (let i=0; i<n; i++) {
  const seed = (extended ? "adaptive-test-2-" : "adaptive-new-1-") + i;
  const schedule = sampleSchedule(seed, deckFromSeed(seed));
  const play = p => playGame(seed, p, 4, 0, schedule);
  const result = evaluate(play);
  const rival = Object.keys(rivals)[i % Object.keys(rivals).length];
  const other = play(rivals[rival]);
  rows.push({ group: "synthetic", id: seed, ...result, rival, opponent: other.tokens, other8: other.trace[7].tokens });
}
function summarize(batch) {
  const size = batch.length;
  const count = f => batch.filter(f).length;
  const result = (r,k) => Math.sign(r.scores[k] - r.opponent);
  const policies = {};
  for (const name of names) {
    const scores = batch.map(r => r.scores[name]).sort((a,b) => a-b);
    const diffs = batch.map(r => (result(r,name) - result(r,"fixed")) / 2);
    const mean = diffs.reduce((s,x) => s+x,0) / size;
    const se = Math.sqrt(diffs.reduce((s,x) => s+(x-mean)**2,0) / (size*(size-1)));
    const log = batch.reduce((s,r) => s + Math.log((1+r.scores[name])/(1+r.scores.fixed)),0) / size;
    policies[name] = {
      wlt: [1,-1,0].map(x => count(r => result(r,name) === x)),
      gained: count(r => result(r,name)>0 && result(r,"fixed")<=0),
      lost: count(r => result(r,name)<=0 && result(r,"fixed")>0),
      acted: count(r => !!r.changed[name]), different: count(r => r.scores[name] !== r.scores.fixed),
      pointsPct: mean*100, margin95: size > 1 ? 196*se : null,
      p10: scores[Math.floor(size/10)], growthPct: 100*Math.expm1(log),
    };
  }
  // Pair a control win with a control loss. How often does the opening
  // round-nine metric rank the winning game higher? Ignore tied games.
  const wins = batch.filter(r => result(r,"integer") > 0), losses = batch.filter(r => result(r,"integer") < 0);
  function auc(metric) {
    if (!wins.length || !losses.length) return null;
    let sum = 0;
    for (const w of wins) for (const l of losses) sum += (1 + Math.sign(metric(w) - metric(l)))/2;
    return sum / wins.length / losses.length;
  }
  const metrics = {
    chips: r => r.states[9].stack,
    rank: r => r.states[9].rank,
    ratio: r => r.states[9].stack / Math.max(1,r.states[9].median),
  };
  if (extended) metrics.wideRank = r => r.states[9].wideRank;
  return { size, policies, auc: Object.fromEntries(Object.entries(metrics).map(([k,f]) => [k,auc(f)])) };
}
const season = rows.filter(r => r.group === "Agent Season 1");
const groups = { season, recent: season.slice(-Math.ceil(season.length/3)),
  older: rows.filter(r => r.group === "Agent Season 0"),
  synthetic: rows.filter(r => r.group === "synthetic"),
  bottom: season.filter(r => r.states[9].rank <= 0.2),
  top: season.filter(r => r.states[9].rank >= 0.8) };
for (const name of Object.keys(rivals)) groups[name] = groups.synthetic.filter(r => r.rival === name);
const reports = Object.fromEntries(Object.entries(groups).filter(([,rs]) => rs.length)
  .map(([name,rs]) => [name, summarize(rs)]));
if (!Object.keys(reports).length) throw Error("No eligible games");
console.log(JSON.stringify({ reports, rows, excluded }));
