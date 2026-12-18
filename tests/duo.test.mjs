import test from 'node:test';
import assert from 'node:assert/strict';
import {distance,sizing,monthly,signal,replay,KEY} from '../dist/duo.js';
const now='2026-12-18T14:00:00Z';
const data={equity:10000,cash:4000,price:100,atr:2};
test('跟踪金额向上取整至美分，阻止错误距离',()=>{
 assert.equal(distance(2.1),6.3);assert.equal(distance(2.111),6.34);
 for(const atr of [null,0,NaN,-1,Infinity])assert.throws(()=>distance(atr));
 assert.throws(()=>sizing({...data,atr:34}));
});
test('仓位上限、风险、现金分别约束，并预留费用',()=>{
 const x=sizing(data);assert.deepEqual(x.caps,[9,16,39]);assert.equal(x.qty,9);
 assert.equal(x.risk,54);assert.equal(x.stop,94);
 assert.equal(sizing({...data,atr:8}).qty,4);
 assert.equal(sizing({...data,cash:250}).qty,2);
 assert.equal(sizing({...data,cash:0}).qty,0);
 for(const cash of [-1,undefined,10001])assert.throws(()=>sizing({...data,cash}));
});
test('仅最近已完成交易日，触线允许相等，收盘条件必须严格站上',()=>{
 const q={day:'2026-12-17',prior:110,low:110,close:111,ema:100};
 assert.match(signal(q,now),/形态符合.*2026-12-18/);
 for(const v of [{day:'2026-12-18'},{day:'2026-12-16'},{close:110},{ema:111},{low:110.2},{prior:NaN}])assert.doesNotMatch(signal({...q,...v},now),/形态符合/);
 assert.doesNotMatch(signal(q,'2029-01-01T14:00:00Z'),/形态符合/);
});
test('月末独立判断，仅底仓股数；过期、未来与错误日期不出结果',()=>{
 const o={day:'2026-11-30',equity:10000,close:102,ema:100,price:200,held:4};
 assert.deepEqual(monthly(o,.5,now),{target:.5,qty:25,delta:21,day:'2026-12-01'});
 assert.equal(monthly({...o,close:100},.3,now).delta,-4);
 for(const day of ['2026-11-27','2026-10-30','2026-12-31','2026-11-31','','fake'])assert.throws(()=>monthly({...o,day},.5,now));
 assert.throws(()=>monthly(o,.5,'2026-12-31T22:00:00Z'));
});
const db=events=>({schema:'duo-4',events});
const b={book:0,side:'buy',price:100,qty:10,fee:1,at:'2026-11-30T15:00:00Z',atr:2,note:''};
const sell={...b,side:'sell',price:106,qty:5};
test('底仓与主动仓隔离，跟踪高点不能下移，部分卖出保留初始 R，费用计入损益',()=>{
 const events=[b,{...b,book:1},{...b,book:2},{...b,side:'peak',price:108},sell];
 const {positions:p}=replay(db(events),Date.parse(now));
 assert.deepEqual(p.map(z=>z.qty),[5,10,10,0]);assert.equal(p[0].high-p[0].gap,102);
 assert.equal(p[0].risk,60);assert.equal(p[0].results.length,0);
 assert.throws(()=>replay(db([...events,{...b,side:'peak',price:107}]),Date.parse(now)));
 const z=replay(db([...events,sell]),Date.parse(now)).positions[0];
 assert.equal(z.results[0].net,57);assert.equal(z.results[0].r,.95);
});
test('错误账本、重复开仓、超卖、负数、未来时间、逆序记录不得写入',()=>{
 assert.notEqual(KEY,'gnot-soxl-v1');assert.throws(()=>replay({schemaVersion:1}));
 for(const events of [[b,b],[sell],[b,{...sell,qty:11}],[{...b,fee:-1}],[{...b,qty:.5}],[{...b,at:'2099-01-01T00:00:00Z'}],[b,{...sell,at:'2026-11-29T15:00:00Z'}]])assert.throws(()=>replay(db(events),Date.parse(now)));
});
