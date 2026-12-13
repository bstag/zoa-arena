import {remaining, MIN_BET} from "../agent/strategy.mjs";
import * as integer from "../variants/integer-dealer.mjs";
import {buildMarket} from "../variants/converged-kelly.mjs";
import {evaluate} from "./profit-floor.mjs";
import {settleDealer} from "../sim/engine.mjs";

const exact=new Set(Object.keys(remaining([])).filter(z=>z!=="wild"));
// History is a snapshot of completed public games available before the decision.
// at and cutoff are epoch milliseconds. Only distinct matches for this ID count.
export function opening(rival,history,cutoff,fast=false) {
  if(!Number.isSafeInteger(rival)||rival<=0||!Number.isFinite(cutoff))return {reason:"unknown",count:0};
  const seen=new Set();
  const last=history.filter(h=>h.rival===rival&&Number.isSafeInteger(h.id)&&Number.isFinite(h.at)&&h.at<cutoff)
    .sort((a,b)=>b.at-a.at||b.id-a.id)
    .filter(h=>!seen.has(h.id)&&seen.add(h.id)).slice(0,3);
  const count=last.length;
  if(count<3&&!(fast&&count===2))return {reason:"new",count};
  const zone=last.map(h=>h.zone).find(z=>exact.has(z)&&last.filter(h=>h.zone===z).length>=2);
  return zone?{reason:"majority",count,zone}:{reason:"mixed",count};
}

export function openingPick(g,profile){
  const p=integer.dealerPick(g);
  return g.players.length===4&&g.round===1&&g.dealerSeat===g.you&&exact.has(profile?.zone)
    ? {...p,zone:profile.zone}:p;
}

// A five-chip increase funded either from cash or a single existing line.
// Test even already held colors and shapes, including the other lines' losses.
export function additions(g,lines){
  if(g.round<10||g.round>14)return [];
  const stack=g.players[g.you].tokens;
  const market=buildMarket(g),initial=evaluate(market,stack,lines);
  const options=[];
  for(const [j,zone] of market.zones.entries()){
    if(!/^[cs]:/.test(zone))continue;
    const prob=market.outcomes.reduce((s,o)=>s+(o.assets.includes(j)?o.probability:0),0);
    if(prob*market.gross[j]<=1+1e-9)continue;
    for(const source of [null,...lines]){
      if(source?.zone===zone)continue;
      const a=new Map(lines.map(b=>[b.zone,b.amount]));
      if(source){
        if(source.amount<2*MIN_BET)a.delete(source.zone);
        else a.set(source.zone,source.amount-MIN_BET);
      }
      const held=a.has(zone);
      a.set(zone,(a.get(zone)??0)+MIN_BET);
      const next=Array.from(a,([zone,amount])=>({zone,amount}));
      const v=evaluate(market,stack,next);
      if(!v||stack+v.floor<(g.dealerSeat===3?10:5))continue;
      options.push({zone,prob,held,source:source?.zone??"cash",lines:next,gain:v.log-initial.log});
    }
  }
  return options.sort((a,b)=>b.gain-a.gain);
}

export function dealerChanges(g,pick){
  const stack=g.players[g.you].tokens;
  const cards=Object.entries(remaining(g.history)).flatMap(([z,n])=>{
    const [,color,shape]=z.split(":");
    return Array(n).fill(z==="wild"?{wild:true}:{color,shape});
  });
  const payout=p=>cards.map(c=>settleDealer(p,c));
  const sig=p=>payout(p).sort((a,b)=>a-b).join(",");
  const same=sig(pick),alts=[];
  for(const zone of [...exact,"wild"]){
    const p={...pick,zone};
    if(zone===pick.zone||payout(p).some(d=>stack+d<5))continue;
    alts.push({kind:sig(p)===same?"equal":"call",p});
  }
  for(const scale of [.8,1.2]){
    const amount=Math.max(5,Math.min(stack-5,Math.round(pick.amount*scale)));
    if(stack>=10&&amount!==pick.amount)alts.push({kind:amount<pick.amount?"cut":"raise",p:{...pick,amount}});
  }
  return alts;
}
