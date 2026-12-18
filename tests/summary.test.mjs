import test from 'node:test';
import assert from 'node:assert/strict';
import {series,benchmark,valid} from '../dist/summary.js';
const rows=['2026-11-30','2026-12-01'].map((date,i)=>({date,nav:i?110:100,flow:i?20:0,review:'守纪'}));
test('adjusted drawdown and calendar',()=>{
 const s=series(rows);assert.equal(s[1].value,.9);assert.ok(s[1].dd<-.099);
 assert.throws(()=>series(rows.slice().reverse()));assert.equal(valid([],rows[1].date),false);
});
test('monthly open allocation',()=>{
 const q=['2026-10-30',...rows.map(x=>x.date)].map((day,i)=>({day,close:i===2?110:100,op:100,ema:80}));
 assert.deepEqual(benchmark({SOXX:q,GLD:q},rows,.5).map(x=>x.toFixed(2)),['1.00','1.08']);
});
