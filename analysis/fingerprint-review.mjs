// Read-only opponent profiles. Usage: node analysis/fingerprint-review.mjs [cache-directory]
import { fileURLToPath } from "node:url";
import { humanSeat, verifiedMatches } from "./replay-round.mjs";

const dir = process.argv[2] ?? fileURLToPath(new URL("../.replay-cache/", import.meta.url));
const keep = 10;
const styles = ["overbetter", "steady-presser", "wait-then-fire", "cautious", "unclassified"];

function summarize(samples) {
  let active = 0, sits = 0, exposure = 0, lines = 0;
  for (const s of samples) {
    active += s.active;
    sits += s.sits;
    exposure += s.exposure;
    lines += s.lines;
  }
  const betPct = 100 * exposure / Math.max(1, active);
  const sitPct = 100 * sits / Math.max(1, active + sits);
  let style = "unclassified";
  if (samples.length >= 3) {
    if (betPct >= 70) style = "overbetter";
    else if (betPct >= 30 && sitPct < 25) style = "steady-presser";
    else if (sitPct >= 25) style = "wait-then-fire";
    else style = "cautious";
  }
  return { style, betPct, sitPct, avgLines: lines / Math.max(1, active) };
}

function sample({ side: ours, otherSide: opp, match }) {
  let active = 0, sits = 0, exposure = 0, lines = 0;
  const seat = humanSeat(opp);
  let stack = 250;
  for (const rd of opp.rounds) {
    if (rd.dealerSeat !== seat) {
      const bets = (rd.bets ?? []).filter((b) => b.seat === seat);
      if (bets.length) {
        const stake = bets.reduce((sum, b) => sum + b.amount, 0);
        if (stack <= 0 || stake > stack) return;
        exposure += stake / stack;
        active++;
        lines += bets.length;
      } else sits++;
    }
    stack += rd.deltas[seat] ?? 0;
  }
  const at = Date.parse(match?.resolvedAt);
  if (!Number.isFinite(at)) return;
  const result = ours.score > opp.score ? "W" : ours.score < opp.score ? "L" : "T";
  return { at, id: match.id, user: opp.userId, name: opp.name, active, sits, exposure, lines, result };
}

const matches = [];
for (const game of verifiedMatches(dir)) {
  const s = sample(game);
  if (s) matches.push(s);
  else console.warn(`Excluded ${game.file}: invalid stake exposure or missing resolution time`);
}
if (!matches.length) throw new Error("No complete, validated ladder replays");
const profiles = new Map();
const groups = Object.fromEntries(styles.map((style) => [style, { opponents: 0, W: 0, L: 0, T: 0 }]));
for (const s of matches.sort((a, b) => a.at - b.at || a.id - b.id)) {
  const history = profiles.get(s.user) ?? [];
  // Simultaneous results cannot be used to predict one another.
  const prior = history.filter((m) => m.at < s.at).slice(-keep);
  groups[summarize(prior).style][s.result]++;
  history.push(s);
  profiles.set(s.user, history);
}
console.log(`Verified ${matches.length} matches.`);
console.log("Opponent\tlatest games\tstyle\tstake on active rounds\tsit rate\tlines per active round\tBlackstag W/L/T");
for (const history of [...profiles.values()].sort((a, b) => a.at(-1).name.localeCompare(b.at(-1).name))) {
  const recent = history.slice(-keep);
  const { style, betPct, sitPct, avgLines } = summarize(recent);
  groups[style].opponents++;
  const records = ["W", "L", "T"].map((r) => recent.filter((s) => s.result === r).length);
  console.log([recent.at(-1).name, recent.length, style, betPct.toFixed(1) + "%", sitPct.toFixed(1) + "%",
    avgLines.toFixed(2), records.join("/")].join("\t"));
}
console.log("\nStyle\topponents currently labeled\tBlackstag W/L/T using only earlier meetings");
for (const style of styles) {
  const { opponents, W, L, T } = groups[style];
  console.log(`${style}\t${opponents}\t${W}/${L}/${T}`);
}
