import test from "node:test";
import assert from "node:assert/strict";
import { COLORS, SHAPES, bets, dealerPick, endgameDutch } from "../variants/conviction.mjs";
import { playerWinners, settleWinningBet } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import { dealerSplit } from "../agent/strategy.mjs";
import { replayStrategy, RotationMismatch, checkRotation, replayGroup, comparableReplay } from "../analysis/replay-round.mjs";
import { bets as finalTwoBets } from "../variants/two-card-floor.mjs";
import { bets as jointBets } from "../variants/joint-kelly.mjs";
import { dealerPick as utilityPick } from "../variants/utility-dealer.mjs";
import { dealerPick as bridgePick } from "../variants/bridge-dealer.mjs";
import { bets as integerBets, dealerPick as integerPick } from "../variants/integer-dealer.mjs";
import { dealerPick as cautiousPick } from "../variants/drawdown-kelly.mjs";
import { settleDealer } from "../sim/engine.mjs";

const exacts = COLORS.flatMap((color) => SHAPES.map((shape) => ({ color, shape })));
const wild = { wild: true };
const exactDealer = { zone: "x:blue:lion" };

test("simulation and replay reject invalid wagers before settling any line", () => {
  for (const dealer of [true, false]) {
    const side = { humanSeat: 0, rounds: [{ round: 1, card: wild, dealerSeat: dealer ? 0 : 1,
      dealerBet: { ...exactDealer, amount: 5 }, bets: [] }] };
    for (const amount of [4, 5.5, NaN, 251]) {
      const strategy = {
        dealerPick: () => ({ ...exactDealer, amount }),
        bets: () => [{ zone: "wild", amount: 5 }, { ...exactDealer, amount }],
      };
      assert.throws(() => playGame("invalid", strategy, 4, dealer ? 0 : 1), /invalid wager|stakes exceed/);
      assert.throws(() => replayStrategy(side, strategy, "fixture"), /invalid wager|stakes exceed/);
    }
  }
  const split = { bets: () => [{ zone: "wild", amount: 130 }, { ...exactDealer, amount: 121 }] };
  assert.throws(() => playGame("split", split, 4, 1), /stakes exceed 250/);
});

test("a house schedule changes only the specified turns and preserves the shuffle", () => {
  const strategy = { bets, dealerPick };
  const normal = playGame("schedule-test", strategy, 4, 0);
  const custom = playGame("schedule-test", strategy, 4, 0, [
    { dealerSeat: 2, dealerBet: { zone: "wild", amount: 5 } },
  ]);
  assert.equal(normal.trace[0].isDealer, true);
  assert.deepEqual(custom.trace[0].dealerBet, { seat: 2, zone: "wild", amount: 5 });
  assert.deepEqual(custom.trace.map((t) => t.card), normal.trace.map((t) => t.card));
  assert.deepEqual(custom.trace.slice(1).map((t) => t.dealerBet.seat),
    normal.trace.slice(1).map((t) => t.dealerBet.seat));
});

function position(exactCount, wildCount, tokens, dealerBet = exactDealer) {
  return {
    history: [...exacts.slice(exactCount), ...Array(3 - wildCount).fill(wild)],
    deckLeft: exactCount + wildCount, you: 0, players: [{ tokens }], dealerBet,
  };
}

test("calling the previously drawn blue lion can pay on all six remaining cards", () => {
  const matchesOne = ({ color, shape }) => (color === "blue") !== (shape === "lion");
  const g = { ...position(0, 0, 253), deckLeft: 6,
    history: [...exacts.filter((c) => !matchesOne(c)), wild, wild, wild] };
  assert.deepEqual(bridgePick(g), { zone: "x:blue:lion", amount: 250 });
  const pick = integerPick(g);
  assert.deepEqual(pick, { zone: "x:blue:lion", amount: 253 });
  for (const card of exacts.filter(matchesOne)) assert.equal(settleDealer(pick, card), 506);
});

test("integer dealer funds a mid-deck cover with single-chip player stakes", () => {
  // Match 11114, round 10. The old five-chip policy held 28 of 133 chips.
  const history = [
    { color: "red", shape: "man" }, { color: "red", shape: "ox" }, wild,
    { color: "yellow", shape: "eagle" }, { color: "yellow", shape: "man" },
    { color: "red", shape: "eagle" }, { color: "green", shape: "lion" },
    { color: "blue", shape: "lion" }, { color: "yellow", shape: "ox" },
  ];
  const g = { history, deckLeft: 10, round: 10, you: 0, players: [{ tokens: 133 }],
    dealerBet: { zone: "x:blue:man" } };
  const lines = integerBets(g);
  assert.equal(lines.reduce((sum, b) => sum + b.amount, 0), 133);
  assert.ok(lines.every((b) => Number.isSafeInteger(b.amount) && b.amount >= 5));
  const cards = [...exacts.filter(c => !history.some(h => h.color === c.color && h.shape === c.shape)), wild];
  for (const card of cards) {
    const winners = playerWinners(card, g.dealerBet);
    assert.ok(lines.reduce((net, b) => net + settleWinningBet(b, winners, g.dealerBet), 0) >= 0);
  }
  assert.deepEqual(integerBets(position(1, 0, 4)), []);
});

