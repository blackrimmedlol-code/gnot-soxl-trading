import {sim,stats,stress,guard} from '../dist/lab.js';
import assert from 'node:assert/strict';
import test from 'node:test';
const make=()=>Object.fromEntries(['SOXX','GLD','SOXL'].map(s=>[s,Array.from({length:430},(_,i)=>({day:new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10),close:100,op:100,high:101,low:99,ema:90,atr:4}))]));
test('cash-only control stays constant and date mismatch rejected',()=>{
 const d=make();assert.equal(sim(d,32,400,{active:false,weight:0,gold:0}).path.at(-1),30000);
 d.GLD[33].day='wrong';assert.throws(()=>sim(d,32,400));
});
test('overnight gap fills through stop, no same-day re-entry',()=>{
 const d=make();d.SOXL[33].op=70;
 const z=sim(d,32,33,{fee:0,weight:0,gold:0});assert.equal(z.trades.length,1);assert.equal(z.trades[0].pnl,-1800);
});
test('separate intraday trigger, rolling and experimental options',()=>{
 const d=make(),x=d.SOXX[32].day,bar=Array.from({length:13},()=>[100,101,99,100]);
 const z=sim(d,32,32,{bars:[{[x]:bar},{[x]:bar}],step:2,weight:0,gold:0});
 assert.ok(z.path.at(-1)<30000);
 for(const freq of ['week','day','month'])assert.ok(Number.isFinite(sim(d,32,429,{freq,scale:true,dynamic:true,add:true,mode:'both'}).dd));
});
test('drawdown bootstrap and guard',()=>{
 assert.equal(stats([100,80,110]).dd,-.19999999999999996);assert.equal(stress(Array(100).fill(0)),0);
 assert.equal(guard([{net:-1},{net:0},{net:-2}],0).level,'暂停复核');assert.equal(guard([],-.07).level,'建议半档');
});
