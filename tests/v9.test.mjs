import test from 'node:test';
import assert from 'node:assert/strict';
import {assess,auditFill,rounds} from '../dist/assets.js';
import {environment,overnight,attribution,excursions} from '../dist/decisions.js';
import {sim} from '../dist/lab.js';
import {compareBooks} from '../dist/study.js';
import {readFileSync} from 'node:fs';
const at=Date.parse('2026-12-30T14:30:02Z');
const base={version:9,shape:{day:'2026-12-29',prior:140,low:139,close:141,ema:130},
 setup:'trend',chip:0,semiQty:0,equity:25000,cash:5000,price:38.2,atr:2,resistance:46.5,
 level:0,accept:true,quote:true,events:true,funding:'cash',held:0,soldToday:false};
const get=(semiPrice,o={})=>assess({...base,semiPrice,...o},at);
test('SOXX open is mandatory even without core, no sizing override after gap',()=>{
 for(const p of [null,undefined,0,NaN,Infinity,139,139.99])assert.equal(get(p).state,'REVIEW');
 for(const p of [138.99,138.9]){
  const x=get(p,{semiQty:80,chip:p*80,setup:'rebuy'});
  assert.equal(x.state,'BLOCKED');assert.equal(x.qty,0);
 }
 assert.equal(get(140).qty,100);
 assert.equal(get(141,{semiQty:80}).qty,0);
 assert.equal(get(141,{price:40,reason:'ok'}).qty,50);
 assert.equal(get(141,{held:1}).qty,0);
 assert.equal(get(141,{soldToday:true}).qty,0);
 assert.equal(get(141,{level:1}).qty,50);
 assert.equal(get(141,{level:2}).qty,0);
 assert.equal(get(138.9,{version:8}).qty,100);
 assert.equal(assess({...base,semiPrice:141},at+60000).qty,0);
});
test('archived V9 plans cannot silently downgrade or change SOXX open',()=>{
 const input={...base,semiPrice:141},plan={version:9,at,input,...assess(input,at)};
 const e={at:new Date(at+1).toISOString(),price:38.2,qty:100,fee:0,atr:2};
 assert.deepEqual(auditFill(plan,e),[]);
 assert.ok(auditFill({...plan,input:{...input,semiPrice:138}},e).length);
 assert.ok(auditFill({...plan,input:{...input,version:8}},e).length);
 assert.equal(rounds([{...e,side:'buy',book:3,left:100,audit:{version:9,plan}}])[0].legacy,false);
});
test('overnight budgets cannot create extra shares or count unknown losses as zero',()=>{
 const calc=o=>overnight({chip:12500,gold:7500,price:37.5,qty:100,budget:1000,shock:5,goldShock:0,...o});
 assert.equal(calc({}).loss,1187.5);assert.equal(calc({}).keep,66);
 assert.equal(calc({budget:625}).keep,0);assert.equal(calc({budget:624}).baseOver,true);
 assert.equal(calc({shock:8}).loss,1900);assert.equal(calc({shock:0}).keep,100);
 assert.equal(calc({shock:50}).loss,10000);assert.equal(calc({budget:NaN}).keep,null);
 assert.equal(calc({gold:NaN}),null);assert.equal(calc({shock:-1}),null);
});
const sale={book:3,side:'sell',qty:100,price:40,fee:1,reason:'做 T 卖出'};
const buy={book:3,side:'buy',qty:100,price:36,fee:1,audit:{plan:{input:{setup:'rebuy'}}}};
test('tagged T trades allocate fees and isolate opportunity cost',()=>{
 assert.equal(attribution([sale,buy],55).net,398);
 assert.equal(attribution([sale],50).net,-1001);
 assert.equal(attribution([sale]).net,null);
 const a=attribution([sale,{...buy,qty:50}],50);
 assert.equal(a.done,198.5);assert.equal(a.open,199.5);
 assert.equal(attribution([sale,{...buy,qty:120}],50).unpaired[0].qty,20);
 assert.equal(attribution([{...sale,reason:'跟踪止损'},buy],50).legs.length,0);
 assert.equal(attribution([sale,{...buy,audit:null}],50).done,0);
});
test('partial exits keep original risk and ignore intraday prices outside the position',()=>{
 const rows=[{...buy,at:'01',fee:0},{...sale,at:'03',qty:50,fee:0},{...sale,at:'05',qty:50,fee:0,risk:400,net:400}];
 const a=excursions(rows,[{day:'01',high:100,low:1},{day:'02',high:44,low:32},{day:'04',high:52,low:36}],x=>x)[0];
 assert.equal(a.mfe,2.5);assert.equal(a.mae,-1);assert.equal(a.capture,.4);
});
const make=()=>Object.fromEntries(['SOXX','GLD','SOXL'].map(k=>[k,Array.from({length:90},(_,i)=>({day:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),op:100,close:100,low:99,high:101,atr:4,ema:90}))]));
test('no pivot using future candles, research can only filter on closed days',()=>{
 const d=make(),a=d.SOXX;
 a[58].high=108;assert.equal(environment(a,59).h,undefined);assert.equal(environment(a,60).h,108);
 d.SOXL[55].high=120;a[60].op=98;a[60].low=97;
 const z=compareBooks(d,60,62,true);assert.equal(z.length,12);assert.equal(z[2].skips.broken,1);
});
test('partial, tighter, and redundant stepped exits respect intraday order, gaps and original R',()=>{
 const d=make(),run=(exitRule,lowFirst=false)=>sim(d,60,60,{weight:0,gold:0,fee:0,exitRule,lowFirst}).trades[0];
 Object.assign(d.SOXL[60],{high:121,low:89,close:110});
 assert.equal(run('partial').pnl,840);assert.equal(run('partial').r,1.4);
 assert.equal(run('tight').pnl,780);assert.equal(run('steps').pnl,660);
 assert.equal(run('partial',true).pnl,-600);
});
test('V9 views have declared targets and versioned assets',()=>{
 const html=readFileSync('dist/index.html','utf8');
 for(const [,id] of readFileSync('dist/review-ui.js','utf8').matchAll(/el\('([\w-]+)'\)/g))assert.ok(html.includes('id="'+id+'"'),id);
 for(const f of ['decisions.js','review-ui.js'])assert.ok(readFileSync('scripts/package-pages.mjs','utf8').includes(f));
});
