// Cross-check the short-stack rule on every available seat.
// node analysis/short-replay.mjs opening-recovery.json data/field [laterDirectory]
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {Worker,isMainThread,parentPort,workerData} from "node:worker_threads";
import * as base from "../variants/integer-dealer.mjs";
import {opening,openingPick,additions} from "./adaptive-recovery.mjs";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
function run({rows,dir,later}){
 const output=[];
 for(const r of rows){
  const game=read(join(r.id<=12084?dir:later,r.id+".json"));
  const changes=[];
  const policy={dealerPick:g=>openingPick(g,r.profile),bets(g){
   const lines=base.bets(g);
   const stack=g.players[0].tokens;
   if(stack>100||g.round<10||g.round>14)return lines;
   const alt=additions(g,lines)[0];
   if(!alt)return lines;
   changes.push({round:g.round,stack,old:lines,...alt});
   return alt.lines;
  }};
  try{
   const result=replayStrategy(game[r.role],policy,r.id);
   output.push({...r,after:result.tokens,changes});
  }catch(e){if(!(e instanceof RotationMismatch))throw e;output.push({...r,after:null});}
 }
 return output;
}
if(!isMainThread)parentPort.postMessage(run(workerData));
else{
 const [file,dir,later=dir]=process.argv.slice(2);
 const a=read(file),history=new Map();
 for(const group of Object.values(Object.groupBy(a,r=>r.id))){
  const id=group[0].id;
  if(id>12084)continue;
  const game=read(join(dir,id+".json"));
  for(const r of group){
   r.at=Date.parse(game.match.resolvedAt);
   const h=history.get(r.rival)??[];
   h.push({rival:r.rival,id,at:r.at,zone:game[r.role==="defender"?"challenger":"defender"].rounds[0].dealerBet.zone});
   history.set(r.rival,h);
  }
 }
 for(const h of history.values())h.sort((a,b)=>a.at-b.at);
 const rows=a.map(({id,role,period,us,rival,target,chips,at})=>{
  const cutoff=id<=12084?at-7200000:Number.MAX_SAFE_INTEGER;
  const h=(history.get(rival)??[]).filter(x=>x.id<id&&x.at<cutoff).slice(-3);
  const profile=opening(rival,h,cutoff);
  return {id,role,period,us,rival,target,profile,before:chips[profile.zone??"x:blue:lion"]};
 });
 const parts=await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:{rows:rows.filter((_,j)=>j%6===i),dir,later}});
  w.once("message",resolve);w.once("error",reject);w.once("exit",code=>{if(code)reject(Error("worker "+code))});
 })));
 console.log(JSON.stringify(parts.flat()));
}
