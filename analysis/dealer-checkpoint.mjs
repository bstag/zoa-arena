import {remaining} from "../agent/strategy.mjs";
import * as base from "../variants/integer-dealer.mjs";
import {settleDealer} from "../sim/engine.mjs";
import {buildMarket,solveWeights} from "../variants/converged-kelly.mjs";
import {houseBet} from "./house-schedule.mjs";
import {randomFrom} from "./parallel-futures.mjs";

// Fixed upper medians from 6,010 Season 0 seat histories before rounds 5, 9, 13 and 17.
const target={5:300,9:360,13:698,17:4520};
const card=z=>z==="wild"?{wild:true}:{color:z.split(":")[1],shape:z.split(":")[2]};
const key=c=>c.wild?"wild":"x:"+c.color+":"+c.shape;
const cache=new Map();
function multiplier(history,seat,random,draw){
 const left=remaining(history);
 const dealerBet=houseBet(left,seat,random(),random());
 const id=Object.values(left).join("")+dealerBet.zone;
 if(!cache.has(id)){
  const {outcomes,gross}=buildMarket({history,deckLeft:19-history.length,dealerBet});
  const weights=solveWeights(outcomes,gross,64,1e-5);
  const live=Object.keys(left).filter(z=>left[z]);
  const map=new Map(outcomes.map((o,i)=>[live[i],o.assets.reduce((s,j)=>s+gross[j]*weights[j],0)]));
  if(cache.size>40000)cache.clear();
  cache.set(id,map);
 }
 return cache.get(id).get(key(draw));
}
export function forecast(g,samples=12){
 const left=remaining(g.history),deck=Object.keys(left).flatMap(z=>Array(left[z]).fill(z));
 return Object.entries(left).filter(([,n])=>n).map(([z,n])=>{
  const first=card(z),factors=[];
  for(let i=0;i<samples;i++){
   const rand=randomFrom("checkpoint-v1/"+g.history.map(key).join(",")+"/"+z+"/"+i);
   const rest=deck.slice(),history=g.history.concat(first);
   rest.splice(rest.indexOf(z),1);
   let factor=1;
   for(let seat=1;seat<=3;seat++){
    const draw=card(rest.splice(Math.floor(rand()*rest.length),1)[0]);
    factor*=multiplier(history,seat,rand,draw);
    history.push(draw);
   }
   factors.push(factor);
  }
  return {first,n,factors};
 });
}
export const modes=["tree","size","call","trailing","protect"];
export function decide(g,paths){
 const pick=base.dealerPick(g),stack=g.players[g.you].tokens;
 const out=Object.fromEntries(modes.map(m=>[m,pick]));
 if(stack<15||![5,9,13].includes(g.round))return out;
 const goal=target[g.round+4];
 function measure(p){
  let growth=0,hits=0,floor=Infinity;
  for(const {first,n,factors} of paths){
   const chips=stack+settleDealer(p,first);
   if(chips<5)return null;
   growth+=n*Math.log(chips/stack);
   floor=Math.min(floor,chips);
   for(const f of factors)hits+=n*Number(chips*f>=goal)/factors.length;
  }
  return {growth:growth/g.deckLeft,hits:hits/g.deckLeft,floor};
 }
 const start=measure(pick);
 if(!start)return out;
 const scores=Object.fromEntries(modes.map(m=>[m,0]));
 for(const zone of Object.keys(remaining(g.history))){
  const stakes=new Set([pick.amount,...[.6,.8,.95,1.05,1.2,1.4].map(s=>Math.round(s*pick.amount))]);
  for(const amount of stakes){
   if(amount<5||amount>stack)continue;
   const p={zone,amount},v=measure(p);
   if(!v||v.growth<start.growth-.005)continue;
   const score=v.hits-start.hits+2*(v.growth-start.growth);
   if(score<.015)continue;
   for(const mode of modes){
    if(mode==="call"&&amount!==pick.amount)continue;
    if(mode==="size"&&zone!==pick.zone)continue;
    if(mode==="protect"&&(zone!==pick.zone||v.floor<=start.floor))continue;
    if(mode==="trailing"&&stack>=target[g.round])continue;
    if(score>scores[mode]){scores[mode]=score;out[mode]=p;}
   }
  }
 }
 return out;
}
