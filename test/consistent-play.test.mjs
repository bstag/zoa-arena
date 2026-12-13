import assert from "node:assert/strict";
import test from "node:test";
import {choices} from "../analysis/consistent-play.mjs";
import {checkBets} from "../agent/wagers.mjs";
import {remaining} from "../agent/strategy.mjs";
import {playerWinners,settleWinningBet} from "../sim/engine.mjs";
import {bets} from "../variants/integer-dealer.mjs";

const cards = history => Object.entries(remaining(history)).flatMap(([key,n])=>{
  const [,color,shape]=key.split(":");
  return Array(n).fill(key==="wild"?{wild:true}:{color,shape});
});
function state(history,stack) {
  return {history,round:history.length+1,deckLeft:19-history.length,you:0,
    players:[{tokens:stack},{},{},{}],dealerSeat:history.length%4,dealerBet:{zone:"x:blue:lion",amount:10}};
}
test("A ten-card deck can support an additional Ox bet",()=>{
  const history=["red:man","green:lion","yellow:eagle","wild","red:lion","yellow:lion",
    "blue:eagle","wild","yellow:man"].map(z=>{
    const [color,shape]=z.split(":");
    return z==="wild"?{wild:true}:{color,shape};
  });
  const g=state(history,41), lines=bets(g);
  const order=(a,b)=>a.zone.localeCompare(b.zone);
  assert.deepEqual(choices(g,lines).cash.slice().sort(order),[...lines,{zone:"s:ox",amount:5}].sort(order));
});
test("one-chip adjustments improve a majority of draws within the growth budget",()=>{
  let changed=0;
  for(let seed=1;seed<=15;seed++){
    const history=[];
    for(let round=1;round<=19;round++){
      const left=cards(history);
      if(history.length%4!==0){
        const g=state(history,[13,41,100,250,1000][(seed+round)%5]);
        const stack=g.players[0].tokens;
        const lines=bets(g);
        const net=bs=>left.map(card=>{
          const winners=playerWinners(card,g.dealerBet);
          return bs.reduce((s,b)=>s+settleWinningBet(b,winners,g.dealerBet),stack);
        });
        const before=net(lines);
        for(const [mode,bs] of Object.entries(choices(g,lines))){
          checkBets(g,bs);
          if(bs===lines)continue;
          const after=net(bs);
          assert.ok(Math.min(...after)>=(g.dealerSeat===3&&g.deckLeft>3?10:5));
          const gain=after.reduce((s,x,i)=>s+Math.log(x/before[i]),0)/left.length;
          if(mode.toLowerCase().includes("micro")){
            changed++;
            assert.ok(after.filter((x,i)=>x>before[i]).length>left.length/2);
            assert.ok(gain>=-.0001000001);
            if(mode==="guardMicro")assert.ok(Math.min(...after)>=Math.min(...before));
          }
          if(mode==="growth"||mode==="earlyGrowth")assert.ok(gain>0);
        }
      }
      history.push(left[(seed*13+round*7)%left.length]);
    }
  }
  assert.ok(changed>0);
});
