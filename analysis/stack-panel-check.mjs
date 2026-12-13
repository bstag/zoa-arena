// node analysis/stack-panel-check.mjs panel-test.json dealer-full.json opening-recovery.json
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const key=r=>r.id+"/"+r.role;
const lookup=p=>new Map(read(p).map(r=>[key(r),r]));
const data=read(process.argv[2]),previous=lookup(process.argv[3]),integer=lookup(process.argv[4]);
assert.equal(previous.size,data.length);
for(const r of data){
 const prior=previous.get(key(r));
 assert.deepEqual(r.scores.base,prior.scores.base);
 assert.deepEqual(r.scores.behind,prior.scores.behind);
 r.scores.integer={chips:integer.get(key(r)).chips["x:blue:lion"]};
}
const rows=data.filter(r=>Object.values(r.scores).every(Boolean));
const own=rows.filter(r=>r.us&&!r.period.endsWith("0"));
for(const [name,a] of Object.entries({all:rows,own,def:own.filter(r=>r.role==="defender"),recent:own.filter(r=>r.id>12084),external:rows.filter(r=>r.period==="field")})){
 console.log(name,a.length);
 const events=a.flatMap(r=>r.audit);
 for(const [label,eligible] of Object.entries({single:e=>e.ours<.9*e.pred,four:e=>e.votes>=4&&e.ours<.9*e.pred,
 all:e=>e.votes===5,distinct:e=>e.votes>=4&&e.unique>=3&&e.ours<.9*e.pred})){
  const b=events.filter(eligible);
  console.log(label,b.length,b.filter(e=>e.ours<e.actual).length,b.filter(e=>e.ours<.9*e.actual).length,b.filter(e=>e.unique===1).length);
 }
 for(const k of Object.keys(a[0].scores)){
  const count=f=>a.filter(f).length;
  const diff=r=>(Math.sign(r.scores[k].chips-r.target)-Math.sign(r.scores.integer.chips-r.target))/2;
  const net=a.reduce((s,r)=>s+diff(r),0);
  const variance=Object.values(Object.groupBy(a,r=>r.id)).reduce((s,g)=>s+g.reduce((v,r)=>v+diff(r)-net/a.length,0)**2,0);
  console.log(k,count(r=>r.scores[k].chips>r.target),count(r=>r.scores[k].chips===r.target),count(r=>r.scores[k].chips<.75*r.target),net,(1.96*Math.sqrt(variance)).toFixed(1));
 }
}
