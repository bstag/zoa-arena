import { buildMarket } from "../variants/converged-kelly.mjs";
import { MIN_BET as min } from "../agent/strategy.mjs";

export const modes = ["base","cash","transfer","short","overlap","growth","earlyGrowth","floor","micro","midMicro","lateMicro","guardMicro"];
export function choices(g, lines) {
  const stack = g.players[g.you].tokens;
  const out = Object.fromEntries(modes.map(m=>[m,lines]));
  Object.assign(out,nudge(g,lines));
  if (stack < min || g.round < 2 || g.round > 14 || (g.round < 10 && stack > 100)) return out;
  const {zones,gross,outcomes,index} = buildMarket(g);
  const reserve = g.dealerSeat === 3 && stack >= 2*min ? 2*min : min;
  const amounts = zones.map(()=>0);
  amounts[0] = stack;
  for (const b of lines) { amounts[index.get(b.zone)] += b.amount; amounts[0] -= b.amount; }
  const payouts = a=>outcomes.map(o=>o.assets.reduce((s,j)=>s+a[j]*gross[j],0));
  const before = payouts(amounts);
  const floor = Math.min(...before);
  const best = {};
  function propose(a, kinds) {
    const after = payouts(a), low = Math.min(...after);
    if (low < reserve) return;
    const gain = outcomes.reduce((s,o,i)=>s+o.probability*Math.log(after[i]/before[i]),0);
    for (const mode of kinds) {
      if (mode==="floor" && (low <= floor || gain < -.0005)) continue;
      if ((mode==="growth" || mode==="earlyGrowth") && gain <= 1e-10) continue;
      if (gain <= (best[mode]??-Infinity)+1e-12) continue;
      best[mode]=gain;
      out[mode]=a.flatMap((amount,j)=>j && amount ? [{zone:zones[j],amount}] : []);
    }
  }
  const mid = g.round>=10;
  const positive = zones.map((z,j)=>gross[j]*outcomes.reduce((s,o)=>s+(o.assets.includes(j)?o.probability:0),0)>1+1e-9);
  function fund(legs,kinds) {
    const cost=legs.length*min;
    for(let j=0;j<zones.length;j++) {
      if(amounts[j]<cost || legs.includes(j)) continue;
      const a=amounts.slice();
      a[j]-=cost;
      if(j && a[j]<min) {a[0]+=a[j]; a[j]=0;}
      for(const k of legs)a[k]+=min;
      propose(a,j===0?kinds:kinds.filter(k=>k!=="cash"));
    }
  }
  for(let j=1;j<zones.length;j++){
    if(amounts[j] || !positive[j]) continue;
    const kinds=mid?["growth","floor"]:["earlyGrowth"];
    if(mid && /^[cs]:/.test(zones[j])) {
      kinds.push("cash","transfer");
      if(stack<=100) kinds.push("short");
    }
    fund([j],kinds);
  }
  if(mid) for(const o of outcomes) {
    const legs=o.assets.filter(j=>j && positive[j] && /^[csx]:/.test(zones[j]));
    if(legs.length===3 && legs.some(j=>!amounts[j]))fund(legs,["overlap"]);
  }
  return out;
}

// Search one-chip transfers including cash. Moving into an empty wager is illegal.
// Compare the probability of gaining vs losing relative to the unchanged policy.
export function nudge(g, lines) {
  const stack=g.players[g.you].tokens;
  const out={micro:lines,midMicro:lines,lateMicro:lines,guardMicro:lines};
  if(stack<min || !lines.length || g.round>=19) return out;
  const {index,outcomes,gross}=buildMarket(g);
  const held=[{zone:null,amount:stack-lines.reduce((s,b)=>s+b.amount,0)},...lines];
  const assets=held.map(b=>b.zone===null?0:index.get(b.zone));
  const reserve=g.dealerSeat===3 && stack>=10 && g.deckLeft>3 ? 10 : 5;
  const pay=outcomes.map(o=>assets.map(j=>o.assets.includes(j)?gross[j]:0));
  const before=pay.map(v=>v.reduce((s,m,i)=>s+m*held[i].amount,0));
  const floor=Math.min(...before);
  const best={};
  for(let i=0;i<held.length;i++) {
    if(held[i].amount<=(i?min:0))continue;
    for(let j=0;j<held.length;j++){
      if(i===j)continue;
      let prob=0,gain=0,low=Infinity;
      for(let k=0;k<pay.length;k++){
        const diff=pay[k][j]-pay[k][i];
        if(diff>0)prob+=outcomes[k].probability;
        low=Math.min(low,before[k]+diff);
        gain+=outcomes[k].probability*Math.log1p(diff/before[k]);
      }
      if(prob<=.5+1e-9 || low<reserve || gain<-.0001)continue;
      for(const mode of ["micro",g.round<=12?"midMicro":"lateMicro","guardMicro"]){
        if(mode==="guardMicro" && low<floor)continue;
        const prior=best[mode];
        if(prior && (prior.prob>prob+1e-10 || (Math.abs(prior.prob-prob)<1e-10 && prior.gain>=gain)))continue;
        best[mode]={prob,gain};
        out[mode]=held.slice(1).map(({zone,amount},k)=>({zone,amount:amount+Number(k+1===j)-Number(k+1===i)}));
      }
    }
  }
  return out;
}

