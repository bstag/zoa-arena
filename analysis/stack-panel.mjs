import {buildProfile} from "./opponent-model.mjs";
import {estimator,tiedCalls} from "./dealer-forecast.mjs";

export const panelModes=["base","behind","four","allFive","sameCall","distinct"];
export function profiles(history,start,seed){
 const primary=buildProfile(history,start,seed);
 const fixed=buildProfile(history,start,seed,"static");
 const recent=buildProfile(history.slice(-5),start,seed);
 const integer=buildProfile(history,start,seed,"baseline");
 const joint={...primary,parts:{...primary.parts}};
 for(const k of ["early","middle","finish"])joint.parts[k]={name:"joint"};
 return [primary,fixed,recent,integer,joint];
}

export function panelForecast(models){
 const unique=new Map();
 const observers=models.map(profile=>{
  const signature=JSON.stringify([profile.opening?.zone,profile.opening?.amount,...Object.values(profile.parts).map(v=>v.name)]);
  if(!unique.has(signature))unique.set(signature,estimator(profile));
  return unique.get(signature);
 });
 const rounds=new Map();
 return g=>{
  if(!rounds.has(g.round))rounds.set(g.round,observers.map(f=>f(g)));
  return rounds.get(g.round);
 };
}

export function agreement(stack,predictions){
 const deficits=predictions.filter(p=>p.pick&&stack<.9*p.stack);
 return {votes:deficits.length,unique:new Set(deficits.map(p=>p.stack)).size};
}

export function panelChoices(g,pick,predictions,models){
 const out=Object.fromEntries(panelModes.map(mode=>[mode,pick]));
 const stack=g.players[g.you].tokens;
 const main=tiedCalls(g,pick,predictions[0],models[0]).behind;
 out.behind=main;
 if(main.zone===pick.zone||predictions.length!==5)return out;
 const {votes,unique}=agreement(stack,predictions);
 if(votes<4)return out;
 out.four=main;
 if(votes===5)out.allFive=main;
 if(unique>=3)out.distinct=main;
 const support=predictions.filter((p,i)=>tiedCalls(g,pick,p,models[i]).behind.zone===main.zone);
 if(support.length>=4)out.sameCall=main;
 return out;
}
