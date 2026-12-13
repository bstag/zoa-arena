import test from "node:test";
import assert from "node:assert/strict";
import { COLORS, SHAPES } from "../agent/strategy.mjs";
import { checkBets } from "../agent/wagers.mjs";
import { playerWinners, settleWinningBet } from "../sim/engine.mjs";
import { alternatives, coverageMarket } from "../analysis/profit-floor.mjs";
import { asymmetric, targets } from "../analysis/asymmetric.mjs";

const cards = COLORS.flatMap(color => SHAPES.map(shape => ({ color, shape })));
const left = c => c.color === "blue" || c.shape === "eagle" || (c.color === "green" && c.shape === "lion");
const g = { players: [{ tokens: 250 }], you: 0, dealerBet: { zone: "x:blue:eagle" },
  history: [...cards.filter(c => !left(c)), { wild: true }], deckLeft: 10, round: 10 };

test("overlap levels count both wilds and meet the loss limit on every card", () => {
  const market = coverageMarket(g);
  const options = alternatives(g, market, []);
  const picks = asymmetric(g, market, options);
  for (const [mode, threshold] of Object.entries(targets)) {
    const pick = picks[mode];
    if (["tail80","tail90","smallTail80"].includes(mode)) {
      assert.equal(pick, options.base);
      continue;
    }
    assert.notEqual(pick, options.base);
    const bets = checkBets(g, pick.lines);
    const zones = new Set(bets.map(b => b.zone));
    assert.ok(cards.some(c => [`x:${c.color}:${c.shape}`, `c:${c.color}`, `s:${c.shape}`].every(z => zones.has(z))));
    const deltas = [...cards.filter(left), { wild: true }, { wild: true }].map(card => {
      const winners = playerWinners(card, g.dealerBet);
      return bets.reduce((v,b) => v + settleWinningBet(b, winners, g.dealerBet), 0);
    });
    assert.equal(Math.min(...deltas), pick.floor);
    assert.ok(pick.floor >= -37.5);
    const rate = deltas.filter(d => d > 0).length / g.deckLeft;
    assert.ok(rate >= threshold && Math.abs(rate - pick.profit) < 1e-9);
  }
});

test("downside-required variants can leave one losing card in ten", () => {
  const market = coverageMarket(g);
  const options = alternatives(g, market, [
    { zone: "wd", amount: 165 }, { zone: "wild", amount: 55 }, { zone: "x:green:lion", amount: 20 }
  ]);
  const picks = asymmetric(g, market, options);
  for (const mode of ["tail80","tail90","smallTail80"]) {
    const pick = picks[mode];
    assert.notEqual(pick, options.base);
    assert.ok(pick.floor < 0 && pick.floor >= -37.5);
    assert.ok(Math.abs(pick.profit - .9) < 1e-9);
  }
});

test("overlap falls back outside the intervention window and on short stacks", () => {
  const market = coverageMarket(g);
  for (const state of [{ ...g, round: 14 }, { ...g, players: [{ tokens: 14 }] }]) {
    const options = alternatives(state, market, []);
    assert.ok(Object.values(asymmetric(state, market, options)).every(p => p === options.base));
  }
});

test("cover earns 80 on each possible draw, including wilds", () => {
  const market = coverageMarket(g);
  assert.ok(Math.abs(market.cost - 25 / 33) < 1e-9);
  const { floor, base } = alternatives(g, market, [
    { zone: "wd", amount: 175 }, { zone: "x:green:lion", amount: 25 }, { zone: "wild", amount: 50 }
  ]);
  assert.equal(base.floor, 25);
  assert.equal(floor.floor, 80);
  for (const card of [...cards.filter(left), { wild: true }]) {
    const winners = playerWinners(card, g.dealerBet);
    assert.equal(checkBets(g, floor.lines).reduce((v, b) => v + settleWinningBet(b, winners, g.dealerBet), 0), 80);
  }
});

test("no forced cover on a full deck or an unaffordable portfolio", () => {
  const full = coverageMarket({ ...g, history: [], deckLeft: 19 });
  assert.ok(full.cost >= 1 - 1e-9);
  const poor = { ...g, players: [{ tokens: 5 }] };
  const choices = alternatives(poor, coverageMarket(poor), []);
  assert.equal(choices.base, choices.floor);
});

test("wild dealer rider increases the last wild's profit", () => {
  const last = { ...g, history: [...cards, { wild: true }, { wild: true }], deckLeft: 1,
    dealerBet: { zone: "wild" } };
  assert.equal(alternatives(last, coverageMarket(last), []).floor.floor, 2500);
});
