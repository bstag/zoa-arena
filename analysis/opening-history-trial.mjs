// Retrospective opening split and a lagged proxy using rival IDs only.
// A two-hour lag is exploratory because exact decision timestamps are absent.
import {readFileSync} from "node:fs";
import {join} from "node:path";
const [file,dir,newDir=dir]=process.argv.slice(2);
import {remaining} from "../agent/strategy.mjs";
const allowed=new Set(Object.keys(remaining([])).filter(z=>z!=="wild"));
const read=f=>JSON.parse(readFileSync(f,"utf8"));
const rows=read(file),blue="x:blue:lion",red="x:red:ox";
const history=new Map();
const lagMs=Number(process.argv[5]??2)*3600000;
const direct=process.argv.includes("--direct");
for(const group of Object.values(Object.groupBy(rows,r=>r.id))){
 const id=group[0].id,g=read(join(id<=12084?dir:newDir,id+".json"));
 for(const r of group){
  r.open=g[r.role==="defender"?"challenger":"defender"].rounds[0].dealerBet.zone;
  r.time=Date.parse(g.match.resolvedAt);
  if(id<=12084&&(!direct||r.us)){
   const h=history.get(r.rival)??[];
   h.push(r);history.set(r.rival,h);
  }
 }
}
for(const h of history.values())h.sort((a,b)=>a.time-b.time);
for(const r of rows){
 const h=(history.get(r.rival)??[]).filter(p=>p.id<r.id&&(r.id>12084||p.time+lagMs<r.time)).slice(-3);
 r.mirror=h.length===3?h.map(p=>p.open).find(z=>z!==blue&&allowed.has(z)&&h.filter(p=>p.open===z).length>=2)??blue:blue;
 r.switch=h.length===3&&h.filter(p=>p.open!==blue).length>=2;
}
const own=rows.filter(r=>r.us&&r.period!=="Agent Season 0");
for(const [name,a] of Object.entries({all:rows,own,def:own.filter(r=>r.role==="defender"),old:own.filter(r=>r.id<=12084),newer:own.filter(r=>r.id>12084),field:rows.filter(r=>r.period==="field")})){
 console.log(name,a.length,"switches",a.filter(r=>r.switch).length,"correct",a.filter(r=>r.switch&&r.open!==blue).length);
 for(const k of [blue,red,"redMicro","mirror"]){
  const value=r=>r.chips[k==="mirror"?r.mirror:r.switch?k:blue];
  const count=f=>a.filter(f).length;
  console.log(k,count(r=>value(r)>r.target),count(r=>value(r)===r.target),count(r=>value(r)<r.target*.75),count(r=>value(r)>r.target&&r.chips[blue]<=r.target),count(r=>value(r)<=r.target&&r.chips[blue]>r.target));
 }
}

for(const k of ["red","mirror"]){
 for(const a of [rows,own]){
  const net=new Map();
  for(const r of a){
   const zone=k==="mirror"?r.mirror:r.switch?red:blue;
   const d=(Math.sign(r.chips[zone]-r.target)-Math.sign(r.chips[blue]-r.target))/2;
   net.set(r.rival,(net.get(r.rival)??0)+d);
  }
  const values=[...net.values()];
  console.log(k,a.length,"positive/negative",values.filter(x=>x>0).length,values.filter(x=>x<0).length,"largest", [...net].sort((a,b)=>b[1]-a[1]).slice(0,4));
 }
}


