// node analysis/consistent-replay.mjs profit-final.json data/field
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import {replayStrategy,RotationMismatch,recordedActions,checkRecordedDelta} from "./replay-round.mjs";
import * as base from "../variants/integer-dealer.mjs";
import {choices,modes} from "./consistent-play.mjs";
import assert from "node:assert/strict";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
function trial(s,id){
 const cache=new Map(),scores={};
 for(const mode of modes){
  let changes=0;
  const result=replayStrategy(s,{dealerPick:base.dealerPick,bets(g){
   const key=g.round+"/"+g.players[g.you].tokens;
   if(!cache.has(key))cache.set(key,choices(g,base.bets(g)));
   const v=cache.get(key);
   changes+=Number(v[mode]!==v.base);
   return v[mode];
  }},id);
  scores[mode]={chips:result.tokens,changes};
 }
 return scores;
}
function run(groups,dir){
 const output=[];
 let excluded=0;
 for(const group of groups){
  const id=group[0].id,game=group[0].game??read(join(dir,id+".json"));
  assert.equal(game.match.id,id);
  const schedules=new Map();
  for(const {role,period} of group){
   const s=game[role], rival=game[role==="defender"?"challenger":"defender"];
   if(game.match.resolution!=="score"||[s,rival].some(a=>a?.rounds?.length!==19||a.table?.length!==4||+a.humanSeat!==0)){excluded++;continue;}
   for(const side of [s,rival]){
    let chips=250;
    for(const r of side.rounds){
     checkRecordedDelta(r,0,recordedActions(r,0),id);
     chips+=r.deltas[0]??0;
     assert.equal(chips,r.tokens[0]);
    }
    assert.equal(chips,+side.score);
   }
   const key=JSON.stringify(s.rounds.map(r=>[r.card,r.dealerSeat,r.dealerSeat?r.dealerBet.zone:null]));
   try{
    if(!schedules.has(key))schedules.set(key,trial(s,id));
    output.push({id,role,period,us:s.userId===395,rival:rival.userId,target:+rival.score,scores:schedules.get(key)});
   }catch(e){if(!(e instanceof RotationMismatch))throw e;excluded++;}
  }
 }
 return {output,excluded};
}
if(!isMainThread)parentPort.postMessage(run(workerData.groups,workerData.dir));
else{
 const [file,dir]=process.argv.slice(2);
 const groups=file==="fresh"?[]:Object.values(Object.groupBy(read(file).rows.filter(r=>r.id<=12084).map(r=>({id:r.id,role:r.role,period:r.season})),r=>r.id));
 if(file==="fresh"){
  const ids=process.argv[4]?read(process.argv[4]):readdirSync(dir)
    .filter(f=>/^\d+\.json$/.test(f)).map(f=>Number.parseInt(f,10)).filter(id=>id>12084).sort((a,b)=>a-b);
  const games=ids.map(id=>read(join(dir,id+".json")));
  assert.equal(new Set(games.map(g=>g.match.id)).size,games.length);
  for(const game of games){
   const id=game.match.id;
   const ours=["defender","challenger"].find(k=>game[k]?.userId===395);
   const period=ours?(id<=14023?"recent":"new"):"field";
   groups.push((ours?[ours]:["challenger","defender"]).map(role=>({game,id,role,period})));
  }
 }
 const batches=await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
  const worker=new Worker(new URL(import.meta.url),{workerData:{groups:groups.filter((_,j)=>j%6===i),dir}});
  worker.once("message",resolve);worker.once("error",reject);worker.once("exit",c=>{if(c)reject(Error("worker "+c))});
 })));
 console.log(JSON.stringify({ids:groups.map(g=>g[0].id),excluded:batches.reduce((s,b)=>s+b.excluded,0),rows:batches.flatMap(b=>b.output)}));
}
