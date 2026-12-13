import {remaining} from "../agent/strategy.mjs";
import {settleDealer,playerWinners,settleWinningBet} from "../sim/engine.mjs";
import {checkBets,checkDealer} from "../agent/wagers.mjs";
import {reconstruct} from "./opponent-model.mjs";

// One forecast per match. Only previously revealed cards and our table's
// already announced house calls are consumed. Never read a rival replay here.
export function estimator(profile) {
 const model=reconstruct(profile),steps=[];
 let previous,stack=250;
 return g=>{
  if(steps[g.round-1])return steps[g.round-1];
  if(g.round!==steps.length+1||g.history.length!==steps.length)throw Error("Missing observed round");
  if(previous){
   const c=g.history.at(-1);
   if(previous.pick)stack+=settleDealer(previous.pick,c);
   else {
    const winners=playerWinners(c,previous.house);
    for(const b of previous.lines)stack+=settleWinningBet(b,winners,previous.house);
   }
  }
  const state={...g,players:g.players.map((p,i)=>({seat:i,tokens:i===g.you?stack:250}))};
  if(stack<5)previous={lines:[],house:g.dealerBet};
  else if(g.dealerSeat===g.you)previous={pick:checkDealer(state,model.dealerPick(state))};
  else previous={lines:checkBets(state,model.bets(state)),house:g.dealerBet};
  const result={stack,pick:previous.pick};
  steps.push(result);
  return result;
 };
}

export const strategies=["base","mirror","ahead","race","behind","strict","late","down25","down50","down25late","down25strict"];
export function tiedCalls(g,pick,prediction,profile){
 const out=Object.fromEntries(strategies.map(s=>[s,pick]));
 if(!prediction.pick||!profile.opening||profile.parts.dealer.status==="uncertain"||
    ![5,9,13,17].includes(g.round)||g.players.length!==4)return out;
 const stack=g.players[g.you].tokens;
 const left=remaining(g.history);
 const deck=Object.entries(left).flatMap(([zone,n])=>{
  const [,color,shape]=zone.split(":");
  return Array(n).fill(zone==="wild"?{wild:true}:{color,shape});
 });
 const pay=p=>deck.map(c=>settleDealer(p,c));
 const theirs=pay(prediction.pick).map(v=>v+prediction.stack);
 const orig=pay(pick);
 const sig=values=>values.slice().sort((a,b)=>a-b).join(",");
 const shape=sig(orig);
 function score(values){
  let close=0,race=0;
  for(let i=0;i<deck.length;i++){
   const diff=Math.log((stack+values[i]+1)/(theirs[i]+1));
   close-=Math.abs(diff);
   race+=1/(1+Math.exp(-diff/.15));
  }
  return {close:close/deck.length,race:race/deck.length};
 }
 const start=score(orig);
 let align=pick,escape=pick,best=start.close,peak=start.race;
 for(const zone of Object.keys(left)){
  if(zone===pick.zone)continue;
  const p={...pick,zone},v=pay(p);
  if(sig(v)!==shape)continue;
  const s=score(v);
  if(s.close>best+1e-10){align=p;best=s.close;}
  if(s.race>peak+1e-10){escape=p;peak=s.race;}
 }
 if(peak<start.race+.01)escape=pick;
 out.mirror=align;
 if(stack>=prediction.stack*1.1)out.ahead=align;
 out.race=escape;
 if(stack<.9*prediction.stack)out.behind=escape;
 if(profile.parts.dealer.error<=.05&&profile.count>=8)out.strict=escape;
 if(g.round>=13)out.late=escape;
 if(stack<.75*prediction.stack){
  out.down25=escape;
  if(stack<.5*prediction.stack)out.down50=escape;
  if(g.round>=13)out.down25late=escape;
  out.down25strict=out.strict;
 }
 return out;
}

