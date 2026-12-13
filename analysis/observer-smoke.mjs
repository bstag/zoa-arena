// Run from a checkout with the optional observer integrated.
// Uses a temporary local mock. No real arena request or login is used.
import {mkdtempSync,cpSync,readFileSync,writeFileSync,mkdirSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import assert from "node:assert/strict";
const dir=mkdtempSync(join(tmpdir(),"zoa-observe-"));
try {
 for(const name of ["agent","variants","sim","analysis"]){
  cpSync(new URL("../"+name,import.meta.url),join(dir,name),{recursive:true,filter:p=>!p.endsWith(".env")});
 }
 const stub=join(dir,"node_modules","socket.io-client");
 mkdirSync(stub,{recursive:true});
 writeFileSync(join(stub,"package.json"),JSON.stringify({main:"./socket.mjs"}));
 const arena=readFileSync(new URL("../test-support/mock-arena.mjs",import.meta.url),"utf8")
  .replace("const responses = {",'const responses = { "ladder/matches/42/accept": {},')
  .replace("toPlay: [42]", "incoming: [{id:42,opponent:{userId:7}}], toPlay: [42]");
 writeFileSync(join(stub,"socket.mjs"),arena);
 let runId=0;
 function play(table,enabled){
  const r=spawnSync(process.execPath,["agent/agent.mjs","ladder"],{
   cwd:dir,encoding:"utf8",timeout:6000,
   env:{...process.env,ZOA_TEST_SCENARIO:JSON.stringify({table,decisions:true}),IN2IT_API_KEY:"fixture",
    ZOA_URL:"https://fixture"+(++runId)+".invalid",ZOA_OPENING_SHADOW:enabled?"1":"0",ZOA_STRATEGY:""}});
  assert.equal(r.status,0,r.stderr);
  const line=r.stdout.split("\n").find(s=>s.startsWith("RESULT "));
  return {out:r.stdout,result:JSON.parse(line.slice(7))};
 }
 const off=play("ladder",false);
 assert.equal(off.result.dealer.length,1);
 assert.doesNotMatch(off.out,/Opening shadow/);
 const missing=play("ladder",true);
 assert.match(missing.out,/observer unavailable/);
 assert.deepEqual(missing.result,off.result);
 writeFileSync(join(dir,"opening-history.json"),JSON.stringify([1,2,3].map(id=>({id,rival:7,at:id,zone:"x:red:ox"}))));
 const on=play("ladder",true);
 assert.match(on.out,/Opening shadow .*"zone":"x:red:ox"/);
 assert.deepEqual(on.result,off.result);
 assert.doesNotMatch(play("cup",true).out,/Opening shadow/);
 console.log("Observer recommended Red Ox without changing requests, joins, or wagers. Missing history and Cup checks passed.");
}finally{rmSync(dir,{recursive:true,force:true});}

