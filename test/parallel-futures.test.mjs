import test from "node:test";
import assert from "node:assert/strict";
import { MIN_BET } from "../agent/strategy.mjs";
import { deckFromSeed, settleDealer } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import { sampleSchedule } from "../analysis/house-schedule.mjs";
import { checkpoints, fixed, futuresGame } from "../analysis/parallel-futures.mjs";

const genome = { turns: checkpoints, horizon: 19, smooth: 0.25, growthWeight: 0.05,
  logLoss: 0.01, gain: 0.0025, preserveRecovery: true };
const playFor = seed => policy => playGame(seed, policy, 4, 0, sampleSchedule(seed, deckFromSeed(seed)));

test("forecast decisions depend on public history and our stack, with or without shared caches", () => {
  const seed = "parallel-futures-public-state";
  const play = playFor(seed);
  const share = futuresGame(3);
  const other = share({ ...genome, horizon: 4, preserveRecovery: false });
  play(other);
  const plain = play(share(genome));
  const policy = futuresGame(3)(genome);
  function extra(g) {
    return { ...g, players: g.players.map((p, i) => i === g.you ? p : { ...p, tokens: 1000 + i }),
      hiddenDraws: deckFromSeed("different-cards"), rivalId: 999, rivalScore: 0 };
  }
  assert.deepEqual(plain, play({ bets: g => policy.bets(extra(g)), dealerPick: g => policy.dealerPick(extra(g)) }));
});

test("a changed call keeps the exact next-draw growth limit and reserve", () => {
  let changed = 0;
  for (let i = 0; i < 12; i++) {
    const seed = `parallel-futures-risk-${i}`;
    const policy = futuresGame(2)(genome);
    const cards = deckFromSeed(seed);
    playFor(seed)({ bets: policy.bets, dealerPick(g) {
      const pick = policy.dealerPick(g);
      const fallback = fixed.dealerPick(g);
      if (pick.amount === fallback.amount && pick.zone === fallback.zone) return pick;
      changed++;
      assert.ok(checkpoints.includes(g.round));
      const stack = g.players[g.you].tokens;
      const remaining = cards.slice(g.round - 1);
      const after = (bet, card) => stack + settleDealer(bet, card);
      const log = bet => remaining.reduce((sum, card) => sum + Math.log(after(bet, card) / stack), 0) / remaining.length;
      assert.ok(remaining.every(card => after(pick, card) >= MIN_BET));
      assert.ok(log(pick) >= log(integer.dealerPick(g)) - genome.logLoss - 1e-12);
      return pick;
    } });
  }
  assert.ok(changed > 0);
});

test("preserving recovery retains the fixed call in the eligible low-stack state", () => {
  const seed = "parallel-futures-recovery";
  const cards = deckFromSeed(seed);
  const schedule = sampleSchedule(seed, cards);
  const policy = futuresGame(2)(genome);
  for (let i = 0; i < 9; i++) {
    const state = { ...schedule[i], round: i + 1, history: cards.slice(0, i), deckLeft: 19 - i,
      you: 0, players: Array.from({ length: 4 }, (_, seat) => ({ seat, tokens: 150 })) };
    if (i === 8) assert.deepEqual(policy.dealerPick(state), fixed.dealerPick(state));
    else if (state.dealerSeat === state.you) policy.dealerPick(state);
    else policy.bets(state);
  }
});

test("six-seat games use the fixed policy", () => {
  const seed = "parallel-futures-six-seats";
  assert.deepEqual(playGame(seed, futuresGame()(genome), 6), playGame(seed, fixed, 6));
});
