// Offline diagnostics only. Replay outcomes must never enter a live decision.
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import * as base from '../variants/integer-dealer.mjs';
import {remaining} from '../agent/strategy.mjs';
import {settleDealer} from '../sim/engine.mjs';
import {replayStrategy, RotationMismatch} from './replay-round.mjs';
const read=f=>JSON.parse(readFileSync(f,'utf8'));
const [past,forward,dir,newDir=dir]=process.argv.slice(2);
const rows=[...read(past).rows,...read(forward).rows].filter(r=>r.us&&r.role==='defender'&&r.period!=='Agent Season 0'&&r.scores.base.chips<.75*r.target);
const results=[];
for(const row of rows){
 const {id,target}=row;
 const {defender:s,challenger:rival}=read(join(id<=12084?dir:newDir,id+'.json'));
 const control=replayStrategy(s,base,id);
 assert.equal(control.tokens,row.scores.base.chips);
 assert.equal(+rival.score,target);
 const gap=control.trace.findLastIndex((t,i)=>t.tokens>=.75*rival.rounds[i].tokens[0])+2;
 const turns=[];
 for(const round of [1,5,9,13,17]){
  const i=round-1,rd=s.rounds[i];
  if(rd.dealerSeat!==0)continue;
  let pick;
  replayStrategy(s,{bets:base.bets,dealerPick(g){const p=base.dealerPick(g);if(g.round===round)pick=p;return p;}},id);
  const stack=i?control.trace[i-1].tokens:250;
  const stakes=new Set([pick.amount,5,Math.round(pick.amount*.5),Math.round(pick.amount*.75),
    Math.round(pick.amount*1.25),Math.round(.65*stack),stack-5]);
  const history=s.rounds.slice(0,i).map(r=>r.card),left=remaining(history);
  const payouts=p=>Object.entries(left).flatMap(([z,n])=>{
   const [,color,shape]=z.split(':');
   return Array(n).fill(settleDealer(p,z==='wild'?{wild:true}:{color,shape}));
  });
  const sig=p=>payouts(p).sort((a,b)=>a-b).join(',');
  const original=sig(pick);
  const memo=new Map([[control.trace[i].delta,control.tokens]]);
  const wins={};let skipped=0;
  for(const amount of stakes)for(const zone of Object.keys(left)){
   const p={zone,amount};
   if(amount<5||amount>stack||payouts(p).some(v=>stack+v<5))continue;
   const delta=settleDealer(p,rd.card);
   if(!memo.has(delta)){
    try{memo.set(delta,replayStrategy(s,{bets:base.bets,dealerPick:g=>g.round===round?p:base.dealerPick(g)},id).tokens);}
    catch(e){if(!(e instanceof RotationMismatch))throw e;skipped++;memo.set(delta,null);}
   }
   const chips=memo.get(delta);
   if(chips==null||chips<=target)continue;
   const kind=amount===pick.amount?(sig(p)===original?'equal':'zone'):zone===pick.zone?(amount>pick.amount?'raise':'cut'):'both';
   wins[kind]??={zone,amount,chips};
  }
  turns.push({round,pick,stack,card:rd.card,wins,skipped});
 }
 results.push({id,target,chips:control.tokens,gap,turns});
}
console.log(JSON.stringify(results));
