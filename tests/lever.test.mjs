import {leverSize,replay,trigger} from '../dist/duo.js';
import test from 'node:test';
import assert from 'node:assert/strict';
const buy={at:'2026-01-05T15:00:00Z',price:45,atr:3,fee:0,qty:40,side:'buy',note:'',book:3};
const read=(...events)=>replay({schema:'duo-4',events},Date.parse('2026-12-01'));
test('SOXL 2.5 ATR · 风险、现金、市值与美分取整',()=>{
 const o={equity:30000,cash:6000,price:45,atr:3};
 const z=leverSize(o);assert.equal(z.qty,80);assert.equal(z.risk,600);assert.equal(z.stop,37.5);
 assert.equal(leverSize({...o,atr:1.001}).gap,2.51);
 assert.equal(leverSize({...o,atr:1}).qty,133);assert.equal(leverSize({...o,cash:90}).qty,1);
 assert.throws(()=>leverSize({...o,atr:0}));
});
test('旧仓隔离',()=>{
 const old={...buy,book:0};assert.equal(read(old).positions[0].gap,9);
 assert.throws(()=>read(old,buy));assert.throws(()=>read(buy,{...old,side:'sell'}));
 assert.equal(read({...buy,book:1},buy).positions[3].risk,300);
});
test('止盈减仓保留初始 R，保护只升不降',()=>{
 const list=[buy,{...buy,side:'peak',price:60},{...buy,side:'raise',price:56},{...buy,side:'sell',price:58,qty:20,reason:'自主止盈'}];
 const p=read(...list).positions[3];
 assert.equal(trigger(p),56);assert.equal(p.qty,20);assert.equal(p.risk,300);
 assert.throws(()=>read(...list,{...buy,side:'raise',price:55}));
 assert.equal(trigger(read(...list,{...buy,side:'peak',price:70}).positions[3]),62.5);
 assert.equal(read(...list,{...buy,side:'sell',price:56,qty:20}).positions[3].results[0].r,1.6);
});
test('预算按净值计算，现金只限制支付能力',()=>{
 const o={equity:30000,cash:30000,price:45,atr:3};
 assert.deepEqual(leverSize(o).caps,[133,80,666]);
 assert.equal(leverSize({...o,cash:3000}).qty,66);
 assert.equal(leverSize({...o,cash:0}).qty,0);
 assert.equal(leverSize({...o,equity:15000,cash:8000}).qty,40);
});
