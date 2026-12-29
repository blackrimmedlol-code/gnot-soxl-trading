import assert from 'node:assert/strict';
import {session,pick} from '../scripts/observe.mjs';
for(const [s,v] of Object.entries({'2026-12-29T08:59Z':null,'2026-12-29T09:00Z':'pre','2026-12-29T14:30Z':'regular','2026-12-29T21:00Z':null,'2026-12-24T18:00Z':null,'2026-12-25T15:00Z':null,'2026-07-09T13:30Z':'regular'}))assert.equal(session(Date.parse(s)),v);
const now=Date.parse('2026-12-29T14:31Z');
const q={timestamp:[now/1000-120],meta:{symbol:'SOXL',currency:'USD'},indicators:{quote:[{close:[39]}]}};
assert.equal(pick(q,'SOXL',now),null);
q.timestamp[0]+=60;
assert.equal(pick(q,'SOXL',now).price,39);
assert.equal(pick(q,'SOXL',now+1300000),null);
console.log('OK')