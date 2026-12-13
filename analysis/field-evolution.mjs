import { readFileSync, writeFileSync } from "node:fs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { replayStrategy, RotationMismatch } from "./replay-round.mjs";
import { recovery } from "./recovery-policies.mjs";
import { remaining } from "../agent/strategy.mjs";
import { settleDealer, playerWinners } from "../sim/engine.mjs";

const base = recovery["chaos-phoenix"];
const read = file => JSON.parse(readFileSync(file,"utf8"));
const game = id => read("data/field/" + id + ".json");
const genes = {
  five: [-.1,-.04,0,.02,.06,.12], nine: [-.1,-.04,0,.02,.06,.12],
  thirteen: [-.06,-.02,0,.01,.04,.08], short: [0,150,200,250,300],
  recovery: [.4,.55,.65,.75,.85], switchRound: [0,5,9,13],
  press: [0,.01,.025,.05,.1], edge: [.5,.55,.6,.65], until: [8,12,16]
};
function market(g, pick) {
  const cards = Object.entries(remaining(g.history)).flatMap(([z,n]) => {
    const [,color,shape] = z.split(":");
    return Array(n).fill(z==="wild" ? {wild:true} : {color,shape});
  });
  if (!pick) {
    const hits = zone => cards.filter(c => playerWinners(c,g.dealerBet).includes(zone)).length;
    const wd = hits("wd"), ad = hits("ad");
    return {zone: wd>ad?"wd":"ad", rate:Math.max(wd,ad)/cards.length};
  }
  const pay = zone => cards.map(c=>settleDealer({zone,amount:1},c));
  const signature = a=>a.slice().sort().join(",");
  const initial = pay(pick.zone);
  let zone = pick.zone, distance = 0;
  for (const z of Object.keys(remaining([]))) {
    const payouts = pay(z);
    if (signature(initial)!==signature(payouts)) continue;
    const d = payouts.filter((v,i)=>v!==initial[i]).length;
    if (d>distance) { zone=z; distance=d; }
  }
  return {zone, safe:initial.every(v=>v>0)};
}

function policy(d, cache) {
  function get(g, dealer) {
    const key = g.round + "/" + g.players[g.you].tokens;
    if (!cache.has(key)) cache.set(key,{action:dealer?base.dealerPick(g):base.bets(g)});
    return cache.get(key);
  }
  return {
    dealerPick(g) {
      const entry = get(g,true), p = entry.action;
      if (!d || ![5,9,13].includes(g.round)) return p;
      const stack = g.players[g.you].tokens;
      const m = entry.market ??= market(g,p);
      const zone = d.switchRound===g.round ? m.zone : p.zone;
      if (m.safe || stack<15) return {...p,zone};
      const adjustment = g.round===5?d.five:g.round===9?d.nine:d.thirteen;
      const amount = g.round===9 && stack<=d.short ? Math.floor(stack*d.recovery) :
        p.amount + Math.round(stack*adjustment);
      return {zone, amount:Math.min(stack-5,Math.max(5,amount))};
    },
    bets(g) {
      const entry = get(g,false), lines = entry.action;
      if (!d?.press || g.round>d.until) return lines;
      const m = entry.market ??= market(g,null);
      if (m.rate<=d.edge) return lines;
      const stack = g.players[g.you].tokens;
      const cash = stack - lines.reduce((s,b)=>s+b.amount,0);
      const amount = Math.min(cash-5,Math.max(5,Math.floor(stack*d.press)));
      if (amount<5) return lines;
      return lines.some(b=>b.zone===m.zone) ?
        lines.map(b=>b.zone===m.zone?{...b,amount:b.amount+amount}:b) :
        [...lines,{zone:m.zone,amount}];
    }
  };
}

function score({groups, population}) {
  const results = [];
  for (const group of groups) {
    const replay = game(group[0].id), schedules = new Map();
    for (const row of group) {
      const side = replay[row.role];
      const key = JSON.stringify(side.rounds.map(r=>[r.dealerSeat,r.dealerSeat?r.dealerBet.zone:null]));
      if (!schedules.has(key)) {
        const cache = new Map();
        schedules.set(key,[null,...population].map(d=>{
          try { return replayStrategy(side,policy(d,cache),row.id).tokens; }
          catch(e) { if (e instanceof RotationMismatch) return null; throw e; }
        }));
      }
      const chips = schedules.get(key);
      if (chips[0]!==row.control) throw Error("Baseline mismatch "+row.id);
      results.push({...row,chips});
    }
  }
  return results;
}

