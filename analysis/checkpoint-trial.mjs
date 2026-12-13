// node analysis/checkpoint-trial.mjs older.json newer.json data/field
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import assert from "node:assert/strict";
import * as base from "../variants/integer-dealer.mjs";
import {remaining} from "../agent/strategy.mjs";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
import {forecast,decide,modes} from "./dealer-checkpoint.mjs";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const openers=Object.keys(remaining([])).filter(z=>z!=="wild");
function play(row,dir){
 const side=read(join(dir,row.id+".json"))[row.role];
 const paths={},cache=new Map(),results={};
 for(const mode of ["base",...modes,...openers]){
  let changes=0;
  const policy={bets:base.bets,dealerPick(g){
   const pick=base.dealerPick(g);
   if(mode==="base")return pick;
   if(openers.includes(mode))return g.round===1?{...pick,zone:mode}:pick;
   if(![5,9,13].includes(g.round))return pick;
   const key=g.round+"/"+g.players[g.you].tokens;
   if(!cache.has(key))cache.set(key,decide(g,paths[g.round]??=forecast(g)));
   const next=cache.get(key)[mode];
   changes+=Number(pick.zone!==next.zone||pick.amount!==next.amount);
   return next;
  }};
  try {
   const r=replayStrategy(side,policy,row.id);
   results[mode]={chips:r.tokens,changes,checkpoints:[7,11,15].map(i=>r.trace[i].tokens)};
  }catch(e){if(!(e instanceof RotationMismatch))throw e;results[mode]=null;}
 }
 assert.equal(results.base.chips,row.scores.base.chips);
 return {...row,scores:results};
}
if(!isMainThread)parentPort.postMessage(workerData.rows.map(r=>play(r,r.id<=12084?workerData.dir:workerData.newDir)));
else{
 const [past,forward,dir,newDir=dir]=process.argv.slice(2);
 const rows=[...read(past).rows,...read(forward).rows].filter(r=>r.period!=="Agent Season 0"&&(r.us||r.period==="field"));
 const batches=await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{rows:rows.filter((_,j)=>j%6===i),dir,newDir}});
  w.once("message",resolve);w.once("error",reject);w.once("exit",code=>{if(code)reject(Error("Worker "+code))});
 })));
 console.log(JSON.stringify(batches.flat()));
}
