import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {publishSnapshot} from '../scripts/observe-batch.mjs';

test('git publication creates a data-only branch, advances it, and never republishes missing/closed data',async()=>{
 const temp=await mkdtemp(path.join(tmpdir(),'gnot-publish-'));
 const before=process.cwd();
 const local=path.join(temp,'checkout'), remote=path.join(temp,'origin.git');
 const git=(args,cwd=local)=>execFileSync('git',args,{cwd,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 const branch='refs/heads/gnot-observations';
 try{
  await mkdir(local);git(['init','--bare',remote],temp);git(['init',local],temp);
  git(['config','user.name','Fixture']);git(['config','user.email','fixture@example.invalid']);
  git(['remote','add','origin',remote]);process.chdir(local);
  let now=Date.parse('2026-12-30T14:31:00Z');
  const collect=async()=>writeFile('observation.json',JSON.stringify({phase:'regular',now,quotes:{SOXX:{at:now,price:140}}}));
  assert.equal(await publishSnapshot({collect,clock:()=>now}),true);
  const first=git(['rev-parse',branch],remote);
  assert.equal(git(['ls-tree','--name-only',first],remote),'observation.json');
  now+=5*60000;
  assert.equal(await publishSnapshot({collect,clock:()=>now}),true);
  const second=git(['rev-parse',branch],remote);
  assert.notEqual(first,second);assert.equal(git(['rev-parse',second+'^'],remote),first);
  assert.equal(JSON.parse(git(['show',second+':observation.json'],remote)).now,now);
  assert.equal(await publishSnapshot({collect:async()=>{},clock:()=>now}),false);
  const closed=Date.parse('2026-12-30T21:00:00Z');
  assert.equal(await publishSnapshot({collect,clock:()=>closed}),false);
  assert.equal(git(['rev-parse',branch],remote),second);
 }finally{process.chdir(before);await rm(temp,{recursive:true,force:true})}
});
