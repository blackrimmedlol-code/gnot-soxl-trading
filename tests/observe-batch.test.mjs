import test from 'node:test';
import assert from 'node:assert/strict';
import {nextPollAt, runBatch} from '../scripts/observe-batch.mjs';
const time=s=>Date.parse(s);
const step=(s)=>{const n=nextPollAt(time(s));return n===null?null:new Date(n).toISOString()};
test('New York scheduled observations respect premarket, regular, half-days, holidays and DST',()=>{
 for (const [s,expect] of Object.entries({
  '2026-12-30T08:44:00Z':null,'2026-12-30T08:47:00Z':'2026-12-30T09:00:00.000Z',
  '2026-12-30T09:03:00Z':'2026-12-30T09:15:00.000Z','2026-12-30T14:22:00Z':'2026-12-30T14:30:00.000Z',
  '2026-12-30T14:30:00Z':'2026-12-30T14:35:00.000Z','2026-12-30T14:34:59Z':'2026-12-30T14:35:00.000Z',
  '2026-12-30T20:58:00Z':null,'2026-12-30T21:00:00Z':null,
  '2026-12-24T17:50:00Z':'2026-12-24T17:55:00.000Z','2026-12-24T17:58:00Z':null,
  '2026-12-25T14:30:00Z':null,'2026-12-27T14:30:00Z':null,
  '2027-07-13T08:03:00Z':'2027-07-13T08:15:00.000Z',
  '2027-07-13T13:31:00Z':'2027-07-13T13:35:00.000Z'
 })) assert.equal(step(s),expect,s);
});
test('a scheduled run survives failed cycles and publishes every five minutes without more cron triggers',async()=>{
 let now=time('2026-12-30T14:31:00Z');const seen=[];
 const r=await runBatch({clock:()=>now,wait:async ms=>{now+=ms},maxBatch:20*60000,publish:async()=>{
  seen.push(new Date(now).toISOString());if(seen.length===2)throw Error('network unavailable'); return true;
 }});
 assert.deepEqual(seen,['2026-12-30T14:31:00.000Z','2026-12-30T14:35:00.000Z','2026-12-30T14:40:00.000Z','2026-12-30T14:45:00.000Z','2026-12-30T14:50:00.000Z']);
 assert.deepEqual(r,{attempts:5,successes:4});
});
test('warmup run starts at premarket and switches from 15 minutes to 5 minutes',async()=>{
 let now=time('2026-12-30T08:52:00Z');const seen=[];
 await runBatch({clock:()=>now,wait:async ms=>{now+=ms},maxBatch:55*60000,publish:async()=>{seen.push(new Date(now).toISOString());return true}});
 assert.deepEqual(seen,['2026-12-30T09:00:00.000Z','2026-12-30T09:15:00.000Z','2026-12-30T09:30:00.000Z','2026-12-30T09:45:00.000Z']);
 let midday=time('2026-12-30T14:16:00Z');const at=[];
 await runBatch({clock:()=>midday,wait:async ms=>{midday+=ms},maxBatch:26*60000,publish:async()=>{at.push(new Date(midday).toISOString());return true}});
 assert.deepEqual(at,['2026-12-30T14:16:00.000Z','2026-12-30T14:30:00.000Z','2026-12-30T14:35:00.000Z','2026-12-30T14:40:00.000Z']);
});
test('all failed cycles are reported as failure; closed market does not poll',async()=>{
 let now=time('2026-12-30T14:31:00Z');
 await assert.rejects(runBatch({clock:()=>now,wait:async ms=>{now+=ms},maxBatch:5*60000,publish:async()=>false}),/No observation/);
 assert.deepEqual(await runBatch({clock:()=>time('2026-12-25T14:30:00Z'),publish:async()=>{throw Error('unexpected')}}),{attempts:0,successes:0});
});
