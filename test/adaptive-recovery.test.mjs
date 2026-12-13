import {opening,openingPick,additions} from "../analysis/adaptive-recovery.mjs";
import {dealerPick,bets} from "../variants/integer-dealer.mjs";
import {checkBets} from "../agent/wagers.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const red="x:red:ox",blue="x:blue:lion",green="x:green:man";
const history=[red,red,green,green].map((zone,id)=>({id,zone,at:id+1,rival:12}));
test("unknown identities, duplicate games and two prior calls cannot change the opener",()=>{
 assert.equal(opening(undefined,history,5).reason,"unknown");
 assert.equal(opening(12,[...history,history[0]],3).reason,"new");
 assert.equal(opening(13,history,5).count,0);
 assert.equal(opening(12,history,3,true).zone,red);
 assert.equal(opening(12,history,4).zone,red);
 assert.equal(opening(12,history,5).zone,green);
 assert.equal(opening(12,[...history.slice(0,2),{...history[2],zone:blue},{...history[3],zone:"wild"}],5).reason,"mixed");
});
test("opening changes only the exact call on a four-seat table",()=>{
 const g={players:Array.from({length:4},()=>({tokens:250})),round:1,history:[],deckLeft:19,you:0,dealerSeat:0};
 assert.deepEqual(openingPick(g,{zone:red}),{...dealerPick(g),zone:red});
 for(const zone of [undefined,"wild","c:red"])assert.deepEqual(openingPick(g,{zone}),dealerPick(g));
 const cup={...g,players:[...g.players,...g.players.slice(0,2)]};
 assert.deepEqual(openingPick(cup,{zone:red}),dealerPick(cup));
});
test("player alternatives use affordable stakes and leave the original portfolio intact",()=>{
 const cards=["red:man","green:lion","yellow:eagle","wild","red:lion","yellow:lion","blue:eagle","wild","yellow:man"]
  .map(z=>z==="wild"?{wild:true}:{color:z.split(":")[0],shape:z.split(":")[1]});
 const g={history:cards,players:[{tokens:41},{},{},{}],round:10,deckLeft:10,you:0,dealerSeat:1,dealerBet:{zone:"x:blue:lion",amount:10}};
 const lines=bets(g),copy=structuredClone(lines);
 const options=additions(g,lines);
 assert.deepEqual(lines,copy);
 assert.ok(options.some(o=>o.zone==="s:ox"&&o.source==="cash"));
 for(const o of options){assert.ok(o.prob>1/3);checkBets(g,o.lines);}
 assert.deepEqual(additions({...g,round:8},lines),[]);
});
