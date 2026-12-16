// Backend precedence, fixed-stage transports, split ordering and fallback without real credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import backend from '../kit/cloud/backend.cjs';
import pieces from '../kit/cloud/base-pieces.cjs';
import { batches } from '../kit/cloud/capture.mjs';
import { endpoint, remote } from '../kit/cloud/remote.mjs';
import { worker } from '../kit/cloud/worker.mjs';
import { attempt } from '../kit/cloud/stages.mjs';
if (process.env.STUDIO_TEST_CLOUD !== '1') process.env.STUDIO_TEST = '1'; // run by hand too: nothing here reaches Modal (kit/cloud/modal_client.py) unless STUDIO_TEST_CLOUD=1

async function scratch(t) {
  const dir = await mkdtemp(join(tmpdir(), 'stages-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
test('explicit settings override saved settings and auto detection', () => {
  const pick = (env, config, modal) => backend.pick('frames', env, config, { modal });
  assert.equal(pick({ STUDIO_CLOUD: 'off' }, { backend:'modal' }, true).name, 'local');
  assert.equal(pick({}, { backend:'remote', remote:'ssh://host/kit' }, true).name, 'remote');
  assert.equal(pick({ STUDIO_REMOTE:'ssh://host/kit' }, {}, true).name, 'modal');
  assert.equal(pick({ STUDIO_REMOTE:'ssh://host/kit' }, {}, false).name, 'remote');
  assert.match(pick({}, {}, false).why, /npm run cloud:setup/);
});
test('batches cover every time once and transition handles keep dependent base pieces together', () => {
  const times = [0,.13,.2,.3,.5,.9,1];
  const parts = batches(times, 3);
  assert.deepEqual(parts.flatMap(p => p.times), times);
  assert.deepEqual(parts.map(p => p.start), [0,3,6]);
  assert.deepEqual(pieces.groups([{handle:false},{handle:true},{handle:false},{handle:true},{handle:true}])
    .map(g => g.map(p => p.i)), [[0,1],[2,3,4]]);
});
test('worker on an ephemeral loopback port authenticates and returns a real synthetic result', async t => {
  if (spawnSync('ffmpeg', ['-version'], {stdio:'ignore'}).status !== 0) return t.skip('ffmpeg is unavailable');
  if (spawnSync('python3', ['-V'], {stdio:'ignore'}).status !== 0) return t.skip('Python is unavailable');
  const secret = randomUUID(), dir = await scratch(t), server = worker(secret);
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => new Promise(ok => { server.close(ok); server.closeAllConnections(); }));
  const url = 'http://127.0.0.1:' + server.address().port;
  assert.equal((await fetch(url + '/smoke',{ method:'POST' })).status, 401);
  await remote(url, 'smoke', {}, null, join(dir, 'out'), { STUDIO_REMOTE_TOKEN:secret });
  assert.equal((await readFile(join(dir, 'out'), 'utf8')).split('\n').filter(l => /^0,/.test(l)).length, 240);
});
test('SSH shim receives the fixed worker command and returns the file stream', async t => {
  if (process.platform === 'win32') return t.skip('POSIX ssh shim');
  const dir = await scratch(t);
  const shim = join(dir, 'ssh');
  await writeFile(shim, '#!/bin/sh\ncase " $* " in *" node /opt/kit/kit/cloud/worker.mjs --stdio frames"*) read -r options; cat;; *) exit 2;; esac\n');
  await chmod(shim, 0o700);
  await writeFile(join(dir, 'input'), 'media bytes');
  await remote('ssh://editor@host:2200/opt/kit','frames',{},join(dir,'input'),join(dir,'out'),{PATH:dir + ':/usr/bin:/bin'});
  assert.equal(await readFile(join(dir,'out'),'utf8'),'media bytes');
  assert.throws(() => endpoint('ssh://host/kit%20x'));
  assert.throws(() => endpoint('http://example.com'));
});
test('failed transfer emits one fallback and preserves the previous output', async t => {
  const dir = await scratch(t), out = join(dir,'result');
  await writeFile(out,'previous');
  const log = t.mock.method(console, 'warn', () => {});
  assert.equal(await attempt('frames',out,out,{}, {STUDIO_CLOUD:'remote',STUDIO_REMOTE:'invalid',STUDIO_STAGES_CONFIG:join(dir,'none')}), false);
  assert.equal(log.mock.calls.length,1);
  assert.match(log.mock.calls[0].arguments[0],/did not finish this step: every-frame measurements\. Studio does it on this computer/);
  assert.equal(await readFile(out,'utf8'),'previous');
  // every step the kit asks for falls back to this computer and is named, and so does one that is not in the list yet
  for (const name of ['speech','reference_text','teardown','screen','extras','not_listed'])
    assert.equal(await attempt(name,out,out,{}, {STUDIO_CLOUD:'remote',STUDIO_REMOTE:'invalid',STUDIO_STAGES_CONFIG:join(dir,'none')}), false, name);
  assert.deepEqual(log.mock.calls.slice(1).map(c => /step: (.+?)\. Studio/.exec(c.arguments[0])?.[1]),['reference Whisper transcript','reference text timeline','reference shots, captions, camera and colour','reference shot text, framing and colours','reference graphics, camera and colour','not_listed']);
});
test('setup check on a machine without Modal reports the local fallback', async t => {
  const dir = await scratch(t);
  const output = execFileSync(process.execPath,['kit/cloud/setup.mjs','--check'],{encoding:'utf8',
    env:{PATH:process.env.PATH, STUDIO_STAGES_CONFIG:join(dir,'empty'),MODAL_CONFIG_PATH:join(dir,'missing')}});
  assert.match(output,/run locally.*npm run cloud:setup/);
});

test('assemble dispatch keeps sample settings on the chunk path and sends the base to the grade stage', async t => {
  const dir = await scratch(t);
  const entry = new URL('../kit/cloud/index.cjs',import.meta.url);
  const script = `
    const child = require('node:child_process');
    let args;
    child.spawnSync = (_,a,o) => { args = [a[0].split(/[\\\\/]/).pop(), a[1], o.env.SAMPLE_SCALE]; return { status:0 }; };
    const {renderChunks} = require(require('node:url').fileURLToPath(new URL(process.argv[1])));
    const env = {STUDIO_CLOUD:'remote',STUDIO_REMOTE:'ssh://host/kit',STUDIO_STAGES_CONFIG:'missing'};
    if (!renderChunks('test.mp4',{...env,BASE:'graded.mp4',SAMPLE_FAST:'1',SAMPLE_SCALE:'360x640',SAMPLE_MUTE:'1'})) process.exit(1);
    if (JSON.stringify(args)!==JSON.stringify(['render-chunks.mjs','test.mp4','360x640'])) process.exit(2);
    if (!renderChunks('base.mp4',{...env,BASEONLY:'1'}) || args[1]!=='base') process.exit(3);
  `;
  execFileSync(process.execPath,['-e',script,entry.href],{cwd:dir,stdio:'pipe'});
});
test('a direct local stage and a worker return identical smoke frames', async t => {
  if (['python3','ffmpeg'].some(cmd => spawnSync(cmd,[cmd === 'ffmpeg' ? '-version' : '-V'],{stdio:'ignore'}).status !== 0)) return t.skip('Python and ffmpeg are required');
  const {dispatch,dispatchParts} = await import('../kit/cloud/stages.mjs');
  const dir = await scratch(t), input = join(dir,'input');
  await writeFile(input,'');
  await dispatch('smoke','local',input,join(dir,'expected'));
  await dispatchParts('smoke','local',input,dir,[{},{}]);
  for (const file of ['0','1']) assert.deepEqual(await readFile(join(dir,file)),await readFile(join(dir,'expected')));
});
test('short work keeps its local route at measured boundaries', async () => {
  const {default:p} = await import('../kit/cloud/placement.cjs');
  assert.match(p.short('composite',20,0),/under 24 seconds/);
  assert.equal(p.short('composite',24,0),null);
  assert.match(p.short('capture',64,0),/under 144 frames/);
  assert.match(p.short('capture',143,0),/under 144 frames/);
  assert.equal(p.short('capture',144,0),null);
  assert.match(p.short('frames',10,1),/under 24 seconds/);
  assert.equal(p.short('frames',10,1.01),null);
  assert.equal(p.short('capture',64,2),null);
  assert.match(backend.pick('frames',{STUDIO_CLOUD:'remote',STUDIO_REMOTE:'ssh://host/kit'},{},{remote:false}).why,/5 seconds/);
});
test('quick preview chunk boundaries align with half-rate overlays', async () => {
  const {quickParts} = await import('../kit/cloud/quick.mjs');
  for (const n of [1,13,144,145,481,1441]) {
    const parts=quickParts(n);
    assert.equal(parts[0].start,0);
    assert.equal(parts.at(-1).end,n);
    for (const [i,p] of parts.entries()) {
      assert.equal(p.start%2,0); assert.ok(p.end>p.start);
      if (i) assert.equal(parts[i-1].end,p.start);
    }
  }
});

test('configured Modal stages app exposes the media functions', async t => {
  if (process.env.STUDIO_TEST_STAGES !== '1' || process.env.STUDIO_TEST_CLOUD !== '1') return t.skip('Set STUDIO_TEST_STAGES=1 and STUDIO_TEST_CLOUD=1 with a configured stages app');
  if (backend.pick('setup').name !== 'modal') return t.skip('Modal is not configured');
  const interpreter = backend.python(process.env);
  if (spawnSync(interpreter, ['-c', 'import modal'], { stdio: 'ignore' }).status !== 0) return t.skip('Modal SDK unavailable');
  const { dispatch } = await import('../kit/cloud/stages.mjs');
  await dispatch('check', 'modal', null, join(await scratch(t), 'status'));
});
