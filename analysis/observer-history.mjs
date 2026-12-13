// node analysis/observer-history.mjs data/field > opening-history.json
import {readFileSync,readdirSync} from "node:fs";
import {join} from "node:path";
const dir=process.argv[2]??"data/field";
const seen=new Set(),history=[];
for(const file of readdirSync(dir).filter(f=>/^\d+\.json$/.test(f))){
 const g=JSON.parse(readFileSync(join(dir,file),"utf8"));
 const {id,resolvedAt,status,resolution}=g.match;
 const at=Date.parse(resolvedAt);
 if(status!=="resolved"||resolution!=="score"||!Number.isFinite(at)||id!==Number.parseInt(file,10)||seen.has(id))continue;
 seen.add(id);
 for(const side of [g.challenger,g.defender]){
  const first=side?.rounds?.[0];
  if(side?.table?.length!==4||side.rounds?.length!==19||first.round!==1||
     first.dealerSeat!==Number(side.humanSeat)||!first.dealerBet?.zone)continue;
  history.push({id,rival:side.userId,at,zone:first.dealerBet.zone});
 }
}
console.log(JSON.stringify(history));
