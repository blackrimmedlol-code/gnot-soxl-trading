import test from 'node:test';
import assert from 'node:assert/strict';
import {replay,exposure,validBalance,fundView} from '../dist/duo.js';
import {rounds} from '../dist/assets.js';
const now=Date.parse('2026-12-28T15:01:00Z');
const opening={book:1,side:'opening',at:'2026-12-28T15:00:00Z',qty:10,price:100,fee:0,note:'期初持仓'};
const g={...opening,book:2,price:50};
const log=(...events)=>replay(JSON.parse(JSON.stringify({schema:'duo-4',events})),now);
test('期初分账，不构成主动交易，不生成已实现收益，备份可往返',()=>{
 const {positions:p,rows}=log(opening,g);
 assert.deepEqual(p.map(x=>x.qty),[0,10,10,0]);
 assert.deepEqual(p.map(x=>x.basis),[0,1000,500,0]);
 assert.deepEqual(rounds(rows),[]);
 assert.equal(p[1].net,0);
});
test('禁止重复期初、补录到主动仓、非整股、重复收费、未来时间',()=>{
 for(const change of [{book:3},{book:0},{qty:0},{qty:.5},{qty:-3},{price:0},{fee:1},{at:'2027-01-01T12:00:00Z'}])
  assert.throws(()=>log({...opening,...change}));
 assert.throws(()=>log(opening,opening));
 assert.throws(()=>log({...opening,side:'buy'},{...opening,side:'sell'},opening));
});
test('期初后买卖按含费加权，余股成本与盈亏正确，禁止超卖',()=>{
 const {positions:p}=log(opening,{...opening,side:'buy',price:110,fee:2},{...opening,side:'sell',price:120,qty:5,fee:1});
 assert.equal(p[1].qty,15);assert.equal(p[1].basis,1576.5);
 assert.equal(p[1].net,73.5);
 assert.throws(()=>log(g,{...g,side:'sell',qty:11}));
});
test('既有底仓与旧 SOXX 主动分开，SOXL 只在等效敞口折算一次',()=>{
 const {positions:p}=log(opening,g,{...opening,book:3,side:'buy',qty:5,price:20,atr:2});
 const d={SOXX:[{close:110}],GLD:[{close:45}],SOXL:[{close:25}]};
 const r=exposure(p,d,2500);
 assert.equal(r.market,1675);assert.equal(r.chip,1475);assert.equal(r.gross,1925);assert.equal(r.ratio,.77);
 const old=log({...opening,book:0,side:'buy',atr:1},opening).positions;
 assert.equal(exposure(old,d,3000).gross,2200);
 assert.ok(Number.isNaN(exposure(p,null,2500).gross));
 assert.ok(Number.isNaN(exposure(p,d,0).ratio));
});
test('最新收盘估值与月末信号分开，月中不追补，过期无估值',()=>{
 const p=log(opening).positions[1];
 const last={day:'2026-11-30',close:101,ema:100};
 const recent={day:'2026-12-24',close:92,ema:95};
 const mid=fundView(p,[last,recent],.5,now);
 assert.equal(mid.target,.5);assert.ok(!mid.due);
 assert.equal(mid.value,920);assert.equal(mid.avg,100);assert.equal(mid.pnl,-80);assert.equal(mid.ret,-.08);
 const stale=fundView(p,[last],.5,now);
 assert.equal(stale.target,null);assert.ok(Number.isNaN(stale.pnl));
 const turn=fundView(p,[{...last,close:100}],.5,Date.parse('2026-11-30T21:02:00Z'));
 assert.equal(turn.target,0);assert.equal(turn.due,'2026-12-01');
});
test('缺失融资不能当零，现金上限和快照时间均需核对',()=>{
 const b={nav:5000,cash:2000,debt:0,time:now};
 assert.ok(validBalance(b,now));assert.ok(validBalance({...b,debt:100},now));
 for(const change of [{nav:0},{cash:-1},{cash:5001},{debt:null},{debt:-2},{time:now+1}])assert.ok(!validBalance({...b,...change},now));
});
