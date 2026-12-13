// Offline only. node analysis/loss-ledger.mjs opening-recovery.json data/field [laterDirectory]
import {readFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {opening,openingPick,additions,dealerChanges} from "./adaptive-recovery.mjs";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
import * as base from "../variants/integer-dealer.mjs";
import {settleDealer,settleWinningBet} from "../sim/engine.mjs";
const [file,dir,later=dir]=process.argv.slice(2);
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const rows=read(file),history=new Map();
for(const group of Object.values(Object.groupBy(rows,r=>r.id))){
 const id=group[0].id,g=read(join(id<=12084?dir:later,id+".json"));
 for(const r of group){
  const rival=g[r.role==="defender"?"challenger":"defender"];
  assert.equal(rival.userId,r.rival);
  assert.equal(+rival.score,r.target);
  r.at=Date.parse(g.match.resolvedAt);
  if(id<=12084){
   const a=history.get(r.rival)??[];
   a.push({id,rival:r.rival,at:r.at,zone:rival.rounds[0].dealerBet.zone});
   history.set(r.rival,a);
  }
 }
}
const modes=["adaptive","fast","color","shape","missing","short","guard","cut9","press9"];
const results=[];
for(const row of rows.filter(r=>r.period!=="Agent Season 0"&&(r.us||r.period==="field"))){
 const {id,period,role,us,rival,target}=row;
 const g=read(join(id<=12084?dir:later,id+".json"));
 const side=g[role],other=g[role==="defender"?"challenger":"defender"];
 const prior=(history.get(rival)??[]).filter(h=>h.id<id);
 const cutoff=id<=12084?row.at-7200000:Number.MAX_SAFE_INTEGER;
 const profile=opening(rival,prior,cutoff),fast=opening(rival,prior,cutoff,true);
 const cache=new Map(),turns=new Map();
 const scores={base:row.chips["x:blue:lion"]},changes={};
 const actual=+side.score;
 let trace;
 function play(mode,override){
  let changed=0;
  const result=replayStrategy(side,{
   dealerPick(state){
    const p=openingPick(state,mode==="fast"?fast:profile);
    if(override?.round===state.round)return override.p;
    if(mode==="adaptive"&&!override&&[5,9,13].includes(state.round))turns.set(state.round,{state,p});
    if(state.round===9&&["cut9","press9"].includes(mode)&&state.players[0].tokens<=200){
     const v=dealerChanges(state,p).find(a=>a.kind===(mode==="cut9"?"cut":"raise"));
     if(v){changed++;return v.p;}
    }
    return p;
   },
   bets(state){
    if(override?.round===state.round)return override.lines;
    const stack=state.players[0].tokens,key=state.round+"/"+stack;
    if(!cache.has(key)){
     const lines=base.bets(state);
     cache.set(key,{lines,options:additions(state,lines)});
    }
    const {lines,options}=cache.get(key);
    if(mode==="adaptive"&&!override&&options.length)turns.set(state.round,{state,lines,options});
    const alt=options.find(a=>mode==="color"?a.zone.startsWith("c:"):mode==="shape"?a.zone.startsWith("s:"):
     mode==="missing"?!a.held&&a.source==="cash":mode==="short"?stack<=100:mode==="guard"?a.gain>=-.0001:false);
    if(alt){changed++;return alt.lines;}
    return lines;
   }
  },id);
  if(!override)changes[mode]=changed;
  return result;
 }
 for(const mode of modes){
  try{
   const res=play(mode);scores[mode]=res.tokens;
   if(mode==="adaptive")trace=res.trace;
  }catch(e){if(!(e instanceof RotationMismatch))throw e;scores[mode]=null;}
 }
 assert.equal(scores.adaptive,row.chips[profile.zone??"x:blue:lion"]);
 const record={id,period,role,us,rival,target,actual,profile,fast,scores,changes};
 if(us&&scores.adaptive<target){
  const last=trace.findLastIndex((t,i)=>t.tokens>=other.rounds[i].tokens[0]);
  const gap=last+2;
  const rd=side.rounds[gap-1];
  record.gap={round:gap,kind:rd.dealerSeat===0?"dealer":trace[gap-1].acts==="sit"?"sit":"player",
   ours:trace[gap-1].tokens,theirs:other.rounds[gap-1].tokens[0],action:trace[gap-1].acts};
  const wins={},tested={},invalid={};
  // Only the diagnostic below can see the realized draw and final score.
  for(const [round,t] of turns){
   const r=side.rounds[round-1],memo=new Map([[trace[round-1].delta,scores.adaptive]]);
   const options=t.p?dealerChanges(t.state,t.p):t.options.map(a=>({...a,kind:a.zone.startsWith("c:")?"color":"shape"}));
   for(const alt of options){
    const k=alt.kind;
    const delta=alt.p?settleDealer(alt.p,r.card):alt.lines.reduce((s,b)=>s+settleWinningBet(b,r.winners,r.dealerBet),0);
    if(!memo.has(delta)){
     try{memo.set(delta,play("adaptive",{...alt,round}).tokens);}
     catch(e){if(!(e instanceof RotationMismatch))throw e;memo.set(delta,null);}
    }
    const chips=memo.get(delta);
    if(chips===null){invalid[k]=(invalid[k]??0)+1;continue;}
    tested[k]=(tested[k]??0)+1;
    if(chips<=target||wins[k])continue;
    wins[k]={round,before:trace[round-1].acts,stack:t.state.players[0].tokens,after:alt.p?[alt.p]:alt.lines,
     zone:alt.zone,from:alt.source,prob:alt.prob,card:r.card,delta,originalDelta:trace[round-1].delta,chips};
   }
  }
  Object.assign(record,{wins,tested,invalid});
 }
 results.push(record);
}
console.log(JSON.stringify(results));
