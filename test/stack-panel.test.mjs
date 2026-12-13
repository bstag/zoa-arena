import test from "node:test";
import assert from "node:assert/strict";
import {profiles,panelForecast,agreement,panelChoices,panelModes} from "../analysis/stack-panel.mjs";
import {dealerPick} from "../variants/integer-dealer.mjs";

test("five forecasts can be one distinct stack estimate",()=>{
 const p=profiles([],Date.now(),"fixture");
 const g={history:[],round:1,deckLeft:19,players:[{tokens:100},{},{},{}],dealerSeat:0,you:0};
 const forecast=panelForecast(p);
 const estimates=forecast(g);
 assert.deepEqual(agreement(100,estimates),{votes:5,unique:1});
 assert.deepEqual(agreement(225,estimates),{votes:0,unique:0});
 assert.equal(forecast(g),estimates);
 const pick=dealerPick(g);
 const results=panelChoices(g,pick,estimates,p);
 for(const mode of panelModes)assert.equal(results[mode],pick);
});
test("discard inactive forecasts and count only distinct deficit estimates",()=>{
 const estimates=[120,120,130,100,150].map(stack=>({stack,pick:{zone:"x:blue:lion",amount:5}}));
 assert.deepEqual(agreement(100,estimates),{votes:4,unique:3});
 delete estimates[4].pick;
 assert.deepEqual(agreement(100,estimates),{votes:3,unique:2});
});
