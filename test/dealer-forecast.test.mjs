import {test} from "node:test";
import assert from "node:assert/strict";
import {remaining} from "../agent/strategy.mjs";
import {settleDealer} from "../sim/engine.mjs";
import {dealerPick} from "../variants/integer-dealer.mjs";
import {estimator,tiedCalls} from "../analysis/dealer-forecast.mjs";
const profile={count:10,opening:{zone:"x:blue:lion",amount:94},parts:{
 dealer:{name:"integer",error:.03},early:{name:"integer"},middle:{name:"integer"},finish:{name:"integer"}}};
const deck=Object.keys(remaining([])).filter(z=>z!=="wild").map(z=>{
 const [,color,shape]=z.split(":");return {color,shape};
});
const state=history=>({round:history.length+1,players:[{tokens:125},{},{},{}],you:0,
 history,deckLeft:19-history.length,dealerSeat:history.length%4,dealerBet:{zone:"x:red:ox",amount:10}});
test("forecast settles the previous call only when its card becomes public",()=>{
 const model=estimator(profile);
 const g=state([]);
 const first=model(g);
 assert.equal(first.stack,250);
 assert.equal(model(g),first);
 assert.equal(model(state([deck[0]])).stack,1190);
 assert.throws(()=>model(state(deck.slice(0,4))),/Missing observed/);
});
test("switches preserve stake and full payout histogram, including duplicate wilds",()=>{
 let changed=0;
 for(let i=0;i<16;i++){
  const g=state([...deck.slice(i),...deck.slice(0,i)].slice(0,8));
  const pick=dealerPick(g);
  const cards=[...deck.filter(c=>!g.history.includes(c)),{wild:true},{wild:true},{wild:true}];
  const hist=p=>cards.map(c=>settleDealer(p,c)).sort((a,b)=>a-b);
  for(const c of cards){
   const pred={stack:250,pick:{zone:c.wild?"wild":"x:"+c.color+":"+c.shape,amount:100}};
   for(const p of Object.values(tiedCalls(g,pick,pred,profile))){
    assert.equal(p.amount,pick.amount);
    assert.deepEqual(hist(p),hist(pick));
    changed+=Number(p.zone!==pick.zone);
   }
   for(const p of Object.values(tiedCalls(g,pick,pred,{...profile,opening:null})))assert.equal(p,pick);
  }
 }
 assert.ok(changed>0);
});
