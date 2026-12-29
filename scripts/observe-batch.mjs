import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { readFile, rm } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { marketClock } from '../dist/market.js';
import { session } from './observe.mjs';

const exec = promisify(execFile);
const MIN = 60_000;
const MAX_BATCH = 230 * MIN;
const branch = 'refs/heads/gnot-observations';
const git = async (args, opts = {}) => (await exec('git', args, {timeout: 45_000, ...opts})).stdout.trim();

// New runs publish immediately, then at actual New York session boundaries.
// Before 04:00 allow a short warm-up; never run on holidays or after close.
export function nextPollAt(now) {
  const c = marketClock(now);
  if (!c.open || c.minute < 225 || c.minute >= c.close) return null;
  const step = c.minute < 570 ? 15 : 5;
  const next = c.minute < 240 ? 240 : (Math.floor(c.minute / step) + 1) * step;
  if (next >= c.close) return null;
  return Math.floor(now / MIN) * MIN + (next - c.minute) * MIN;
}

async function collectQuotes() {
  const r = await exec(process.execPath, ['scripts/observe.mjs'], {timeout: 45_000});
  if (r.stdout) console.log(r.stdout.trim());
  if (r.stderr) console.warn(r.stderr.trim());
}

export async function publishSnapshot({collect = collectQuotes, clock = Date.now} = {}) {
  await rm('observation.json', {force: true});
  await collect();
  let raw;
  try { raw = await readFile('observation.json', 'utf8'); }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
  const snap = JSON.parse(raw);
  const now = clock();
  const c = marketClock(now);
  if (!session(now) || session(now) !== snap.phase || marketClock(snap.now).day !== c.day) return false;
  // Keep a single chronological data-only branch. A failed read or push is
  // not treated as a successful publication, and the next cycle retries.
  let hasParent = false;
  try { await git(['ls-remote', '--exit-code', 'origin', branch]); hasParent = true; }
  catch (e) { if (e.code !== 2) throw e; }
  if (hasParent) await git(['fetch', '--depth=1', 'origin', branch]);
  const blob = await git(['hash-object', '-w', 'observation.json']);
  const {stdout} = await new Promise((resolve, reject) => {
    const child = execFile('git', ['mktree'], {timeout: 45_000}, (error, stdout, stderr) => error ? reject(error) : resolve({stdout, stderr}));
    child.stdin.end('100644 blob '+blob+'\tobservation.json\n');
  });
  const parents = hasParent ? ['-p', 'FETCH_HEAD'] : [];
  const commit = await git(['commit-tree', stdout.trim(), ...parents, '-m', 'Refresh observation quotes']);
  await git(['push', 'origin', commit+':'+branch]);
  console.log('Published observation at', new Date(snap.now).toISOString());
  return true;
}

// Coarse GitHub scheduling starts a bounded publishing job. Once started it
// handles the 15/5 min cadence itself, independent of additional cron events.
export async function runBatch({clock = Date.now, wait = sleep, publish = publishSnapshot, maxBatch = MAX_BATCH} = {}) {
  const end = clock() + maxBatch;
  let attempts = 0, successes = 0;
  while (clock() < end) {
    const now = clock(), phase = session(now);
    if (phase) {
      attempts++;
      try { if (await publish()) successes++; }
      catch (e) { console.warn('Observation cycle failed:', e.message); }
    }
    const next = nextPollAt(clock());
    if (next === null || next >= end) break;
    await wait(Math.max(1, next - clock()));
  }
  console.log(`Observation batch: ${successes}/${attempts} published`);
  if (attempts && !successes) throw Error('No observation publication succeeded');
  return {attempts, successes};
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await runBatch();
