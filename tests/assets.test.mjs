import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,auditFill,proofValid,rounds} from '../dist/assets.js';
import {replay,trigger} from '../dist/duo.js';
const at=Date.parse('2026-12-28T14:30:02Z');
const input={equity:10000,cash:3200,price:50,atr:2,resistance:57.5,shape:{day:'2026-12-24',low:100,prior:101,close:102,ema:99},
  quote:true,funding:'cash',setup:'trend',events:true,accept:true,pending:[],held:0,soldToday:false};
const get=(changes={},t=at)=>assess({...input,...changes},t);
const plan={input,at,...get()};
const buy={book:3,side:'buy',qty:30,price:50,atr:2,fee:1,note:'',at:'2026-12-28T14:30:03Z',audit:{version:7,plan,issues:[]}};
const sell={book:3,side:'sell',qty:30,price:56,fee:1,note:'',at:'2026-12-28T16:00:00Z'};
const proof={token:'1',version:7,qty:30,stop:48,checked:true,session:'全时段',duration:'当日有效',time:at+5000};
const log=(...events)=>replay({schema:'duo-4',events},at+86400000);
const round=(...events)=>rounds(log(...events).rows)[0];
test('六项放行、开盘窗口、节假日、缺失或过期快照',()=>{
 assert.equal(plan.state,'PASS');assert.equal(plan.qty,39);assert.equal(plan.room,1.5);
 for(const time of ['2026-12-25T14:30Z','2026-12-28T14:29:59Z','2026-12-28T14:31Z','2026-12-29T14:30Z','2029-01-02T14:30Z'])assert.equal(get({},Date.parse(time)).qty,0);
 for(const key of ['cash','equity','price','atr','setup','funding','accept','quote','events','resistance'])assert.equal(get({[key]:undefined}).qty,0,key);
 for(const day of ['2026-12-23','2026-12-28',''])assert.equal(get({shape:{...input.shape,day}}).qty,0);
});
test('硬拦截优先，禁止新增融资、持仓加仓、追涨和暂停期间开仓',()=>{
 for(const change of [{cash:0},{cash:-10},{funding:'margin'},{held:50},{soldToday:true},{conflict:'旧仓'},{pause:'连亏'},{setup:'chase'},{setup:'bottom'},{setup:'breakout'},{shape:{...input.shape,close:101}}]){
   const x=get({...change,events:false});assert.equal(x.state,'BLOCKED');assert.equal(x.qty,0);
 }
 assert.equal(get({pending:['缺净值']}).state,'REVIEW');
 assert.equal(get({setup:'rebuy'}).state,'PASS');
 assert.equal(get({setup:'rebuy',soldToday:true}).qty,0);
});
test('现金和风险限制、1.5R 复核及压力位边界',()=>{
 assert.equal(get({cash:100}).qty,1);
 assert.equal(get({atr:3,resistance:62}).qty,26);
 assert.equal(get({resistance:57.49}).state,'REVIEW');
 assert.equal(get({resistance:57.49,override:true}).state,'PASS');
 assert.equal(get({resistance:50,override:true}).qty,0);
});
test('冻结后成交复核，不能将事后补录、时差、超额或修改 ATR 算作通过',()=>{
 assert.deepEqual(auditFill(plan,buy),[]);
 for(const patch of [{at:'2026-12-28T14:30:01Z'},{at:'2026-12-28T14:31Z'},{qty:40},{fee:600},{atr:3},{price:52}])assert.ok(auditFill(plan,{...buy,...patch}).length);
 assert.ok(auditFill(null,buy).length);
 assert.ok(auditFill({...plan,input:{...input,funding:'margin'}},buy).length);
});
test('保护数量、时段和有效期，核验价格不能在减仓后下降',()=>{
 assert.ok(proofValid(proof,'1',30,45));
 for(const x of [{qty:20},{token:'2'},{session:''},{duration:''},{stop:44},{checked:false}])assert.ok(!proofValid({...proof,...x},'1',30,45));
 assert.equal(trigger(log({...buy,brokerFloor:48},{...sell,qty:5}).positions[3]),48);
 assert.throws(()=>log({...buy,brokerFloor:48},{...sell,qty:5,brokerFloor:47}));
});
test('先平仓也能记账，历史未评、违规盈利、合规亏损分别统计',()=>{
 assert.equal(round({...buy,audit:undefined},sell).status,'历史未评');
 assert.equal(round(buy,sell).status,'待核对');
 assert.equal(round({...buy,tag:'新增融资'},sell).status,'违规');
 const r=round(buy,{...sell,price:44,proofBefore:proof});
 assert.equal(r.status,'合规');assert.equal(r.net,-182);assert.equal(r.r,-182/150);
 assert.equal(round(buy,{...sell,proofBefore:{...proof,time:at+8000000}}).status,'待核对');
});
test('每次减仓重核保护，违规加仓不重置 R 且允许实际退出',()=>{
 const part={...sell,qty:10,proofBefore:proof},end={...sell,qty:20,at:'2026-12-28T18:00:00Z'};
 assert.equal(round(buy,part,end).status,'待核对');
 assert.equal(round(buy,part,{...end,proofBefore:{...proof,qty:20,time:Date.parse(part.at)+2000}}).status,'合规');
 const add={...buy,extra:true,price:47,tag:'违规加仓',qty:10,atr:null};
 assert.throws(()=>log(buy,{...add,tag:'按计划'}));
 const p=log(buy,add).positions[3];assert.equal(p.qty,40);assert.equal(p.risk,150);assert.equal(trigger(p),45);
 assert.equal(round(buy,add,{...sell,qty:40}).status,'违规');
});
