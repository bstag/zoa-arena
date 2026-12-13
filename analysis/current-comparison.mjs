import { readFileSync } from "node:fs";
import { Worker,isMainThread,workerData,parentPort } from "node:worker_threads";
import * as live from "../variants/integer-dealer.mjs";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
import {normalizeReplayScores} from "../agent/replay-cache.mjs";
import assert from "node:assert/strict";
const read=f=>JSON.parse(readFileSync(f,"utf8"));
if(!isMainThread){
 const out=[];
 for(const group of workerData){
  const game=normalizeReplayScores(read("data/field/"+group[0].id+".json"));
  for(const r of group){
   const side=game[r.role];
   assert.equal(game[r.role==="defender"?"challenger":"defender"].score,r.target);
   try {
    const chips=replayStrategy(side,live,r.id).tokens;
    out.push({...r,live:chips,original:side.score});
   } catch(e){if(!(e instanceof RotationMismatch))throw e;}
  }
 }
 parentPort.postMessage(out);
}else{
 const held=new Map(read("field-holdout.json").held.map(r=>[r.id+r.role,r]));
 const groups=Object.values(Object.groupBy(read("profit-final.json").rows.map(({id,role,us,season,target,scores})=>{
  const h=held.get(id+role);
  if(h)assert.equal(h.chips[0],scores.base.chips);
  return {id,role,us,season,target,chaos:scores.base.chips,evolved:h?.chips[1]};
 }),r=>r.id));
 const rows=(await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
  const w=new Worker(new URL(import.meta.url),{workerData:groups.filter((_,j)=>j%6===i)});
  w.once("message",resolve);w.once("error",reject);
 })))).flat();
 const recent=rows.filter(r=>r.evolved!=null);
 const defense=a=>a.filter(r=>r.role==="defender");
 const us=a=>a.filter(r=>r.us);
 for(const [label,a] of Object.entries({all:rows,s1:rows.filter(r=>r.season.endsWith("1")),recent,defense:defense(recent),own:us(recent),ownDefense:defense(us(recent)),ownS1Defense:defense(us(rows.filter(r=>r.season.endsWith("1"))))})){
  console.log(label,a.length);
  for(const k of ["live","chaos",...(a.every(r=>r.evolved!=null)?["evolved"]:[]),...(a.every(r=>r.us)?["original"]:[])]){
   const w=a.filter(r=>r[k]>r.target).length,t=a.filter(r=>r[k]===r.target).length;
   console.log(k,w,a.length-w-t,t,(100*w/a.length).toFixed(2),a.filter(r=>r[k]<.75*r.target).length);
  }
  const flips=(k,j)=>a.filter(r=>r[k]>r.target&&r[j]<=r.target).length;
  console.log("Live gains/lost",flips("live","chaos"),flips("chaos","live"));
 }
}
