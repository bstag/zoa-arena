import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {replayStrategy} from "./replay-round.mjs";
import {recovery} from "./recovery-policies.mjs";
import {remaining} from "../agent/strategy.mjs";
import {settleDealer} from "../sim/engine.mjs";
import {normalizeReplayScores} from "../agent/replay-cache.mjs";

const load = file => JSON.parse(readFileSync(file,"utf8"));
const {held} = load("field-holdout.json");
const {dates,winner} = load("field-frozen.json");
assert.deepEqual([winner.short,winner.switchRound,winner.press],[0,0,0]);
const base = recovery["chaos-phoenix"];
// Independently replay the selected stake-only rule, without shared caches.
const challenger = {bets:base.bets, dealerPick(g) {
  const p=base.dealerPick(g), stack=g.players[g.you].tokens;
  const bump=({5:winner.five,9:winner.nine,13:winner.thirteen})[g.round];
  if(!bump || stack<15) return p;
  const risk=Object.entries(remaining(g.history)).some(([z,n])=>{
    if(!n || z==="wild") return false;
    const [,color,shape]=z.split(":");
    return settleDealer(p,{color,shape})<0;
  });
  if(!risk) return p;
  return {...p,amount:Math.min(stack-5,Math.max(5,p.amount+Math.round(stack*bump)))};
}};
const matches = new Map();
for(const r of held) {
  const game=normalizeReplayScores(load("data/field/"+r.id+".json"));
  const time=Date.parse(game.match.resolvedAt);
  assert.ok(time>=Date.parse(dates[2]));
  matches.set(r.id,time);
  const rival=game[r.role==="challenger"?"defender":"challenger"];
  assert.equal(rival.score,r.target);
  r.rival=rival.userId;
  assert.equal(replayStrategy(game[r.role],challenger,r.id).tokens,r.chips[1]);
}
const order=[...matches.keys()].sort((a,b)=>matches.get(a)-matches.get(b));
const first=new Set(order.slice(0,Math.floor(order.length/2)));
const halves=[true,false].map(early=>Object.groupBy(held.filter(r=>first.has(r.id)===early),r=>r.rival));
const common=Object.keys(halves[0]).filter(k=>halves[1][k]);
const rate=(rows,i)=>rows.reduce((s,r)=>s+(1+Math.sign(r.chips[i]-r.target))/2,0)/rows.length;
const weights=common.map(k=>Math.min(...halves.map(h=>h[k].length)));
const total=weights.reduce((s,v)=>s+v,0);
const adjusted=halves.map(h=>[0,1].map(i=>common.reduce((s,k,j)=>s+weights[j]*rate(h[k],i),0)/total));
console.log({seats:held.length,matches:matches.size,rivals:new Set(held.map(r=>r.rival)).size,common:common.length,total,adjusted});
