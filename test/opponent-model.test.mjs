import test from "node:test";
import assert from "node:assert/strict";
import { buildProfile } from "../analysis/opponent-model.mjs";
import { dealers } from "../analysis/opponent-actions.mjs";
import { normalizeReplayScores } from "../agent/replay-cache.mjs";

const day = 86400000;
const start = 20 * day;
function sample(i, changed = false) {
  const loss = Object.fromEntries(Object.keys(dealers).map(name => [name, 1]));
  loss[changed ? "half" : "integer"] = 0;
  return { matchId: i, seed: String(i), at: i * day, zone: changed ? "x:red:ox" : "x:blue:lion",
    amount: changed ? 125 : 93, errors: { dealer: { count: 1, loss } } };
}
const prior = Array.from({ length: 8 }, (_, i) => sample(i + 7));

test("current seed, same-day and future games cannot alter a forecast", () => {
  const extra = [sample(18, true), sample(19, true), sample(21, true)];
  assert.deepEqual(buildProfile([...extra, ...prior], start, "18"), buildProfile(prior, start, "18"));
});

test("a single surprise preserves the fit, repeated changes update only the observed roles", () => {
  const latest = [15, 16, 17].map(i => sample(i, true));
  const one = buildProfile([...prior, latest[0]], start, "current");
  assert.equal(one.parts.dealer.name, "integer");
  assert.equal(one.opening.amount, 93);
  const next = buildProfile([...prior, ...latest], start, "current");
  assert.equal(next.parts.dealer.status, "switch");
  assert.equal(next.parts.dealer.name, "half");
  assert.equal(next.opening.amount, 125);
  assert.equal(next.parts.finish.status, "sparse");
  assert.equal(buildProfile(prior, start + 20 * day, "current").opening, null);
});

test("match 11475 sorts decimal scores by chips", () => {
  const game = normalizeReplayScores({ challenger: { score: "3290" }, defender: { score: "14055364" } });
  assert.ok(game.defender.score > game.challenger.score);
});