test("integer dealer skips sub-MIN_BET speculative solo fliers and avoids MIN_BET lockouts", () => {
  // Round 4 (16 cards left, 3 wilds left, stack 157): continuous Kelly on wild is ~$3.93 < $5.
  assert.deepEqual(integerBets(position(13, 3, 157)), []);
  // Tiny stack with multiple cards left (Match 11569 R15: stack 8, 5 cards left):
  // never risk dropping below MIN_BET (5) on any possible draw.
  const tiny = position(4, 1, 8);
  const lines = integerBets(tiny);
  for (const card of [...exacts.slice(0, 4), wild]) {
    const winners = playerWinners(card, tiny.dealerBet);
    const end = 8 + lines.reduce((net, b) => net + settleWinningBet(b, winners, tiny.dealerBet), 0);
    assert.ok(end >= 5, `expected survival >= 5, got ${end}`);
  }
  // Dealer lockout guard: with 10 chips and a possible miss before the final card, cap at 5.
  const dealerTiny = position(6, 1, 10);
  const dPick = integerPick(dealerTiny);
  assert.ok(dPick.amount >= 5 && dPick.amount <= 5);
  // Duplicate-deal micro-nudge on R1 (stack 250): steps from exact Kelly $93 to $94 (<= 1e-4 nat loss).
  const r1 = integerPick(position(16, 3, 250));
  assert.deepEqual(r1, { zone: "x:blue:lion", amount: 94 });
});

test("mid-press leaves a fully invested portfolio within the table budget", async () => {
  const press = await import("../variants/mid-press.mjs");
  const g = { ...position(4, 1, 250), round: 15 };
  const base = integerBets(g);
  assert.equal(base.reduce((sum, b) => sum + b.amount, 0), 250);
  assert.deepEqual(press.bets(g), base);
});

test("match 10537 keeps enough chips for a possible dealer miss next round", () => {
  const left = ["green:lion", "yellow:ox", "red:lion", "green:eagle", "green:man"];
  const history = exacts.filter(c => !left.includes(`${c.color}:${c.shape}`));
  const g = { history, deckLeft: 8, round: 12, you: 0, dealerSeat: 3,
    players: [{ tokens: 13 }, {}, {}, {}], dealerBet: { zone: "x:green:eagle" } };
  assert.deepEqual(integerBets(g), []);
  assert.deepEqual(integerBets({ ...g, dealerSeat: 2 }), [{ zone: "wild", amount: 5 }]);
});

test("drawdown-sized opening wager meets its inverse-square moment bound", () => {
  const g = position(16, 3, 250);
  const pick = cautiousPick(g);
  assert.ok(pick.amount >= 5 && pick.amount <= 250);
  const outcomes = [...exacts, wild, wild, wild];
  const moment = outcomes.reduce((sum, c) => sum + (250 / (250 + settleDealer(pick, c))) ** 2, 0);
  assert.ok(moment <= 19 * (1 + 1e-12));
});

test("penultimate bets protect the final stack for both possible draw orders", () => {
  const g = { ...position(1, 1, 250), you: 0, dealerSeat: 1,
    players: [0, 1, 2, 3].map((seat) => ({ seat, tokens: 250 })) };
  assert.deepEqual(finalTwoBets(g), [{ zone: "x:blue:lion", amount: 125 }, { zone: "wild", amount: 125 }]);
});

test("finite-deck utility strategies respect short stacks and fund a certain card", () => {
  for (const tokens of [0, 4, 5, 13, 250]) {
    const g = position(1, 0, tokens);
    const expected = Math.floor(tokens / 5) * 5;
    assert.equal(utilityPick(g).amount, expected);
    assert.equal(jointBets(g).reduce((sum, bet) => sum + bet.amount, 0), expected);
  }
});

test("rounded endgame cover fits the stack and profits on every remaining draw", () => {
  const g = position(7, 1, 65);
  const cover = bets(g);
  assert.equal(cover.reduce((sum, b) => sum + b.amount, 0), 45);
  for (const card of [...exacts.slice(0, 7), wild]) {
    const winners = playerWinners(card, g.dealerBet);
    const net = cover.reduce((sum, b) => sum + settleWinningBet(b, winners, g.dealerBet), 0);
    assert.ok(net > 0);
  }
  assert.equal(endgameDutch(position(7, 1, 40)), null);
});