function summarize(rows, index) {
  let wins=0,ties=0,defense=0,defWins=0,blowouts=0,broken=0,points=0,defDelta=0,blowDelta=0;
  const clusters=new Map();
  for (const r of rows) {
    const v=r.chips[index];
    if (v===null) broken++;
    const value=v??0;
    const outcome=v===null?-1:Math.sign(value-r.target);
    const delta=(outcome-Math.sign(r.control-r.target))/2;
    wins+=Number(outcome>0); ties+=Number(outcome===0); points+=delta;
    if (r.role==="defender") {
      defense++; defWins+=Number(outcome>0); defDelta+=delta;
      blowouts+=Number(value<.75*r.target);
      blowDelta+=Number(value<.75*r.target)-Number(r.control<.75*r.target);
    }
    const c=clusters.get(r.id)??{n:0,s:0};
    c.n++; c.s+=delta; clusters.set(r.id,c);
  }
  const n=rows.length;
  const margin=1.96*Math.sqrt([...clusters.values()].reduce((s,c)=>s+(c.s-c.n*points/n)**2,0));
  return {n,wins,ties,losses:n-wins-ties,defense,defWins,blowouts,broken,points,defDelta,blowDelta,margin,
    fitness:points+.5*defDelta-.25*blowDelta-2*broken};
}

if (!isMainThread) parentPort.postMessage(score(workerData));
else {
  const rows=read(process.argv[2]??"profit-final.json").rows.map(({id,role,target,us,scores})=>
    ({id,role,target,us,control:scores.base.chips}));
  const groups=Object.values(Object.groupBy(rows,r=>r.id)).map(group=>{
    const replay=game(group[0].id);
    const time=Date.parse(replay.match.resolvedAt);
    if (!Number.isFinite(time)) throw Error("Missing date");
    const deck=replay.challenger.rounds.map(r=>r.card.wild?"*":r.card.color+r.card.shape).join("/");
    return {time,group,deck};
  }).sort((a,b)=>a.time-b.time);
  const cut = p=>groups[Math.floor(groups.length*p)].time;
  const a=cut(.6),b=cut(.8);
  const split=[[],[],[]], seen=new Set();
  for (const {time,group,deck} of groups) {
    if (seen.has(deck)) continue;
    seen.add(deck);
    split[time<a?0:time<b?1:2].push(group);
  }
  const [train,validation,test]=split;
  const dates=[groups[0].time,a,b,groups.at(-1).time].map(t=>new Date(t).toISOString());
  console.error(dates,split.map(s=>s.length));
  let seed=481516;
  const random=()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const pick=xs=>xs[Math.floor(random()*xs.length)];
  for(let i=train.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1)); [train[i],train[j]]=[train[j],train[i]];
  }
  async function run(groups,population) {
    const batches=await Promise.all(Array.from({length:6},(_,i)=>new Promise((resolve,reject)=>{
      const worker=new Worker(new URL(import.meta.url),{workerData:{groups:groups.filter((_,j)=>j%6===i),population}});
      worker.once("message",resolve);worker.once("error",reject);
      worker.once("exit",code=>{if(code)reject(Error("worker "+code))});
    })));
    const rows=batches.flat();
    const ranking=population.map((d,i)=>({d,...summarize(rows,i+1)})).sort((a,b)=>b.fitness-a.fitness);
    return {ranking,rows};
  }
  let elite=[];
  const history=[];
  for(let gen=0;gen<5;gen++){
    const population=elite.slice();
    while(population.length<24) {
      const parents=elite.length?[pick(elite),pick(elite)]:[];
      const d=Object.fromEntries(Object.entries(genes).map(([k,vs])=>[k,
        !parents.length||random()<.25?pick(vs):pick(parents)[k]]));
      if(!population.some(p=>JSON.stringify(p)===JSON.stringify(d))) population.push(d);
    }
    const {ranking}=await run(train.slice(gen*320,(gen+1)*320),population);
    history.push(ranking); elite=ranking.slice(0,6).map(r=>r.d);
    console.error("Generation",gen+1,ranking[0].fitness);
  }
  const finalists=[...new Map(history.flatMap(h=>h.slice(0,2)).map(r=>[JSON.stringify(r.d),r.d])).values()];
  const selection=await run(validation,finalists);
  const winner=selection.ranking[0].d;
  const frozen={dates,counts:split.map(s=>s.length),history,validation:selection.ranking,winner};
  writeFileSync("field-frozen.json",JSON.stringify(frozen));
  console.error("Frozen",winner);
  const {rows:held}=await run(test,[winner]);
  const report=rs=>[summarize(rs,0),summarize(rs,1)];
  const mid=test[Math.floor(test.length/2)][0].id;
  const first=new Set(test.slice(0,test.findIndex(g=>g[0].id===mid)).map(g=>g[0].id));
  const results={all:report(held),first:report(held.filter(r=>first.has(r.id))),
    last:report(held.filter(r=>!first.has(r.id))),blackstag:report(held.filter(r=>r.us))};
  console.log(JSON.stringify({results,held}));
}
