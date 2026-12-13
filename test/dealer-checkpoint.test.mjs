import test from "node:test";
import assert from "node:assert/strict";
import {forecast,decide} from "../analysis/dealer-checkpoint.mjs";
import {dealerPick} from "../variants/integer-dealer.mjs";
import {checkDealer} from "../agent/wagers.mjs";
import {settleDealer} from "../sim/engine.mjs";

test("checkpoint projections count duplicates and use only the public prefix",()=>{
 const g={history:[{wild:true},{color:"blue",shape:"lion"},{color:"red",shape:"ox"},{color:"green",shape:"man"}],
  round:5,deckLeft:15,players:[{tokens:180},{},{},{}],you:0,dealerSeat:0};
 const paths=forecast(g,3);
 assert.deepEqual(paths,forecast({...g,players:[{tokens:500},{},{},{}]},3));
 assert.equal(paths.reduce((s,p)=>s+p.n,0),15);
 assert.equal(paths.find(p=>p.first.wild).n,2);
 for(const p of paths){
  assert.equal(p.factors.length,3);
  assert.ok(p.factors.every(x=>Number.isFinite(x)&&x>0));
 }
 const base=dealerPick(g),options=decide(g,paths);
 assert.equal(options.size.zone,base.zone);
 assert.equal(options.call.amount,base.amount);
 for(const pick of Object.values(options)){
  checkDealer(g,pick);
  const delta=paths.reduce((s,p)=>{
   const chips=180+settleDealer(pick,p.first);
   assert.ok(chips>=5);
   return s+p.n*Math.log(chips/(180+settleDealer(base,p.first)));
  },0)/g.deckLeft;
  assert.ok(delta>=-.005000001);
 }
});
