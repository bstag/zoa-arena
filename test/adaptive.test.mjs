import test from "node:test";
import assert from "node:assert/strict";
import { createPanel, median, rankOf } from "../analysis/reference-panel.mjs";
import { adaptiveGame, actionFor } from "../analysis/adaptive-policies.mjs";
import { recovery } from "../analysis/recovery-policies.mjs";
import { sampleSchedule } from "../analysis/house-schedule.mjs";
import { deckFromSeed, settleDealer } from "../sim/engine.mjs";
import { playGame } from "../sim/simulate.mjs";
import * as base from "../variants/integer-dealer.mjs";
import * as five from "../variants/integer-dealer-five-chip.mjs";

test("midrank ties, the two tails and the intersection with the 200-chip gate", () => {
  assert.equal(rankOf(50,[10,50,50,90]),0.5);
  assert.equal(median([40,10,20,30]),25);
  const refs = Array.from({length:20}, (_,i) => 100 + i*10);
  assert.equal(actionFor("adaptive",95,refs),"surge");
  assert.equal(actionFor("adaptive",125,refs),"raise");
  assert.equal(actionFor("adaptive",195,refs),"keep");
  assert.equal(actionFor("adaptive",265,refs),"protect");
  assert.equal(actionFor("double-check",201,[400,500]),"keep");
  assert.equal(actionFor("double-check",200,[400,500]),"raise");
  assert.equal(actionFor("double-check",90,[50,60]),"keep");
});

test("reference balances match standalone public replays before each turn", () => {
  for (const seed of ["alpha-p","beta-p","gamma-p"]) {
    const deck = deckFromSeed(seed);
    const schedule = sampleSchedule(seed,deck);
    const step = createPanel();
    const refs = [base, { ...base, dealerPick: g => g.round === 1
      ? { ...base.dealerPick(g), zone: "x:red:eagle" } : base.dealerPick(g) }, five];
    const traces = refs.map(p => playGame(seed,p,4,0,schedule).trace);
    for (let i=0; i<13; i++) {
      const g = { players: Array.from({length:4},(_,seat)=>({seat,tokens:250})), you:0, history:deck.slice(0,i),
        deckLeft:19-i, round:i+1, ...schedule[i] };
      const panel = step(g);
      assert.equal(panel.length,24);
      for (const [j,k] of [0,15,16].entries()) {
        assert.equal(panel[k].tokens,i ? traces[j][i-1].tokens : 250);
        if (i % 4 === 0) assert.equal(panel[k].pick.zone,traces[j][i].dealerBet.zone);
      }
    }
    assert.throws(() => step({round:1,history:[]}),/next public turn/);
  }
});

test("sharing projections is independent of candidate order and leaves both controls unchanged", () => {
  for (const extended of [false,true]) {
    const seed = "panel-order-"+extended;
    const schedule = sampleSchedule(seed,deckFromSeed(seed));
    const play = p => playGame(seed,p,4,0,schedule);
    const { policies } = adaptiveGame(extended);
    for (const [name,p] of Object.entries(policies).reverse()) {
      const actual = play(p);
      const ref = name === "integer" ? base : name === "fixed" ? recovery["chaos-phoenix"]
        : adaptiveGame(extended).policies[name];
      assert.deepEqual(actual,play(ref),name);
    }
  }
});

test("rank optimization retains the growth bound and affordable post-miss stake", () => {
  for (let i=0; i<16; i++) {
    const seed = "risk-audit-"+i;
    const cards = deckFromSeed(seed);
    const schedule = sampleSchedule(seed,cards);
    const { policies } = adaptiveGame(true);
    for (const name of ["race","repeat-race","wide-race"]) {
      const p = policies[name];
      playGame(seed, { bets:p.bets, dealerPick(g) {
        const chosen = p.dealerPick(g), ref = base.dealerPick(g);
        if (chosen.amount !== ref.amount || chosen.zone !== ref.zone) {
          const outcomes = cards.slice(g.round-1);
          const value = pick => outcomes.reduce((s,c) => {
            const tokens = g.players[g.you].tokens + settleDealer(pick,c);
            assert.ok(tokens >= 5);
            return s + Math.log(tokens);
          },0)/outcomes.length;
          assert.ok(value(chosen) >= value(ref)-0.010000001);
        }
        return chosen;
      } },4,0,schedule);
    }
  }
});
