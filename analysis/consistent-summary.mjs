import {readFileSync} from "node:fs";
import {modes} from "./consistent-play.mjs";
const read=p=>JSON.parse(readFileSync(p,"utf8"));
const rows=process.argv.slice(2).flatMap(file=>{
 const {rows,excluded}=read(file);
 console.log(file,rows.length,"excluded",excluded);
 return rows;
});
const own=rows.filter(r=>r.us&&r.period!=="Agent Season 0");
for(const [label,group] of Object.entries({all:rows,...Object.groupBy(rows,r=>r.period),own,defense:own.filter(r=>r.role==="defender")})){
 if(!group.length)continue;
 console.log(label,group.length,"rivals",new Set(group.map(r=>r.rival)).size);
 for(const k of modes){
  const count=f=>group.filter(f).length;
  const win=(r,m)=>r.scores[m].chips>r.target;
  const gained=count(r=>win(r,k)&&!win(r,"base")),lost=count(r=>!win(r,k)&&win(r,"base"));
  const delta=r=>(Math.sign(r.scores[k].chips-r.target)-Math.sign(r.scores.base.chips-r.target))/2;
  const net=group.reduce((s,r)=>s+delta(r),0);
  const variance=Object.values(Object.groupBy(group,r=>r.id)).reduce((s,g)=>s+g.reduce((v,r)=>v+delta(r)-net/group.length,0)**2,0);
  console.log(k,count(r=>win(r,k)),count(r=>r.scores[k].chips===r.target),count(r=>r.scores[k].chips<.75*r.target),count(r=>r.scores[k].changes),gained,lost,net,(1.96*Math.sqrt(variance)).toFixed(1));
 }
}
