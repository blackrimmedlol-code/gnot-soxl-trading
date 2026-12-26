import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assess,auditFill,rounds} from '../dist/assets.js';
import {planSize,initialTier,stepTier,coverage,orderError,allHours} from '../dist/portfolio.js';
import {compareBooks} from '../dist/study.js';
import {sim} from '../dist/lab.js';
import {replay} from '../dist/duo.js';
const at=Date.parse('2026-12-28T14:30:02Z');
const input={version:8,equity:25000,cash:5000,price:50,atr:2,chip:0,level:0,resistance:58,
  shape:{day:'2026-12-24',low:100,prior:101,close:102,ema:99},
  quote:true,funding:'cash',setup:'trend',events:true,accept:true,pending:[],held:0,soldToday:false};
const get=(change={})=>assess({...input,...change},at);
test('V8 占用敞口、零余额、未知持仓、风险参数都纳入实际放行',()=>{
 assert.equal(get().qty,99);
 assert.equal(get({chip:12500}).qty,83);
 assert.equal(get({chip:15000}).qty,66);
 assert.equal(get({chip:12500}).size.chipAfter,.998);
 for(const chip of [25000,29000,null,-1,undefined,NaN])assert.equal(get({chip}).qty,0);
 for(const change of [{level:null},{level:2},{cash:0},{conflict:'融资'},{held:1},{pending:['核验']},{soldToday:true}])assert.equal(get(change).qty,0);
 assert.equal(get({cash:70}).qty,1);
 assert.equal(get({level:1}).qty,49);
 assert.equal(get({level:1,atr:4,resistance:66}).qty,25);
});
test('0.1R 勾选无豁免，1R 要理由且折半，1.5R 不减半，压力低于报价也阻止新增',()=>{
 for(const price of [48,50,50.5,54.99])assert.equal(get({resistance:price,reason:'复核',override:true}).state,'BLOCKED');
 assert.equal(get({resistance:55,reason:' '}).state,'REVIEW');
 assert.equal(get({resistance:55,reason:'按计划'}).qty,49);
 assert.equal(get({resistance:57.49,reason:'按计划',level:1}).qty,24);
 assert.equal(get({resistance:57.5}).qty,99);
 assert.equal(get({resistance:56,reason:'缩量',cash:101}).qty,1);
 assert.equal(get({resistance:56,reason:'缩量',chip:12500}).qty,41);
 assert.throws(()=>planSize({...input,chip:undefined}));
});
test('回撤包含边界，暂停不能一日恢复；连续两次回到半档，五次回常规',()=>{
 let t=initialTier(),i=0;
 const close=v=>(t=stepTier(t,v,String(++i))).level;
 assert.equal(close(-.0599),0);assert.equal(close(-.06),1);assert.equal(close(-.09),2);
 assert.equal(close(-.04),2);assert.equal(close(-.06),2);
 assert.equal(close(-.02),2);assert.equal(close(-.02),1);assert.ok(t.raise);
 for(let j=0;j<2;j++)assert.equal(close(-.02),1);
 assert.equal(close(-.03),1);
 for(let j=0;j<4;j++)assert.equal(close(-.015),1);
 assert.equal(close(-.015),0);assert.ok(t.raise.endsWith('/0'));
 assert.equal(close(-.06),1);assert.equal(t.raise,'');
});
const plan={version:8,input,at,...get()};
const buy={book:3,side:'buy',qty:99,price:50,atr:2,fee:1,note:'',at:'2026-12-28T14:30:03Z',audit:{version:8,plan,issues:[]}};
const sell={book:3,side:'sell',qty:99,price:56,fee:1,note:'',at:'2026-12-28T16:00:00Z'};
test('成交滑价突破敞口或空间分界时重新限制，时间窗不可放宽',()=>{
 assert.deepEqual(auditFill(plan,buy),[]);
 assert.ok(auditFill(plan,{...buy,price:52}).length);
 assert.ok(auditFill(plan,{...buy,qty:1,price:54}).length);
 assert.ok(auditFill(plan,{...buy,at:'2026-12-28T14:31:00Z'}).length);
 const x={...input,chip:12500,resistance:62};
 assert.ok(auditFill({...plan,input:x,qty:83},{...buy,qty:83,price:51}).includes('半导体敞口超限'));
});
const proof={version:8,token:'a',qty:99,stop:45,time:at+5000,kind:'跟踪止损限价单',session:allHours,duration:'指定日期前有效',expires:at+7200000,checked:true};
const check=(patch={},now=at+10000)=>coverage({...proof,...patch},'a',99,45,now);
test('保护状态区分委托过期、覆盖不足、即将到期及完整核对',()=>{
 assert.equal(check().label,'已核对');
 assert.equal(check({qty:30}).label,'部分保护');
 assert.equal(check({session:'仅盘中'}).label,'部分保护');
 assert.equal(check({},at+3600000).label,'即将到期');
 assert.equal(check({},at+7200000).label,'未保护');
 for(const patch of [{kind:''},{expires:null},{token:'b'},{version:7},{stop:44},{qty:100},{checked:false},{time:at+12000}])
   assert.equal(check(patch).label,'未保护');
 assert.equal(check({kind:'跟踪止损市价单'}).label,'未保护');
 assert.equal(check({kind:'跟踪止损市价单',session:'仅盘中'}).label,'部分保护');
});
test('当日订单按美东收盘界限核验，区分 20 点与下一夜盘及早收盘',()=>{
 const day={...proof,duration:'当日有效',expires:Date.parse('2026-12-29T01:00Z')};
 assert.equal(orderError(day,day.time),'');
 assert.ok(orderError({...day,expires:day.expires+60000},day.time));
 const half={...day,session:'仅盘中',expires:Date.parse('2026-12-24T18:00Z'),time:Date.parse('2026-12-24T16:00Z')};
 assert.equal(orderError(half,half.time),'');
 assert.ok(orderError({...half,expires:half.expires+60000},half.time));
});
test('V8 保护按事件时间归档，过期、部分保护和缺失不能算合规，旧计划不回填',()=>{
 const round=proofBefore=>rounds(replay({schema:'duo-4',events:[buy,{...sell,proofBefore}]},at+1e7).rows)[0];
 assert.equal(round(proof).status,'合规');
 for(const p of [{...proof,qty:2},{...proof,version:7},{...proof,expires:at+60000},undefined])assert.equal(round(p).status,'待核对');
});
const make=()=>Object.fromEntries(['SOXX','GLD','SOXL'].map(s=>[s,Array.from({length:90},(_,i)=>({day:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),close:100,op:100,high:101,low:99,ema:90,atr:4}))]));
test('同一日线两条顺序独立结算，开低高收仍在高点回撤时触发',()=>{
 const d=make(),run=lowFirst=>sim(d,60,60,{fee:0,weight:0,gold:0,lowFirst}).trades;
 Object.assign(d.SOXL[60],{op:100,high:112,low:96,close:109});
 assert.equal(run(false)[0].pnl,120);
 assert.equal(run(true).length,0);
 d.SOXL[60].close=98;assert.equal(run(true)[0].pnl,120);
 d.SOXL[60].low=89;assert.equal(run(true)[0].pnl,-600);
});
test('ABCD 同期对照只看此前压力，D 叠加风险与敞口，拒绝错位行情',()=>{
 const d=make();d.SOXL[60].high=120;
 const a=compareBooks(d,60,61);
 assert.equal(a.length,8);
 assert.equal(a[0].n,0);assert.equal(a[0].meanR,null);
 assert.equal(a[2].n,1);assert.equal(a[4].skips.room,1);assert.equal(a[6].skips.room,1);
 d.SOXL[60].day='2020-01-01';assert.throws(()=>compareBooks(d));
});
test('四个主要入口、单一实盘形态、资产共用、版本化模块',()=>{
 const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
 const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]);
 assert.equal(new Set(ids).size,ids.length);
 assert.equal(html.split('<nav>')[1].split('<details')[0].match(/<a /g).length,4);
 assert.ok(!html.includes('name="setup"')&&!html.includes('name="override"'));
 assert.equal(html.match(/name="equity" readonly/g).length,2);
 const js=readFileSync(new URL('../dist/duo-ui.js',import.meta.url),'utf8');
 for(const [,key] of js.matchAll(/\$\('([\w-]+)'\)/g))assert.ok(ids.includes(key)||js.includes('id="'+key+'"'),key);
});
