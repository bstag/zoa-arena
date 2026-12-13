import {readFileSync} from "node:fs";
const raw=JSON.parse(readFileSync(process.argv[2],"utf8"));
const names=Object.keys(raw[0].chips);
const rows=raw.filter(r=>names.every(k=>r.chips[k]!=null));
const own=rows.filter(r=>r.us&&r.period!=="Agent Season 0");
const base="x:blue:lion";
function summary(a,k){
 const score=(r,j)=>Math.sign(r.chips[j]-r.target);
 const count=f=>a.filter(f).length;
 const dif=r=>(score(r,k)-score(r,base))/2;
 const net=a.reduce((s,r)=>s+dif(r),0);
 const variance=Object.values(Object.groupBy(a,r=>r.id)).reduce((s,g)=>s+g.reduce((t,r)=>t+dif(r)-net/a.length,0)**2,0);
 return {wins:count(r=>score(r,k)>0),ties:count(r=>score(r,k)===0),blowouts:count(r=>r.chips[k]<.75*r.target),
  gain:count(r=>score(r,k)>0&&score(r,base)<=0),loss:count(r=>score(r,k)<=0&&score(r,base)>0),
  saved:count(r=>score(r,k)>0&&r.chips[base]<.75*r.target),net,margin:+(1.96*Math.sqrt(variance)).toFixed(1)};
}
console.log("Excluded",raw.length-rows.length);
for(const [name,a] of Object.entries({all:rows,season0:rows.filter(r=>r.period.endsWith("0")),
 older:rows.filter(r=>r.period.endsWith("1")),own,defense:own.filter(r=>r.role==="defender"),
 later:own.filter(r=>r.id>12084),field:rows.filter(r=>r.period==="field")})){
 console.log(name,a.length);
 const results=names.map(k=>[k,summary(a,k)]);
 for(const [k,v] of results)if([base,"x:red:ox","x:blue:ox","redMicro","blueOxMicro"].includes(k))console.log(k,...Object.values(v));
 console.log("Highest points",results.sort((a,b)=>b[1].net-a[1].net)[0]);
}
