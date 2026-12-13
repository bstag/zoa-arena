import {readFileSync,writeFileSync} from "node:fs";
const a=JSON.parse(readFileSync(process.argv[2],"utf8")),own=a.filter(r=>r.us);
const loss=own.filter(r=>r.wins);
const won=(r,k)=>r.scores[k]>r.target;
for(const [label,rows] of Object.entries({own,defense:own.filter(r=>r.role==="defender"),recent:own.filter(r=>r.id>12084),field:a.filter(r=>!r.us)})){
 console.log(label,rows.length);
 for(const k of Object.keys(rows[0].scores)){
  const b=rows.filter(r=>r.scores[k]!=null),count=f=>b.filter(f).length;
  console.log(k,b.length,count(r=>won(r,k)),count(r=>r.scores[k]===r.target),count(r=>r.scores[k]<.75*r.target),count(r=>won(r,k)&&!won(r,"adaptive")),count(r=>!won(r,k)&&won(r,"adaptive")),count(r=>r.changes[k]));
 }
}
for(const [label,b] of Object.entries({all:loss,defense:loss.filter(r=>r.role==="defender"),blowouts:loss.filter(r=>r.scores.adaptive<.75*r.target)})){
 console.log(label,b.length);
 for(const ks of ["color","shape","color shape","call","equal","cut","raise","cut raise","call equal cut raise","color shape call equal cut raise"]){
  console.log(ks,b.filter(r=>ks.split(" ").some(k=>r.wins[k])).length);
 }
 console.log("gap",Object.fromEntries(Object.entries(Object.groupBy(b,r=>r.gap.round)).map(([k,v])=>[k,v.length])));
}
console.log("profiles",Object.fromEntries(Object.entries(Object.groupBy(own,r=>r.profile.reason+r.profile.count)).map(([k,v])=>[k,v.length])));
console.log("different after two",own.filter(r=>r.fast.zone&&r.fast.zone!=="x:blue:lion"&&r.profile.count===2).length);
console.log("recorded losses",own.filter(r=>r.actual<r.target).length,"now won",own.filter(r=>r.actual<r.target&&won(r,"adaptive")).length,"now lost",loss.filter(r=>r.actual>r.target).length);
const describe=v=>v?"R"+v.round+" "+v.before+" -> "+v.after.map(b=>b.zone+"x"+b.amount).join("+")+" | draw "+(v.card.wild?"wild":v.card.color+" "+v.card.shape)+" | final "+v.chips:"";
const kinds=["color","shape","equal","call","cut","raise"];
const details=process.argv[4]?new Map(JSON.parse(readFileSync(process.argv[4],"utf8")).filter(r=>r.us).map(r=>[r.id,r])):new Map();
const csv=[["Match","Role","Rival ID","Recorded chips","Target","Integer Dealer","Adaptive","Short stack chips","Short stack moves (round, stack, +5 to, funded by)","Prior observations","Opening","Last fell behind round","Action","Our chips then","Rival chips then","Winning alternatives (hindsight)",...kinds,"Winning systematic rules vs adaptive loss"],
 ...own.filter(r=>r.actual<r.target||r.wins||r.scores.short<r.target).sort((a,b)=>a.id-b.id).map(r=>[r.id,r.role,r.rival,r.actual,r.target,r.scores.base,r.scores.adaptive,r.scores.short,details.get(r.id)?.changes?.map(c=>[c.round,c.stack,c.zone,c.source].join(" ")).join(" | "),r.profile.count,r.profile.zone??"x:blue:lion",r.gap?.round,r.gap?.action,r.gap?.ours,r.gap?.theirs,r.wins?Object.keys(r.wins).join(" ")||"None found":"No adaptive loss",...kinds.map(k=>describe(r.wins?.[k])),r.wins?Object.keys(r.scores).filter(k=>k!=="base"&&won(r,k)).join(" "):""])];
if(process.argv[3])writeFileSync(process.argv[3],csv.map(row=>row.map(v=>'"'+String(v??"").replaceAll('"','""')+'"').join(",")).join("\n")+"\n");