test("one line covers two wilds, with the correct rider-adjusted stake", () => {
  assert.deepEqual(bets(position(1, 2, 150)), [
    { zone: "x:blue:lion", amount: 50 }, { zone: "wild", amount: 100 },
  ]);
  assert.deepEqual(bets(position(1, 2, 150, { zone: "wild" })), [
    { zone: "x:blue:lion", amount: 75 }, { zone: "wild", amount: 75 },
  ]);
});

test("a dealer below the table minimum cannot play on credit", () => {
  for (const chips of [0, 1, 4]) assert.equal(dealerPick(position(7, 1, chips)).amount, 0);
});

test("replay and audit settle recorded actions at a nonzero seat", () => {
  const side = {
    table: [{ seat: 0, isAI: true }, { seat: 1, isAI: false }],
    rounds: [
      { round: 1, dealerSeat: 1, dealerBet: { ...exactDealer, amount: 5 },
        card: { color: "blue", shape: "ox" }, deltas: { 1: 10 }, tokens: [240, 260] },
      { round: 2, dealerSeat: 0, dealerBet: exactDealer, card: exacts[0], winners: ["x:blue:lion"],
        bets: [{ seat: 1, zone: "x:blue:lion", amount: 5 }], deltas: { 1: 50 } },
    ],
  };
  const strategy = {
    dealerPick(g) {
      assert.equal(g.players[g.you].tokens, 250);
      return side.rounds[0].dealerBet;
    },
    bets(g) {
      assert.equal(g.players[g.you].tokens, 260);
      assert.equal(g.players[0].tokens, 240);
      return side.rounds[1].bets;
    },
  };
  assert.equal(replayStrategy(side, strategy, "fixture").tokens, 310);
  side.rounds[1].deltas[1] = 45;
  assert.throws(() => replayStrategy(side, strategy, "fixture"), /round 2, seat 1: recorded delta 45, computed 50/);
});

test("on a wild rider draw the wild spot wins and the with-dealer bet loses", () => {
  const bet = { zone: "wd", amount: 5 };
  assert.equal(settleWinningBet(bet, playerWinners(wild, exactDealer), exactDealer), -5);
  const rider = { zone: "wild" };
  assert.equal(settleWinningBet(bet, playerWinners(wild, rider), rider), -5);
  assert.equal(settleWinningBet({ zone: "wild", amount: 5 }, playerWinners(wild, rider), rider), 50);
});


test("with/against dealer probabilities match settlement for every call and remaining deck", () => {
  const deck = [wild, ...exacts, wild, wild];
  for (const dealerBet of [null, { zone: "wild" }, ...exacts.map(c => ({ zone: `x:${c.color}:${c.shape}` }))]) {
    for (let i = 0; i < deck.length; i++) {
      const left = deck.slice(i);
      const split = dealerSplit({ history: deck.slice(0, i), deckLeft: left.length, dealerBet });
      for (const zone of ["wd", "ad"]) {
        assert.equal(split[zone], left.filter(c => playerWinners(c, dealerBet).includes(zone)).length / left.length);
      }
    }
  }
});

test("rotation checks the next dealer turn in both directions, including wraparound and the minimum", () => {
  const side = { rounds: [{ dealerSeat: 3, tokens: [1, 250, 250, 250] }] };
  const check = (seat, stack, dealerSeat) => checkRotation(side, { round: 2, dealerSeat }, seat, stack, "fixture");
  assert.throws(() => check(0, 5, 1), /seat 0 has 5 chips but was skipped/);
  check(0, 4, 1);
  check(0, 5, 0);
  assert.throws(() => check(1, 4, 1), RotationMismatch);
  check(2, 0, 1);
  side.rounds[0] = { dealerSeat: 1, tokens: [250, 250, 0, 250] };
  assert.throws(() => check(2, 6, 3), RotationMismatch);
  check(2, 6, 2);
});

test("a mismatched candidate drops the entire pair and unrelated failures propagate", () => {
  const side = { humanSeat: 0, rounds: [
    { round: 1, dealerSeat: 1, card: exacts[0], tokens: [250, 250], dealerBet: exactDealer },
    { round: 2, dealerSeat: 0, card: wild, dealerBet: { ...exactDealer, amount: 5 } },
  ] };
  const safe = { bets: () => [], dealerPick: () => ({ ...exactDealer, amount: 5 }) };
  const busted = { ...safe, bets: () => [{ zone: "wild", amount: 250 }] };
  assert.equal(replayStrategy(side, safe, "fixture").tokens, 275);
  assert.throws(() => replayStrategy(side, busted, "fixture"), RotationMismatch);
  assert.equal(replayGroup(side, { safe, busted }, "fixture"), null);
  assert.throws(() => comparableReplay(() => { throw new Error("bad data"); }), /bad data/);
});
