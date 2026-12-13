import {readFileSync} from "node:fs";
import {join} from "node:path";
import {replayStrategy,RotationMismatch} from "./replay-round.mjs";
import {openingPick} from "./adaptive-recovery.mjs";
import * as base from "../variants/integer-dealer.mjs";
const [file,dir,later=dir]=process.argv.slice(2);
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const rows=read(file);
for(const r of rows){
 if(r.after==null)continue;
 const first=r.changes[0];
 r.once=r.before;
 if(!first)continue;
 const side=read(join(r.id<=12084?dir:later,r.id+".json"))[r.role];
 try{
  r.once=replayStrategy(side,{dealerPick:g=>openingPick(g,r.profile),
   bets:g=>g.round===first.round?first.lines:base.bets(g)},r.id).tokens;
 }catch(e){if(!(e instanceof RotationMismatch))throw e;r.once=null;}
}
const valid=rows.filter(r=>r.after!=null&&r.once!=null);
const own=valid.filter(r=>r.us&&!r.period.endsWith("0"));
for(const a of [valid,own,own.filter(r=>r.role==="defender"),own.filter(r=>r.id>12084),valid.filter(r=>r.period==="field")]){
 console.log("Seats",a.length);
 for(const k of ["before","once","after"]){
  const count=f=>a.filter(f).length;
  const diff=r=>(Math.sign(r[k]-r.target)-Math.sign(r.before-r.target))/2;
  const net=a.reduce((s,r)=>s+diff(r),0);
  const variance=Object.values(Object.groupBy(a,r=>r.id)).reduce((s,g)=>s+g.reduce((v,r)=>v+diff(r)-net/a.length,0)**2,0);
  console.log(k,count(r=>r[k]>r.target),count(r=>r[k]===r.target),count(r=>r[k]<.75*r.target),net,1.96*Math.sqrt(variance));
 }
}
