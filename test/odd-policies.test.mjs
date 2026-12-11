import test from "node:test";
import assert from "node:assert/strict";
import { experiments, followups } from "../analysis/odd-policies.mjs";
import { playGame } from "../sim/simulate.mjs";
import { checkBets, checkDealer } from "../agent/wagers.mjs";
import { deckFromSeed, settleDealer } from "../sim/engine.mjs";

const policies = { ...experiments, ...followups };
const state = (deck, round, tokens) => ({
  history: deck.slice(0, round-1), round, deckLeft: 20-round,
  players: [{ seat: 0, tokens }, ...[1,2,3].map(seat => ({ seat, tokens: 250 }))],
  you: 0, dealerSeat: (round-1)%4, dealerBet: { zone: "x:blue:lion", amount: 5 },
});

test("opening experiments change the intended decision only", () => {
  const g = state([], 1, 250);
  assert.deepEqual(policies.control.dealerPick(g), { zone: "x:blue:lion", amount: 94 });
  assert.deepEqual(policies["majority-open"].dealerPick(g), { zone: "x:blue:lion", amount: 95 });
  assert.deepEqual(policies["wild-open"].dealerPick(g), { zone: "wild", amount: 18 });
  assert.deepEqual(policies["red-eagle"].dealerPick(g), { zone: "x:red:eagle", amount: 94 });
});

test("experimental plays stay legal with small stacks and revert to control for the finish", () => {
  const decks = ["alpha", "beta"].map(deckFromSeed);
  for (const deck of decks) for (const chips of [4, 5, 14, 26, 75, 200, 501]) {
    for (const round of [1, 3, 5, 8, 9, 12, 13, 14, 15, 17, 19]) {
      const g = state(deck, round, chips);
      const dealer = g.dealerSeat === g.you;
      if (dealer) g.dealerBet = null;
      const play = p => dealer ? checkDealer(g, p.dealerPick(g)) : checkBets(g, p.bets(g));
      const ref = play(policies.control);
      for (const [name, p] of Object.entries(policies)) {
        const decision = play(p);
        if (round >= 15) assert.deepEqual(decision, ref, name);
        if (dealer && name === "switch-ties") {
          const pay = pick => deck.slice(round-1).map(card => settleDealer(pick, card)).sort((a,b) => a-b);
          assert.deepEqual(pay(decision), pay(ref));
        }
        if (!dealer && name === "spread-chip") {
          const spent = xs => xs.reduce((s, b) => s + b.amount, 0);
          assert.equal(spent(decision), spent(ref));
        }
      }
    }
  }
});

test("policies are deterministic across interleaved simulated games", () => {
  const scores = () => Object.values(policies).map(p => playGame("odd-policy-test", p, 4, 0).tokens);
  assert.deepEqual(scores(), scores());
});
