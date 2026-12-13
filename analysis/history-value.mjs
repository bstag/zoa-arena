// node analysis/history-value.mjs seat-results.json data/field
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { openingProfile } from "./shadow-policies.mjs";
import { replayStrategy } from "./replay-round.mjs";
import * as integer from "../variants/integer-dealer.mjs";

const rows = JSON.parse(readFileSync(process.argv[2], "utf8"));
const read = id => JSON.parse(readFileSync(join(process.argv[3], id + ".json"), "utf8"));
const history = new Map(), metadata = new Map();
for (const id of new Set(rows.map(r => r.id))) {
  const { match, challenger, defender } = read(id);
  const at = Date.parse(match.resolvedAt);
  const cutoff = Math.min(at, ...[challenger, defender].map(s => Date.parse(s.playedAt)).filter(Number.isFinite)) - 86400000;
  const info = { at, cutoff, seed: match.seed };
  metadata.set(id, info);
  for (const [side, opponent] of [[challenger, defender], [defender, challenger]]) {
    const { zone, amount } = side.rounds[0].dealerBet;
    if (!history.has(side.userId)) history.set(side.userId, []);
    history.get(side.userId).push({ ...info, zone, amount, direct: opponent.userId === 395 });
  }
}
const points = (row, name) => (1 + Math.sign(row.scores[name] - row.target)) / 2;
const byRival = Object.groupBy(rows, r => r.rival);
const results = [];
for (const row of rows) {
  const { cutoff, seed } = metadata.get(row.id);
  const prior = byRival[row.rival].filter(r => {
    const info = metadata.get(r.id);
    return info.at < cutoff && info.seed !== seed;
  });
  const net = prior.reduce((sum, r) => sum + points(r, "align") - points(r, "fixed"), 0);
  row.use = net > 0;
  if (!row.blackstag || row.rival === 395) continue;
  const game = read(row.id);
  const ours = game[row.role];
  const rival = game[row.role === "challenger" ? "defender" : "challenger"];
  const samples = history.get(row.rival);
  for (const mode of ["default", "direct", "field"]) {
    const opening = mode === "default" ? null :
      openingProfile(mode === "direct" ? samples.filter(s => s.direct) : samples, cutoff, seed);
    const calls = {};
    const shadow = replayStrategy(ours, { bets: integer.bets, dealerPick(g) {
      const pick = g.round === 1 && opening ? opening : integer.dealerPick(g);
      calls[g.round] = pick;
      return pick;
    } }, row.id);
    const actual = rival.rounds[0].dealerBet;
    const checkpoints = {};
    for (const r of [5, 9, 13]) {
      const predicted = shadow.trace[r - 2].tokens;
      const target = rival.rounds[r - 2].tokens[0];
      const stack = ours.rounds[r - 2].tokens[0];
      const call = rival.rounds[r - 1];
      checkpoints[r] = {
        within: Math.abs(predicted - target) <= target * 0.1,
        zone: call.dealerSeat === 0 ? calls[r].zone === call.dealerBet.zone : null,
        lead: stack === target ? null : (1 + Math.sign(stack - predicted) * Math.sign(stack - target)) / 2,
      };
    }
    results.push({ mode, season: row.season, profiled: !!opening, zone: actual.zone === calls[1].zone,
      exact: actual.zone === calls[1].zone && actual.amount === calls[1].amount, checkpoints });
  }
}
const rate = xs => {
  const valid = xs.filter(x => x !== null);
  return [valid.reduce((a, b) => a + Number(b), 0), valid.length];
};
for (const [label, subset] of Object.entries({ all: results, recent: results.filter(r => r.season === "Agent Season 1") })) {
  for (const [mode, batch] of Object.entries(Object.groupBy(subset, r => r.mode))) {
    const profiles = batch.filter(r => r.profiled);
    console.log(label, mode, "profile hits", rate(profiles.map(r => r.zone)),
      "zone", rate(batch.map(r => r.zone)), "zone and stake", rate(batch.map(r => r.exact)));
    for (const round of [5, 9, 13]) {
      const states = batch.map(r => r.checkpoints[round]);
      console.log(round, "within", rate(states.map(s => s.within)), "lead", rate(states.map(s => s.lead)),
        "zone", rate(states.map(s => s.zone)));
    }
  }
}
for (const [label, group] of Object.entries({ field: rows, ourSeats: rows.filter(r => r.blackstag && r.rival !== 395),
  recent: rows.filter(r => r.id >= 10000) })) {
  const benefit = batch => batch.reduce((s, r) => s + points(r, "align") - points(r, "fixed"), 0);
  const selected = group.filter(r => r.use);
  console.log(label, group.length, "always", benefit(group), "selected", selected.length, benefit(selected));
}
