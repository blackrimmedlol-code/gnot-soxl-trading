import test from 'node:test';
import assert from 'node:assert/strict';
import {describe,stage,frames,session,ceiling,snapshot} from '../dist/structure.js';
import {assess,auditFill} from '../dist/assets.js';
import {replay,trigger} from '../dist/duo.js';
import {marketClock,marketDay} from '../dist/market.js';
const period='4小时',last='2026-12-24',f={high:49.79,low:28.28,close:38.77,previous:40};
const settings={price:38.77,atr:2,source:{[period]:f},period,resistance:45.68,cash:9000,equity:25000,last};
test('四小时分区、边界和范围外位置',()=>{
 const v=describe(f,38.77);
 assert.deepEqual(v.lines.map(x=>x.toFixed(3)),['28.280','32.388','36.497','39.035','41.573','45.682','49.790']);
 assert.equal(v.zone,'趋势修复');
 assert.equal(describe(f,v.lines[3]).zone,'强势确认');
 assert.equal(describe(f,f.high).zone,'高位');
 assert.equal(describe(f,50).zone,'突破区间上沿');
 assert.equal(describe(f,25).zone,'跌破区间下沿');
 assert.equal(describe({low:30,high:30},30),null);
 assert.equal(describe(f,NaN),null);
});
test('上限向下取分，ATR 距离向上取分，缺值不输出假价格',()=>{
 assert.deepEqual(snapshot(settings).caps,[38.18,35.68]);
 assert.equal(ceiling(45.68,5.01,1.5),38.16);
 assert.equal(ceiling(7,5,1.5),null);
 assert.equal(ceiling(12.5,5,1.5),null);
 assert.equal(snapshot({...settings,atr:2.001}).gap,5.01);
 assert.deepEqual(snapshot({...settings,atr:NaN}).caps,[null,null]);
 const s=snapshot({...settings,price:NaN});
 assert.equal(s.reference,'日内参考');assert.equal(s.qty,128);
 assert.equal(s.stop,33.77);
});
test('阶段只用已收盘报价，手填高低点不产生阶段',()=>{
 const change=(previous,close)=>stage({low:1,high:101,previous,close});
 for(const [p,c,label] of [[12,10,'弱势'],[38,41,'修复'],[50,53,'收复中轴'],[60,66,'突破'],[79,88,'高位'],[85,50,'减弱']])assert.ok(change(p,c).includes(label));
 assert.equal(describe(f,49).stage,describe(f,32).stage);
 assert.equal(stage({low:1,high:10}),'等待收盘数据');
});
const bars=n=>Array.from({length:n},(_,i)=>[i,36,42,34,37+i/10]);
test('半日市、常规收盘短线、缺口和重复索引',()=>{
 assert.equal(session(last,bars(7),8).length,1);
 assert.equal(session(last,bars(7),2).length,4);
 assert.equal(session('2026-12-23',bars(13),8)[1].close,38.2);
 assert.equal(session('2026-12-23',bars(12),8).length,0);
 const a=bars(7);a[3]=a[4];assert.deepEqual(session(last,a,2),[]);
});
test('连续 60 根，忽略未来数据，隔日缺失降级，前高须左右确认',()=>{
 const raw={},daily=[];
 for(let t=Date.parse('2026-09-01');t<=Date.parse(last);t+=86400000){
   const day=new Date(t).toISOString().slice(0,10);
   if(!marketDay(day))continue;
   raw[day]=bars(marketClock(day+'T16:00Z').half?7:13);
   daily.push({...f,day});
 }
 raw['2026-12-23'][1][2]=46;
 raw['2026-12-28']=bars(13);raw['2026-12-28'][2][2]=90;
 const series=frames(daily,raw,last);
 assert.equal(Object.keys(series).length,4);assert.equal(series[period].pivot,46);
 assert.equal(series[period].high,46);assert.equal(series[period].close,37.6);
 delete raw['2026-12-23'];assert.deepEqual(Object.keys(frames(daily,raw,last)),['日线']);
 assert.deepEqual(frames([],{},last),{});
});
test('冻结结构随原成交保存，切换周期不改审核，持仓保留原始距离',()=>{
 const at=Date.parse('2026-12-28T14:30:02Z');
 const input={price:38.77,atr:2,cash:9000,equity:25000,resistance:49.79,shape:{day:last,low:35,prior:36,close:37,ema:34},quote:true,funding:'cash',setup:'trend',events:true,accept:true,pending:[],held:0,soldToday:false};
 const plan={input,at,...assess(input,at),structure:snapshot({...settings,...input})};
 assert.equal(plan.state,'PASS');
 const e={book:3,side:'buy',at:new Date(at+200).toISOString(),price:38.77,fee:0,atr:2,qty:plan.qty,note:'',audit:{version:7,issues:[],plan}};
 assert.deepEqual(auditFill(plan,e),[]);
 const {rows,positions}=replay(JSON.parse(JSON.stringify({schema:'duo-4',events:[e]})),at+1000);
 const position=positions[3];position.floor=36;
 const live=snapshot({...settings,period:'日线',atr:5,position});
 assert.equal(live.gap,5);assert.equal(live.stop,trigger(position));assert.equal(live.qty,null);
 assert.deepEqual(rows[0].audit.plan.structure,plan.structure);
 assert.equal(assess({...input,resistance:45.68},at).state,'REVIEW');
});

test('半日市排除 13:00 及之后行情，盘后记录不能填补缺失的常规 K 线',()=>{
 for(const day of ['2026-11-27','2026-12-24']){
  const incoming=bars(8);
  incoming[7]=[7,38,98,1,40];
  for(const width of [1,2,8])assert.deepEqual(session(day,incoming,width),session(day,bars(7),width));
  incoming.splice(2,1);
  assert.deepEqual(session(day,incoming,8),[]);
 }
});

test('同一日线收盘价比较所有周期，阶段仍看自身收盘，核价优先',()=>{
 const input={...settings,price:NaN,dailyClose:38.77,source:{[period]:{...f,close:39.095},'日线':f}};
 const s=snapshot(input);
 assert.equal(s.price,38.77);assert.equal(s.reference,'日线收盘');
 assert.equal(s.views[period].fraction,s.views['日线'].fraction);
 assert.equal(s.views[period].close,39.095);
 assert.equal(snapshot({...input,price:39.2}).price,39.2);
});
