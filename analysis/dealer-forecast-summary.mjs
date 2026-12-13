import {readFileSync} from "node:fs";
const raw=JSON.parse(readFileSync(process.argv[2],"utf8"));
const strategies=Object.keys(raw[0].scores);
const rows=raw.filter(r=>strategies.every(k=>r.scores[k]));
const own=rows.filter(r=>r.us&&!r.period.endsWith("0"));
console.log("excluded",raw.length-rows.length);
for(const [label,a] of Object.entries({all:rows,own,defense:own.filter(r=>r.role==="defender"),later:own.filter(r=>r.id>12084),other:rows.filter(r=>r.period==="field")})){
 console.log(label,a.length);
 for(const k of strategies){
  const win=(r,m)=>r.scores[m].chips>r.target;
  const count=f=>a.filter(f).length;
  const delta=r=>(Math.sign(r.scores[k].chips-r.target)-Math.sign(r.scores.base.chips-r.target))/2;
  const net=a.reduce((s,r)=>s+delta(r),0);
  const variance=Object.values(Object.groupBy(a,r=>r.id)).reduce((s,g)=>s+g.reduce((x,r)=>x+delta(r)-net/a.length,0)**2,0);
  console.log(k,count(r=>win(r,k)),count(r=>r.scores[k].chips===r.target),count(r=>r.scores[k].chips<.75*r.target),
    count(r=>r.scores[k].changes),count(r=>win(r,k)&&!win(r,"base")),count(r=>!win(r,k)&&win(r,"base")),net,(1.96*Math.sqrt(variance)).toFixed(1));
 }
 if(label==="own"||label==="all"){
  const events=a.flatMap(r=>r.audit);
  for(const group of [events,events.filter(e=>e.changed)])console.log("calls",group.length,"correct",group.filter(e=>e.hit).length,"stack",group.filter(e=>e.close).length);
 }
}
