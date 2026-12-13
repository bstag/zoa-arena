// Compare all fixed openers. Equal round-one payouts give identical future inputs
// to Integer Dealer, so replay each distinct payout once per schedule.
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import assert from "node:assert/strict";
import * as base from "../variants/integer-dealer.mjs";
import {remaining} from "../agent/strategy.mjs";
import {settleDealer} from "../sim/engine.mjs";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
import {nudge} from "./consistent-play.mjs";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const openers=Object.keys(remaining([])).filter(z=>z!=="wild");
function run(groups,dir,newDir){
 const output=[];
 for(const group of groups){
  const id=group[0].id;
  const game=read(join(id<=12084?dir:newDir,id+".json"));
  const schedules=new Map();
  for(const {role,period,us,rival,target,scores} of group){
   const s=game[role];
   assert.equal(s.rounds[0].dealerSeat,0);
   const key=JSON.stringify(s.rounds.map(r=>[r.card,r.dealerSeat,r.dealerSeat?r.dealerBet.zone:null]));
   if(!schedules.has(key)){
    const memo=new Map(),chips={};
    for(const k of [...openers,"redMicro","blueOxMicro"]){
     const micro=k.endsWith("Micro"),zone=micro?(k==="redMicro"?"x:red:ox":"x:blue:ox"):k;
     const delta=settleDealer({zone,amount:1},s.rounds[0].card);
     const identity=micro+"/"+delta;
     if(!memo.has(identity)){
      const policy={dealerPick(g){
       const pick=base.dealerPick(g);
       return g.round===1?{...pick,zone}:pick;
      },bets(g){
       const lines=base.bets(g);
       return micro&&g.round<=12?nudge(g,lines).midMicro:lines;
      }};
      try {memo.set(identity,replayStrategy(s,policy,id).tokens);}
      catch(e){if(!(e instanceof RotationMismatch))throw e;memo.set(identity,null);}
     }
     chips[k]=memo.get(identity);
    }
    schedules.set(key,chips);
   }
   const chips=schedules.get(key);
   assert.equal(chips["x:blue:lion"],scores.base.chips);
   output.push({id,role,period,us,rival,target,chips});
  }
 }
 return output;
}
if(!isMainThread)parentPort.postMessage(run(workerData.groups,workerData.dir,workerData.newDir));
else {
 const [past,forward,dir,newDir=dir]=process.argv.slice(2);
 const groups=Object.values(Object.groupBy([...read(past).rows,...read(forward).rows],r=>r.id));
 const parts=await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{groups:groups.filter((_,j)=>j%6===i),dir,newDir}});
  w.once("message",resolve);w.once("error",reject);w.once("exit",code=>{if(code)reject(Error("Worker "+code))});
 })));
 console.log(JSON.stringify(parts.flat()));
}
