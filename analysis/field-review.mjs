// node analysis/field-review.mjs .replay-cache [ISO timestamp ending the earlier batch]
import { verifiedMatches, humanSeat, replayGroup } from "./replay-round.mjs";
import { remaining } from "../agent/strategy.mjs";
import { playerWinners, settleWinningBet } from "../sim/engine.mjs";
import * as integerDealer from "../variants/integer-dealer.mjs";
import * as bridge from "../variants/bridge-dealer.mjs";
import * as player from "../variants/integer-player.mjs";
import * as converged from "../variants/converged-kelly.mjs";
import * as joint from "../variants/joint-kelly.mjs";
import * as cover from "../variants/dealer-cover.mjs";
import * as cautious from "../variants/drawdown-kelly.mjs";
import * as target from "../variants/target-endgame.mjs";
import * as conviction from "../variants/conviction.mjs";

const cutoff = Date.parse(process.argv[3] ?? "2026-12-01T14:42:00.091Z");
if (!Number.isFinite(cutoff)) throw new Error("Invalid cutoff date");
const games = verifiedMatches(process.argv[2] ?? ".replay-cache");
const strategies = {
  "Integer Dealer": integerDealer, "Bridge Dealer": bridge, "Integer Player": player,
  "Converged Kelly": converged, "Joint Kelly": joint, "Dealer Cover": cover,
  "Drawdown Kelly": cautious, "Target Endgame": target, Conviction: conviction,
  "Bridge through round 9": { ...integerDealer, dealerPick(g) {
    return g.round <= 9 ? bridge.dealerPick(g) : integerDealer.dealerPick(g);
  } },
};
const profiles = new Map();
const records = [];
const balanceMatches = [];
const lossCheckpoints = [8, 12, 16, 17, 18].map(round => ({ round, ahead: 0, tied: 0, behind: 0 }));

function profile(table, p) {
  const seat = humanSeat(table);
  const history = [];
  let stack = 250;
  for (const r of table.rounds) {
    const left = remaining(history);
    if (r.dealerSeat === seat) {
      p.deals++;
      if (r.dealerBet.zone.startsWith("x:") && !left[r.dealerBet.zone]) p.drawnCalls++;
    } else {
      const bets = r.bets.filter(b => b.seat === seat);
      if (r.round <= 8) {
        p.early++;
        if (!bets.length) p.passes++;
      }
      if (bets.length) {
        const stake = bets.reduce((v, b) => v + b.amount, 0);
        if (stack <= 0 || stake > stack) throw new Error(`Invalid stake for ${table.name}, round ${r.round}`);
        p.active++;
        p.exposure += stake / stack;
        if (r.round >= 10) {
          p.late++;
          const covered = Object.entries(left).filter(([, count]) => count > 0).every(([zone]) => {
            const [, color, shape] = zone.split(":");
            const card = zone === "wild" ? { wild: true } : { color, shape };
            const winners = playerWinners(card, r.dealerBet);
            return bets.reduce((v, b) => v + settleWinningBet(b, winners, r.dealerBet), 0) >= 0;
          });
          if (covered) p.covered++;
        }
      }
    }
    history.push(r.card);
    stack += r.deltas[seat] ?? 0;
  }
}

for (const { side, otherSide, file, opponent, match } of games) {
  const paired = replayGroup(side, strategies, file);
  if (!paired) continue;
  const at = Date.parse(match.resolvedAt);
  if (!Number.isFinite(at)) throw new Error(`Missing resolution time in ${file}`);
  const recent = at > cutoff;
  const actual = Math.sign(side.score - opponent);
  const results = { "Recorded Blackstag": actual };
  const seat = humanSeat(side);
  for (const [name, strategy] of Object.entries(strategies)) {
    const replay = paired[name];
    results[name] = Math.sign(replay.tokens - opponent);
    if (recent && strategy === integerDealer) {
      balanceMatches.push(replay.trace.every((r, i) => r.tokens === side.rounds[i].tokens[seat]));
    }
  }
  records.push({ recent, results });
  let p = profiles.get(otherSide.userId);
  if (!p) {
    p = { name: otherSide.name, all: [], recent: [], early: 0, passes: 0, active: 0,
      exposure: 0, late: 0, covered: 0, deals: 0, drawnCalls: 0 };
    profiles.set(otherSide.userId, p);
  }
  p.all.push(actual);
  if (!recent) continue;
  p.recent.push(actual);
  profile(otherSide, p);
  if (actual < 0) {
    for (const cp of lossCheckpoints) {
      const diff = side.rounds[cp.round - 1].tokens[seat] - otherSide.rounds[cp.round - 1].tokens[humanSeat(otherSide)];
      cp[diff > 0 ? "ahead" : diff < 0 ? "behind" : "tied"]++;
    }
  }
}

const record = (values) => values.length ? [1, -1, 0].map(s => values.filter(v => v === s).length).join("/") : "—";
const fraction = (n, d) => d ? `${n}/${d}` : "—";
const percent = (n, d) => d ? Math.round(n * 100 / d) + "%" : "—";
const earlier = records.filter(r => !r.recent), recent = records.filter(r => r.recent);
console.log("# Blackstag field review\n");
console.log(`${records.length}/${games.length} verified games with compatible rotation against ${profiles.size} opponents. Earlier batch ends ${new Date(cutoff).toISOString()}. Records are wins/losses/ties from Blackstag's seat.\n`);
console.log("| Strategy | Earlier | Newer | All |\n|---|---:|---:|---:|");
for (const name of ["Recorded Blackstag", ...Object.keys(strategies)]) {
  console.log(`| ${name} | ${[earlier, recent, records].map(set => record(set.map(r => r.results[name]))).join(" | ")} |`);
}
console.log(`\nInteger Dealer matched Blackstag's chip balance every round in ${fraction(balanceMatches.filter(Boolean).length, recent.length)} newer games.\n`);
console.log("| Round completed | Ahead in eventual losses | Tied | Behind |\n|---:|---:|---:|---:|");
for (const cp of lossCheckpoints) console.log(`| ${cp.round} | ${cp.ahead} | ${cp.tied} | ${cp.behind} |`);
console.log("\nOpponent behavior below uses newer games. Early passes cover player rounds 1–8. Exposure is the average share of the pre-round stack staked on active player turns. Protected rounds count active player turns from round 10 that broke even or better on every possible draw. Drawn calls count dealer calls on an already drawn exact card.\n");
console.log("| Opponent | All actual | Newer actual | Early passes | Exposure | Protected rounds | Drawn calls |\n|---|---:|---:|---:|---:|---:|---:|");
for (const p of [...profiles.values()].sort((a,b) => b.recent.length - a.recent.length || a.name.localeCompare(b.name))) {
  console.log(`| ${p.name.replaceAll("|", "\\|")} | ${record(p.all)} | ${record(p.recent)} | ${percent(p.passes,p.early)} | ${percent(p.exposure,p.active)} | ${fraction(p.covered,p.late)} | ${fraction(p.drawnCalls,p.deals)} |`);
}
