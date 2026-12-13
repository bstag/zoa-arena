// node analysis/profile-forward.mjs data/field
import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import * as integer from "../variants/integer-dealer.mjs";
import { recovery } from "./recovery-policies.mjs";
import { replayStrategy, RotationMismatch, recordedActions, checkRecordedDelta } from "./replay-round.mjs";

const dir = process.argv[2] ?? "data/field";
const rows = [], excluded = [];
for (const id of [12092,12096,12128,12149,12197,12212,12328,12341,12351,12374,12382,12415,12434,12448,12464,12483,12493,12516,12534,12576,12592,12609,12628,12656,12676,12734,12743,12748,12792,12815,12851,12921,12927,12933,12943,12954,12964,12983,12993,13051,13062,13076,13098,13159,13167,13175,13215,13250,13263,13309,13319,13372,13380,13387,13395,13404,13416,13438,13457,13464,13474,13484,13527,13652,13665,13673,13685,13695,13701,13742,13751,13761,13808,13815,13845,13877,13885,13901,13957,13968,14016,14023]) {
  const g = JSON.parse(readFileSync(join(dir, id + ".json"), "utf8"));
  const role = g.defender.userId === 395 ? "defender" : "challenger";
  const me = g[role], them = role === "defender" ? g.challenger : g.defender;
  assert.equal(me.userId, 395);
  assert.equal(g.match.id, id);
  assert.equal(g.match.resolution, "score");
  for (const side of [me, them]) {
    assert.equal(side.rounds.length, 19);
    assert.equal(Number(side.humanSeat), 0);
    let balance = 250;
    for (const r of side.rounds) {
      checkRecordedDelta(r, 0, recordedActions(r, 0), id);
      balance += r.deltas[0] ?? 0;
      assert.equal(balance, r.tokens[0]);
    }
    assert.equal(balance, Number(side.score));
  }
  try {
    const live = replayStrategy(me, integer, id);
    const chaos = replayStrategy(me, recovery["chaos-phoenix"], id);
    rows.push({ id, role, actual: Number(me.score), integer: live.tokens, chaos: chaos.tokens,
      target: Number(them.score), matches: live.trace.every((r,i) => r.tokens === me.rounds[i].tokens[0]) });
  } catch (error) {
    if (!(error instanceof RotationMismatch)) throw error;
    excluded.push(id);
  }
}
for (const role of ["all", "challenger", "defender"]) {
  const a = rows.filter(r => role === "all" || r.role === role);
  console.log(role, a.length, "matching balances", a.filter(r => r.matches).length);
  for (const k of ["actual", "integer", "chaos"]) {
    const results = [1,-1,0].map(n => a.filter(r => Math.sign(r[k]-r.target) === n).length);
    console.log(k, "W/L/T", results, "blowouts", a.filter(r => r[k] < .75*r.target).length);
  }
}
console.log("Outcome changes", rows.filter(r => Math.sign(r.integer-r.target) !== Math.sign(r.chaos-r.target)).map(r => r.id));
console.log("Excluded", excluded);
