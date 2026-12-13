import {test} from "node:test";
import assert from "node:assert/strict";
import {createObserver} from "../analysis/opening-observer.mjs";
const calls=[1,2,3,4,5].map(id=>({id,at:id*10,rival:7,zone:id<=3?"x:red:ox":"x:blue:lion"}));
test("only explicit identities count, and conflicts fall back to the default",()=>{
 const o=createObserver(calls,()=>40);
 o.accepted({id:10,opponent:{name:"somebody",id:7}});
 assert.equal(o.preview(10).reason,"unknown");
 o.accepted({id:10,opponent:{userId:7}});
 assert.equal(o.preview(10).zone,"x:red:ox");
 o.challenged(10,{userId:8});
 assert.equal(o.preview(10).role,"conflict");
 assert.equal(o.preview(10).zone,"x:blue:lion");
 o.challenged(10,{userId:7});
 assert.equal(o.preview(10).role,"conflict");
});
test("observations exclude future calls and same-match outcomes",()=>{
 const o=createObserver(calls,()=>40);
 o.challenged(3,{userId:7});
 assert.equal(o.preview(3).prior,2);
 o.challenged(20,{userId:7});
 assert.equal(o.preview(20).zone,"x:red:ox");
 assert.equal(o.preview(20).role,"challenger");
 assert.equal(o.preview(21).reason,"unknown");
});
