import test from "node:test";
import assert from "node:assert/strict";
import { deckFromSeed } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { sampleSchedule } from "../analysis/house-schedule.mjs";
import { candidates, names, openingProfile, reliable } from "../analysis/shadow-policies.mjs";
import { recovery } from "../analysis/recovery-policies.mjs";
import * as base from "../variants/integer-dealer.mjs";

const opening = { zone: "x:red:eagle", amount: 90 };
test("opening profiles exclude future results, the cutoff itself and the same deal", () => {
  const prior = [1,2,3].map((at,i) => ({ at, seed: "old"+i, zone: opening.zone, amount: 89+i }));
  assert.equal(openingProfile(prior, 3, "test"), null);
  assert.equal(openingProfile(prior, 4, "old1"), null);
  const noise = Array.from({length: 12}, (_, i) => ({ at: 4+i, seed: "new"+i, zone: "wild", amount: 20 }));
  assert.deepEqual(openingProfile([...noise, ...prior], 4, "test"), opening);
  assert.deepEqual(openingProfile([...noise, ...prior], 20, "test"), { zone: "wild", amount: 20 });
  assert.equal(reliable([0,0]), false);
  assert.equal(reliable([0.1,0,Infinity]), true);
  assert.equal(reliable([0.1,0,Infinity,Infinity]), false);
});

test("forecasts reproduce a model's actual public prefix, independent of our wagers", () => {
  const seed = "shadow-forecast";
  const schedule = sampleSchedule(seed, deckFromSeed(seed));
  const play = p => playGame(seed,p,4,0,schedule);
  const model = play({ bets: base.bets, dealerPick: g => g.round === 1 ? opening : base.dealerPick(g) });
  for (const name of ["relay", "penny", "copy-open", "control"]) {
    const { strategies, predictions } = candidates(opening);
    play(strategies[name]);
    for (let t = 1; t <= 19; t++) {
      assert.equal(predictions[t], t === 1 ? 250 : model.trace[t-2].tokens);
    }
  }
});

test("every recorded decision is identical with or without shared forecast and wager caches", () => {
  for (let i = 0; i < 6; i++) {
    const seed = "shadow-test-" + i;
    const schedule = sampleSchedule(seed, deckFromSeed(seed));
    const play = p => playGame(seed,p,4,0,schedule);
    const trusted = i % 2 === 1;
    const { strategies } = candidates(opening, trusted);
    const results = {};
    for (const name of [...names].reverse()) {
      results[name] = play(strategies[name]);
      assert.deepEqual(results[name], play(candidates(opening, trusted).strategies[name]), name);
    }
    assert.deepEqual(results.control, play(base));
    assert.deepEqual(results["chaos-phoenix"], play(recovery["chaos-phoenix"]));
    assert.deepEqual(results["gated-relay"], results[trusted ? "relay" : "chaos-phoenix"]);
    assert.deepEqual(results["gated-copy"], results[trusted ? "copy-duel" : "chaos-phoenix"]);
    assert.equal(results.penny.trace[0].dealerBet.amount, 91);
    assert.equal(results["copy-open"].trace[0].dealerBet.amount, 94);
  }
});
