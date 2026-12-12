// Enumerate every exact card with the control's full payoff histogram at
// the round-nine decision. Outcome scoring starts only after policies choose.
import { verifiedMatches, replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { remaining } from "../agent/strategy.mjs";
import { settleDealer } from "../sim/engine.mjs";
import * as base from "../variants/integer-dealer.mjs";
import { recovery } from "./recovery-policies.mjs";

function alternatives(g, pick) {
  const left = remaining(g.history);
  const deck = Object.entries(left).flatMap(([z, n]) => {
    const [, color, shape] = z.split(":");
    return Array(n).fill(z === "wild" ? { wild: true } : { color, shape });
  });
  const histogram = zone => deck.map(card => settleDealer({ zone, amount: 1 }, card))
    .sort((a,b) => a-b).join(",");
  const target = histogram(pick.zone);
  return Object.keys(left).filter(z => z !== "wild" && z !== pick.zone && histogram(z) === target);
}

function audit(run) {
  let choice;
  const baseline = run({
    bets: base.bets,
    dealerPick(g) {
      const pick = base.dealerPick(g);
      const stack = g.players[g.you].tokens;
      if (g.round === 9 && g.players.length === 4 && stack >= 15 && stack <= 200) {
        const zones = alternatives(g, pick);
        const chosen = recovery["controlled-chaos"].dealerPick(g);
        if (chosen.zone !== pick.zone && !zones.includes(chosen.zone)) throw new Error("Unmatched payoff");
        if (chosen.amount !== pick.amount) throw new Error("Unexpected stake change");
        if (zones.length) choice = { zones, pick, chosen };
      }
      return pick;
    },
  });
  if (!choice) return null;
  const { pick, chosen, zones } = choice;
  const scores = { [pick.zone]: baseline };
  for (const zone of zones) {
    scores[zone] = run({
      bets: base.bets,
      dealerPick(g) {
        return g.round === 9 ? { zone, amount: pick.amount } : base.dealerPick(g);
      },
    });
  }
  return { original: pick.zone, selected: chosen.zone, scores };
}

const games = verifiedMatches(process.argv[2] ?? "data/field").filter(x => x.match.season.name === "Agent Season 1");
const rows = [];
let eligible = 0;
for (const { side, file, opponent, match } of games) {
  try {
    const row = audit(policy => replayStrategy(side, policy, file).tokens);
    if (row) rows.push({ ...row, id: match.id, opponent });
    eligible++;
  } catch (error) {
    if (!(error instanceof RotationMismatch)) throw error;
    console.warn("Excluded " + error.message);
  }
}
const count = f => rows.filter(f).length;
const win = (r, k) => r.scores[r[k]] > r.opponent;
const chance = rows.map(r => {
  const scores = Object.entries(r.scores).filter(([z]) => z !== r.original);
  return scores.filter(([, score]) => score > r.opponent).length / scores.length;
});
// Exact distribution if an alternative is selected uniformly and independently
// at each eligible table. This sensitivity check uses the same historical games.
let dist = [1];
for (const p of chance) dist = Array.from({ length: dist.length + 1 },
  (_, i) => (1-p) * (dist[i] ?? 0) + p * (dist[i-1] ?? 0));
const selectedWins = count(r => win(r, "selected"));
console.log(JSON.stringify({
  eligible, choices: rows.length, alternatives: rows.reduce((s,r) => s + Object.keys(r.scores).length-1, 0),
  onlyOneAlternative: count(r => Object.keys(r.scores).length === 2),
  differentScores: count(r => r.scores[r.original] !== r.scores[r.selected]),
  baselineWins: count(r => win(r, "original")), selectedWins,
  expectedUniformWins: chance.reduce((s, x) => s+x, 0),
  uniformAtLeastSelected: dist.slice(selectedWins).reduce((s,x) => s+x, 0),
  rows,
}));
