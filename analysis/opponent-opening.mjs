// Replay an opponent-aware choice among the 16 equally priced opening exact
// cards. Use only public matches settled at least a day before our timestamp.
import { COLORS, SHAPES } from "../agent/strategy.mjs";
import * as joint from "../variants/joint-kelly.mjs";
import { humanSeat, replayGroup, verifiedMatches } from "./replay-round.mjs";

const games = verifiedMatches(process.argv[2] ?? ".replay-cache");
if (!games.length) throw new Error("No verified matches");
const zones = COLORS.flatMap((c) => SHAPES.map((s) => `x:${c}:${s}`));
const modes = ["joint", "mirror", "opposite"];
const counts = {};
for (const { match, side, otherSide, file, opponent } of games) {
  const cutoff = Math.min(Date.parse(match.resolvedAt), Date.parse(side.playedAt)) - 86400000;
  const prior = games.filter((other) =>
    other.otherSide.userId === otherSide.userId && Date.parse(other.match.resolvedAt) < cutoff);
  const frequency = new Map();
  for (const old of prior) {
    const first = old.otherSide.rounds[0];
    if (first.dealerSeat !== humanSeat(old.otherSide)) continue;
    const zone = first.dealerBet.zone;
    frequency.set(zone, (frequency.get(zone) ?? 0) + 1);
  }
  const ranked = [...frequency.entries()].sort((a, b) => b[1] - a[1]);
  const [favorite, support] = ranked[0] ?? [];
  // Require at least three previous examples of the same opening and a
  // strict majority of all observed opening calls, including wild calls.
  const total = [...frequency.values()].reduce((sum, n) => sum + n, 0);
  const active = zones.includes(favorite) && support >= 3 && support * 2 > total
    && side.rounds[0].dealerSeat === humanSeat(side);
  const [, color, shape] = (favorite ?? "").split(":");
  const opposite = zones.find((z) => {
    const [, c, s] = z.split(":");
    return c !== color && s !== shape;
  });
  const policies = {};
  for (const mode of modes) {
    policies[mode] = { ...joint, dealerPick(g) {
      const pick = joint.dealerPick(g);
      if (!active || g.round !== 1 || mode === "joint" || pick.zone === "wild") return pick;
      return { ...pick, zone: mode === "mirror" ? favorite : opposite };
    } };
  }
  const scores = replayGroup(side, policies, file);
  if (!scores) continue;
  for (const group of ["All", match.season.name]) {
    const row = counts[group] ??= { matches: 0, eligible: 0, correct: 0, firstExact: 0, opponents: new Set(), modes: {} };
    row.matches++;
    row.eligible += Number(active);
    row.correct += Number(active && otherSide.rounds[0].dealerSeat === humanSeat(otherSide)
      && otherSide.rounds[0].dealerBet.zone === favorite);
    if (active) {
      row.opponents.add(otherSide.userId);
      row.firstExact += Number(otherSide.rounds[0].dealerSeat === humanSeat(otherSide)
        && otherSide.rounds[0].dealerBet.zone === zones[0]);
    }
    for (const mode of modes) {
      const result = row.modes[mode] ??= { wins: 0, losses: 0, ties: 0, gains: 0, concessions: 0 };
      const sign = Math.sign(scores[mode].tokens - opponent);
      result[sign > 0 ? "wins" : sign < 0 ? "losses" : "ties"]++;
      const before = Math.sign(scores.joint.tokens - opponent);
      result.gains += Number(sign > before);
      result.concessions += Number(sign < before);
    }
  }
}
for (const [group, row] of Object.entries(counts)) {
  console.log(`${group}: ${row.matches} matches; ${row.eligible} eligible across ${row.opponents.size} opponents; ${row.correct} correctly predicted openings; always picking ${zones[0]} predicts ${row.firstExact}.`);
  for (const [mode, s] of Object.entries(row.modes)) {
    console.log(`${mode}: ${s.wins}/${s.losses}/${s.ties} W/L/T, ${s.gains} improved, ${s.concessions} worse vs Joint Kelly`);
  }
}
