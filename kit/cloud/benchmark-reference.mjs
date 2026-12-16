// Profile Studio's reference queue and its background readers without starting Studio.
// In: backend, new output directory and two local reference videos.
// Out: isolated reference packages, bank and memory artifacts, and elapsed stage events in timings.jsonl.
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from 'node:fs';
import { loadavg } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const [backend, output, ...files] = process.argv.slice(2);
if (!['local', 'modal'].includes(backend) || !output || files.length !== 2)
  throw Error('Usage: node kit/cloud/benchmark-reference.mjs local|modal NEW_OUTPUT_DIR REF1.mp4 REF2.mp4');
const videos = files.map(f => realpathSync(f));
const root = fileURLToPath(new URL('../../', import.meta.url));
const dir = resolve(output);
mkdirSync(dir); // Refuse reused results or unrelated files.
Object.assign(process.env, {
  STUDIO_CLOUD: backend === 'modal' ? 'modal' : 'off',
  STUDIO_STAGES_APP: 'aigent-studio-stages-dev',
  STUDIO_DIR: join(dir, 'state'),
  READ_CACHE_DIR: join(dir, 'cache'),
  SCENES_DIR: join(dir, 'scenes'),
  STUDIO_VLM: 'off'
});
const C = await import('../studio/core.mjs');
const bank = await import('../studio/td-bank.mjs');
const { remember } = await import('../studio/ref-memory.mjs');
const { of: motion } = await import('../studio/ref-motion.mjs');
const { forAgent } = await import('../studio/ref-titles.mjs');
const { eyes } = await import('../library/eye.mjs');
const { bankReads } = await import('./bank-reads.mjs');
const { python } = await import('./local.mjs');
const { warmReference } = await import('./stages.mjs');
const started = performance.now();
const events = join(dir, 'timings.jsonl');
const log = (id, stage, data = {}) => appendFileSync(events,
  JSON.stringify({ seconds: +( (performance.now() - started) / 1000 ).toFixed(3), id, stage, ...data }) + '\n');

function teardown(id, file, out) {
  const args = [join(root, 'kit/teardown.mjs'), file, '--out', out, '--name', 'reference-' + id,
    '--install', '--reference-fps', String(C.effortOf({}).text)];
  const child = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', line => {
      const stage = /^stage (\w+)\b/.exec(line);
      if (stage) log(id, stage[1]);
      if (line.includes('Studio does it on this computer') || line.includes('built-in reader is reading')) log(id, 'local-fallback');
    });
  }
  return new Promise((yes, no) => {
    child.once('error', no);
    child.once('close', code => code === 0 ? yes() : no(Error('Reference teardown exited ' + code)));
  });
}

async function background(id, item, state) {
  const { title, out, file, extracted } = item;
  const details = { root, title, out, file, extracted, slug: 'reference-' + id };
  let words = [];
  try { words = JSON.parse(readFileSync(join(out, 'speech.json'), 'utf8')).words || []; } catch { /* upstream ASR */ }
  if (!words.length) {
    const breakdown = JSON.parse(readFileSync(join(out, 'videomd/breakdown.json'), 'utf8'));
    words = breakdown.speech?.words || [];
  }
  const row = await bank.recordAsync({ ...details, words, wordsFrom: 'teardown' });
  log(id, 'bank-sheets-ready');
  const speech = async () => {
    const attempts = await bankReads(file, out, python(process.env));
    const reads = [{ from: 'teardown', words }, ...attempts.filter(w => w?.length).map(words => ({ from: 'studio', words }))];
    const best = reads.reduce((a, b) => bank.better(a.words, b.words) === b.words ? b : a);
    bank.saveReads(row.slug, reads);
    await bank.recordAsync({ ...details, words: best.words, wordsFrom: best.from });
    log(id, 'bank-transcripts-ready', { counts: attempts.map(w => w?.length || 0) });
  };
  const visual = async () => {
    await remember(state, id);
    log(id, 'reference-memory-ready');
    motion({ dir: out, video: file });
    forAgent(state, id, root);
    eyes();
    log(id, 'motion-title-sheets-eye-ready');
  };
  await Promise.all([speech(), visual()]);
}

const pending = [];
async function read(file, i) {
  const id = i + 1, out = join(dir, 'reference-' + id);
  log(id, 'start', { loadavg: loadavg() });
  warmReference();
  await teardown(id, file, out);
  const item = { id, title: basename(file), file, out, status: 'ready', extracted: C.extract(join(out, 'Reel.md')) };
  const state = C.defaultState();
  state.reference = { ...state.reference, ...item, active: id, queue: [item] };
  log(id, 'teardown-ready');
  // Studio releases the reference lane while memory and the transcript cross-checks finish.
  pending.push(background(id, item, state).then(() => null, err => err));
}
if (backend === 'local') {
  for (const [i, file] of videos.entries()) await read(file, i);
} else {
  await Promise.all(videos.map(read));
}
for (const error of await Promise.all(pending)) if (error) throw error;
log('both', 'done');
console.log('Reference timings saved in ' + events);
