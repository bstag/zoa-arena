// node analysis/dealer-forecast-trial.mjs short.json actions.json data/field [laterDirectory]
import {readFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {buildProfile} from "./opponent-model.mjs";
import {estimator,tiedCalls,strategies} from "./dealer-forecast.mjs";
import {panelModes,profiles,panelForecast,panelChoices,agreement} from "./stack-panel.mjs";
import {openingPick,additions} from "./adaptive-recovery.mjs";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
import {bets} from "../variants/integer-dealer.mjs";
const panel=isMainThread?process.argv.includes("--panel"):workerData.panel;
const read=f=>JSON.parse(readFileSync(f,"utf8"));
function trial(row,game,models){
 const profile=models[0];
 const side=game[row.role],opponent=game[row.role==="defender"?"challenger":"defender"];
 const forecast=panel?panelForecast(models):estimator(profile),cache=new Map(),scores={},audit=[];
 for(const mode of (panel?panelModes:strategies)){
  let changes=0;
  const policy={dealerPick(g){
   const estimate=forecast(g),pred=panel?estimate[0]:estimate,p=openingPick(g,row.profile);
   if(g.round===1||!profile.opening)return p;

   const key=g.round+"/"+g.players[0].tokens;
   if(!cache.has(key))cache.set(key,panel?panelChoices(g,p,estimate,models):tiedCalls(g,p,pred,profile));
   const picks=cache.get(key);
   if(mode==="base"){
    const actual=opponent.rounds[g.round-1],stack=opponent.rounds[g.round-2].tokens[0];
    if(actual.dealerSeat===0&&pred.pick)audit.push({round:g.round,hit:actual.dealerBet.zone===pred.pick.zone,
     naive:actual.dealerBet.zone===p.zone,ours:g.players[0].tokens,actual:stack,pred:pred.stack,
     close:Math.abs(pred.stack-stack)<=.1*stack,changed:(picks.race??picks.behind).zone!==p.zone,
     ...(panel?agreement(g.players[0].tokens,estimate):{})});
   }
   if(picks[mode].zone!==p.zone)changes++;
   return picks[mode];
  },bets(g){
   forecast(g);
   const key=g.round+"/"+g.players[0].tokens;
   if(!cache.has(key)){
    const lines=bets(g);
    cache.set(key,g.players[0].tokens<=100?additions(g,lines)[0]?.lines??lines:lines);
   }
   return cache.get(key);
  }};
  try{
   const r=replayStrategy(side,policy,row.id);
   scores[mode]={chips:r.tokens,changes};
  }catch(e){if(!(e instanceof RotationMismatch))throw e;scores[mode]=null;}
 }
 assert.equal(scores.base.chips,row.after);
 const {id,role,period,us,rival,target}=row;
 return {id,role,period,us,rival,target,scores,audit};
}
if(!isMainThread){
 const {dir,later,rows}=workerData;
 parentPort.postMessage(rows.map(({row,profile})=>trial(row,read(join(row.id<=12084?dir:later,row.id+".json")),profile)));
}else{
 const [file,samples,dir,later=dir]=process.argv.slice(2).filter(v=>v!=="--panel");
 const games=read(samples).filter(g=>g.id<=12084);
 const history=new Map(),times=new Map();
 for(const {id,at,start,seed,sides} of games){
  times.set(id,{start,seed});
  for(const p of sides){
   const h=history.get(p.id)??[];
   h.push({...p,at,seed,matchId:id});history.set(p.id,h);
  }
 }
 // Freeze later profiles at the archive boundary. Exclude same-game samples.
 const end=Math.max(...games.map(g=>g.at));
 const jobs=read(file).filter(r=>r.after!=null).map(({changes,...row})=>{
  const {start,seed}=times.get(row.id)??{start:row.id>12084?end:0};
  const h=(history.get(row.rival)??[]).filter(p=>p.matchId<row.id&&p.at<start-86400000).slice(-32);
  return {row,profile:panel?profiles(h,start,seed):[buildProfile(h,start,seed)]};
 });
 const results=await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{dir,later, panel,rows:jobs.filter((_,j)=>j%6===i)}});
  w.once("message",resolve);w.once("error",reject);w.once("exit",c=>{if(c)reject(Error("Worker "+c))});
 })));
 console.log(JSON.stringify(results.flat()));
}

