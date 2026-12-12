import test from "node:test";
import assert from "node:assert/strict";
import * as base from "../variants/integer-dealer.mjs";
import { checkDealer } from "../agent/wagers.mjs";
import { deckFromSeed, settleDealer } from "../sim/engine.mjs";
import { stacks, logGrowth } from "../analysis/continuation.mjs";
import { growth, reserveFor, recovery } from "../analysis/recovery-policies.mjs";
import { sampleSchedule } from "../analysis/house-schedule.mjs";

function state(deck, tokens, round = 9, seats = 4) {
  return { history: deck.slice(0, round - 1), round, deckLeft: 20 - round,
    dealerSeat: 0, dealerBet: null, you: 0,
    players: Array.from({ length: seats }, (_, seat) => ({ seat, tokens: seat ? 250 : tokens })) };
}

test("continuation curves are finite, clamped and interpolated between trained amounts", () => {
  assert.equal(logGrowth.length, 4);
  for (const [wilds, curve] of logGrowth.entries()) {
    assert.equal(curve.length, stacks.length);
    assert.ok(curve.every(Number.isFinite));
    for (const [i, value] of curve.entries()) {
      assert.ok(Math.abs(growth(stacks[i], wilds) - value) < 1e-10);
    }
    assert.equal(growth(3000, wilds), curve.at(-1));
    assert.ok(Math.abs(growth(11, wilds) - (curve[1] + curve[2])/2) < 1e-10);
    const idx = stacks.indexOf(reserveFor(wilds));
    assert.ok(idx > 0 && curve[idx] >= 0.8 * curve.at(-1));
    assert.ok(curve.slice(0, idx).every(x => x < 0.8 * curve.at(-1)));
  }
});

test("recovery changes only four-seat round-nine dealer decisions on short stacks", () => {
  const deck = deckFromSeed("scope-check");
  for (const args of [[14], [201], [70, 5], [80, 13], [80, 9, 6]]) {
    const g = state(deck, ...args);
    const pick = base.dealerPick(g);
    for (const policy of Object.values(recovery)) {
      assert.equal(policy.bets, base.bets);
      assert.deepEqual(policy.dealerPick(g), pick);
    }
  }
});

test("stake limits and the complete payoff distribution survive every card substitution", () => {
  const changed = new Set();
  for (let i = 0; i < 48; i++) {
    const cards = deckFromSeed("recovery-test-" + i);
    for (const stack of [15, 29, 51, 79, 112, 200]) {
      const g = state(cards, stack);
      const original = base.dealerPick(g);
      const profile = p => cards.slice(8).map(card => settleDealer({ ...p, amount: 1 }, card)).sort((a,b) => a-b);
      const values = profile(original);
      for (const [name, policy] of Object.entries(recovery)) {
        const pick = checkDealer(g, policy.dealerPick(g));
        if (pick.zone !== original.zone || pick.amount !== original.amount) changed.add(name);
        assert.deepEqual(profile(pick), values, name);
        if (values[0] < 0) assert.ok(pick.amount <= stack - 5, name);
        if (name === "controlled-chaos") assert.equal(pick.amount, original.amount);
        if (name === "mirror-breaker") assert.ok(Math.abs(pick.amount - original.amount) <= 1);
      }
    }
  }
  assert.deepEqual(changed, new Set(Object.keys(recovery)));
});

test("future card order cannot change the sampled calls up to the current draw", () => {
  const cards = deckFromSeed("schedule-check");
  const alternate = [...cards.slice(0, 10), ...cards.slice(10).reverse()];
  assert.deepEqual(sampleSchedule(5, cards).slice(0, 11), sampleSchedule(5, alternate).slice(0, 11));
});
