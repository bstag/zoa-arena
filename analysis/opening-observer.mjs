// Passive diagnostics only. No socket, wager, opponent name or target score.
import {opening} from "./adaptive-recovery.mjs";

const valid=id=>Number.isSafeInteger(id)&&id>0;
export function createObserver(history,now=Date.now){
 const index=new Map(), matches=new Map();
 for(const h of history){
  if(!valid(h?.rival)||!valid(h.id)||!Number.isFinite(h.at))continue;
  const a=index.get(h.rival)??[];
  a.push(h);index.set(h.rival,a);
 }
 function remember(id,rival,role){
  if(!valid(id)||!valid(rival))return;
  const prev=matches.get(id);
  if(prev&&(prev.rival!==rival||prev.role!==role))matches.set(id,{role:"conflict"});
  else matches.set(id,{role,rival});
  if(matches.size>512)matches.delete(matches.keys().next().value);
 }
 return {
  accepted(inc){remember(inc.id,inc.opponent?.userId,"defender");},
  challenged(id,target){remember(id,target.userId,"challenger");},
  preview(id){
   const {role="unknown",rival}=matches.get(id)??{};
   const cutoff=now();
   const eligible=(index.get(rival)??[]).filter(h=>h.id<id);
   const profile=opening(rival,eligible,cutoff);
   return {id,role,rival:rival??null,at:cutoff,prior:profile.count,reason:profile.reason,zone:profile.zone??"x:blue:lion"};
  }
 };
}
