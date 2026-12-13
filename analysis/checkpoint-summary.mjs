import {readFileSync} from "node:fs";
import {modes} from "./dealer-checkpoint.mjs";
const rows=JSON.parse(readFileSync(process.argv[2],"utf8"));
function metrics(sub,k) {
 const a=sub.filter(r=>r.scores[k]);
 const wins=r=>r.scores[k].chips>r.target;
 const before=r=>r.scores.base.chips>r.target;
 const blowout=r=>r.scores[k].chips<r.target*.75;
 const count=f=>a.filter(f).length;
 const gained=count(r=>wins(r)&&!before(r)),lost=count(r=>!wins(r)&&before(r));
 const points=gained-lost+.5*(count(r=>r.scores[k].chips===r.target)-count(r=>r.scores.base.chips===r.target));
 const hits=[360,698,4520].map((v,i)=>count(r=>r.scores[k].checkpoints[i]>=v));
 return {n:a.length,wins:count(wins),ties:count(r=>r.scores[k].chips===r.target),blowouts:count(blowout),
 gained,lost,points,hits,changed:count(r=>r.scores[k].changes),rescues:count(r=>wins(r)&&r.scores.base.chips<.75*r.target)};
}
const own=rows.filter(r=>r.us),def=own.filter(r=>r.role==="defender");
const groups={own,def,older:own.filter(r=>r.id<=12084),later:own.filter(r=>r.id>12084),field:rows.filter(r=>!r.us)};
for(const [label,a] of Object.entries(groups)){
 console.log(label,a.length);
 for(const mode of ["base",...modes])console.log(mode,JSON.stringify(metrics(a,mode)));
}
const openers=Object.keys(rows[0].scores).filter(k=>k.startsWith("x:"));
for(const zone of openers)console.log(zone,...Object.values(groups).map(a=>{
 const m=metrics(a,zone);return [m.n,m.wins,m.points,m.rescues].join("/");
}));
