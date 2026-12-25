// The effects of a reference: frames to look at, the list the agent saves, the person's choice, the draft gate, the drawn title.
// Run: node tests/effect-inventory.test.mjs   (parts need ffmpeg, Chrome and Python; each says so and skips without them)
process.env.STUDIO_MODE = 'gated'; // Regression coverage for the original sign-off workflow.
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'fxinv-')), SD = process.env.STUDIO_DIR = join(work, 'studio'); process.env.LOOKS_DIR = join(work, 'looks');
const C = await import('../kit/studio/core.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), TM = require('../kit/title-mix.cjs'), R = require('../kit/rules.cjs');
const { findChrome } = await import('../kit/chrome.mjs');
const PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const HAS_FF = spawnSync('ffmpeg', ['-version']).status === 0, HAS_PIL = spawnSync(PY, ['-c', 'import PIL']).status === 0;
let HAS_CHROME = false; try { HAS_CHROME = !!findChrome(); } catch { /* no Chrome here */ }
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); };
const skip = why => { console.log('skip: ' + why); return 'skip'; };
const at = (...x) => x.map(([start, end]) => ({ start, end }));
const over = { id: 'italic-over-bold', times: at([1, 2], [4, 5]), kind: 'text', description: 'a slanted word over a bold one', studio_effect: 'titleStyle:italic-over', status: 'has' };
const build = { id: 'word-build', times: at([0, 3]), kind: 'kinetic', description: 'words one by one round the head', studio_effect: 'titleBuild:cluster', status: 'has' };
const sketch = { id: 'sketch', times: at([2, 2.5]), kind: 'visual', description: 'the person as a pencil sketch', status: 'missing', missing_detail: 'Studio has no sketch filter' };
const whip = { id: 'whip', times: [{ start: 3, end: 3.2, on: 'no word' }], kind: 'transition', type: 'whip', description: 'a whip pan', studio_effect: 'transition:whip', status: 'has' };
try {
  // two references, as the queue has them
  const ref = (id, name) => { const out = join(work, name); mkdirSync(out); writeFileSync(join(out, 'Reel.md'), '# x\n'); return { id, out, file: join(work, name + '.mp4'), status: 'ready', title: name }; };
  const s = C.defaultState(), q = [ref(1, 'one'), ref(2, 'two')];
  Object.assign(s, { job: 'x' }); Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: q, out: q[0].out, file: q[0].file, extracted: { colors: [{ hex: '#ffcc00', role: 'key words' }, { hex: '#ed3d0d', role: 'accent' }] } });
  const T1 = FX.target(s), T2 = FX.target(s, 2);

  await t('frames come back at the times asked, in steps of at most 48', async () => {
    if (!HAS_FF) return skip('no ffmpeg for the frames test');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=270x480:r=24:d=12', '-vf', "drawbox=0:0:270:480:white:fill:enable='between(t,2,2.5)'", '-pix_fmt', 'yuv420p', q[0].file]);
    const a = await FX.frames(T1, { times: [1, 2.25, 12] });
    assert.deepStrictEqual(a.frames.map(f => f.t), [1, 2.25, 12]); assert.ok(a.frames.every(f => existsSync(f.file))); assert.strictEqual(a.next, null);
    const px = f => execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', 'scale=1:1,format=gray', '-f', 'rawvideo', '-'])[0];
    assert.ok(px(a.frames[0].file) < 30 && px(a.frames[1].file) > 220, 'the picture of that moment');
    const b = await FX.frames(T1, { fps: 5 }); assert.deepStrictEqual([b.frames.length, b.next], [48, 9.6]);
    const c = await FX.frames(T1, { from: b.next, fps: 5 }); assert.deepStrictEqual([c.frames.length, c.next, c.frames[0].t], [12, null, 9.6], 'the rest, with no gap');
    await assert.rejects(FX.frames(T1, { times: [40] }), /outside this reference/);
    if (HAS_PIL) { const sh = await FX.frames(T1, { from: 1, to: 3, sheets: true }); assert.ok(sh.sheets.length && existsSync(sh.sheets[0].file)); }
  });

  await t('a list is checked, and kept for each reference', () => {
    const no = (e, re) => assert.throws(() => FX.save(T1, [e]), re);
    no({ ...over, studio_effect: 'titleStyle:nope' }, /not in the Studio catalog/); no({ ...over, studio_effect: null }, /closest id/);
    no({ ...sketch, missing_detail: '' }, /missing_detail/); no({ ...over, times: [] }, /times/); no({ ...over, kind: 'magic' }, /kind/);
    assert.throws(() => FX.save(T1, [over, over]), /used twice/); assert.ok(!existsSync(join(q[0].out, 'effects.json')), 'nothing saved');
    FX.save(T1, [over, sketch]); FX.save(T2, [build, whip]);
    assert.deepStrictEqual(JSON.parse(readFileSync(join(q[0].out, 'effects.json'), 'utf8')).effects.map(e => e.id), ['italic-over-bold', 'sketch'], 'a missing effect stays listed');
    assert.deepStrictEqual(FX.get(T2).effects.map(e => [e.id, e.ref]), [['word-build', T2.key], ['whip', T2.key]]);
    assert.deepStrictEqual(Object.keys(FX.library()).sort(), [T1.key, T2.key].sort());
  });

  const pick = (use, o = {}) => C.applyPatch(s, { reference: { effects: { use }, ...o }, from: 'Claude' });
  await t('the person chooses, and the agent needs their message', () => {
    const say = (id, role, ms) => ({ id, role, from: role === 'user' ? 'ui' : 'Claude', text: 'all', at: new Date(Date.now() + ms).toISOString() });
    s.chat = [say(1, 'user', -60000), say(2, 'assistant', 1000), say(3, 'user', 1000)];
    const use = [{ ref: T1.key, id: 'sketch' }];
    for (const message of [undefined, 1, 2]) assert.ok(pick(use, { message }).errs.length, `message ${message}`);
    // every frame first (tests/reference-only.test.mjs has the reading itself)
    if (existsSync(q[0].file)) assert.match(FX.waiting(s), /frames .* looked at/);
    writeFileSync(join(q[0].out, 'frames.json'), JSON.stringify({ frames: 2, fps: 24, seconds: 0.1, events: [], texts: [], per: {} })); writeFileSync(join(q[0].out, 'frames-read.json'), JSON.stringify({ x: { read: [[0, 1]], notes: [] } }));
    assert.ok(/no effect nope/.test(pick([{ ref: 1, id: 'nope' }], { message: 3 }).errs.join())); assert.match(FX.waiting(s), /you have not said which effects/);
  });
  await t('Studio writes the list of every reference, numbered and in plain words; an answer counts only after it was shown', () => {
    const L = FX.pickList(s); assert.deepStrictEqual(L.items.map(x => [x.n, x.ref, x.id]), [[1, T1.key, 'italic-over-bold'], [2, T1.key, 'sketch'], [3, T2.key, 'word-build'], [4, T2.key, 'whip']]); assert.ok(/Reel 1: /.test(L.text) && /Reel 2: /.test(L.text) && /all you can do/.test(L.text) && /pencil sketch.*\(not yet, I can try to build it\)/.test(L.text) && !/titleStyle|transition:/.test(L.text), L.text);
    assert.throws(() => FX.answer(s, { use: 'all', message: 3 }), /show them the list first/); pick([], { message: 3 }); assert.ok(FX.waiting(s), 'chosen before anybody saw the list is no answer');
    s.reference.effectAsk = undefined; FX.asked(s); s.reference.effectAsk.at -= 5; assert.throws(() => FX.answer(s, { use: 'all', message: 1 }), /message/); assert.throws(() => FX.answer(s, { use: [9], message: 3 }), /no number 9/); assert.throws(() => FX.answer(s, { use: 'some', message: 3 }), /"all", "none"/);
    const a = FX.answer(s, { use: 'all', message: 3 }); assert.deepStrictEqual([a.picked.all, a.picked.message, a.picked.use.map(x => x.id)], [true, 3, ['italic-over-bold', 'word-build', 'whip']]); assert.strictEqual(FX.waiting(s), null); FX.answer(s, { use: [1, 4], message: 3 }); assert.deepStrictEqual(FX.chosen(s).use.map(e => e.id), ['italic-over-bold', 'whip']);
  });
  await t('effects mix from two references; a missing one is reported', () => {
    assert.deepStrictEqual(pick([{ ref: T1.key, id: 'italic-over-bold' }, { ref: 1, id: 'sketch' }, { ref: 2, id: 'word-build' }, { ref: T2.key, id: 'whip' }], { message: 3 }).errs, []);
    assert.strictEqual(FX.waiting(s), null);
    const c = C.compose(s), arg = c.args[c.args.indexOf('--title-mix') + 1];
    assert.strictEqual(arg, 'italic-over,cluster', 'no color of the reference: the look says which ones the person uses'); assert.deepStrictEqual(s.picks.transition.allow, ['whip']);
    assert.ok(c.notes.some(x => /^Not in this draft: the person as a pencil sketch/.test(x)), c.notes.join());
    assert.deepStrictEqual(pick([], { message: 3 }).errs, []); assert.strictEqual(FX.waiting(s), null, 'none is an answer');
    assert.ok(!s.picks.transition || !s.picks.transition.allow.length, 'what is no longer chosen goes off');
    Object.assign(s.reference, { active: 2, out: q[1].out, file: q[1].file }); assert.strictEqual(FX.waiting(s), null, 'the answer was for both references'); FX.save(T2, [build, whip, { ...whip, id: 'whip-back' }]); assert.ok(FX.waiting(s), 'something new on a list asks again'); FX.save(T2, [build, whip]); assert.strictEqual(FX.waiting(s), null);
    assert.deepStrictEqual(pick([], { message: 3 }).errs, []); assert.strictEqual(FX.titleMix(s), 'no-cluster', 'clusters nobody chose are not drawn');
  });

  const words = 'I spent two weeks in the dunes and the business kept growing with the plan'.split(' ').map((word, i) => ({ start: 0.2 + i * 0.36, end: 0.5 + i * 0.36, word }));
  await t('the chosen title styles reach captions.js', () => {
    const caps = () => ({ flips: [{ mode: 7, start: 1, end: 2, text: 'two weeks|DUNES' }, { mode: 7, start: 3, end: 4, text: 'PLAN' }] });
    const a = caps(); TM.apply(a, 'italic-over=#ed3d0d', { words, len: 6 });
    assert.deepStrictEqual(a.flips.map(f => [f.stack, f.stackColor]), [['italic-over', '#ed3d0d'], [undefined, undefined]], 'one word has nothing to lay over it');
    const b = caps(); TM.apply(b, 'cluster', { words, len: 6 }); assert.ok(b.flips.length > 2 && b.flips.every(f => f.build === 'cluster') && b.runningCaptions === false);
    const m = caps(); TM.apply(m, 'italic-over,cluster', { words, len: 6 }); assert.ok(m.flips.some(f => f.stack) && m.flips.some(f => f.build === 'cluster'), 'both, in turns');
    TM.apply(b, 'no-cluster', { words, len: 6 }); assert.ok(b.flips.every(f => f.build === 'word'));
    const o = caps(); TM.apply(o, 'cluster', { words, len: 6, off: true }); assert.deepStrictEqual(o, caps()); assert.throws(() => TM.apply(caps(), 'nope'), /title-mix/);
  });
  await t('reel.cjs: --title-mix reaches captions.js of a real draft', () => {
    if (!HAS_FF) return skip('no ffmpeg for the draft test');
    const clips = join(work, 'clips'), w = words.map(x => [+x.start.toFixed(2), +x.end.toFixed(2), x.word]); mkdirSync(clips);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=gray:s=270x480:r=24:d=6', '-f', 'lavfi', '-i', 'sine=d=6', '-shortest', '-pix_fmt', 'yuv420p', join(clips, 'clip-001.mp4')]);
    writeFileSync(join(clips, 'clips.json'), JSON.stringify({ clips: [{ id: 'clip-001', file: 'clip-001.mp4', take: 'a.mp4', src_in: 0, src_out: 6, dur: 6, status: 'keep', text: w.map(x => x[2]).join(' '), words: w }] }));
    execFileSync(process.execPath, [join(KIT, 'reel.cjs'), '--clips', clips, '--jobs', join(work, 'jobs'), '--name', 'mix', '--draft', '--force', '--keep-ends', '--title-mix', 'italic-over'], { cwd: work, stdio: 'pipe' });
    const fl = R.readCaptions(join(work, 'jobs', 'mix', 'build', 'captions.js')).flips.filter(f => f.mode === 7); assert.ok(fl.some(f => f.stack === 'italic-over'), JSON.stringify(fl));
  });
  await t('the overlay draws the bold word and the italic word over it', () => {
    if (!HAS_CHROME || !HAS_PIL) return skip('no Chrome or no Python with Pillow for the overlay test');
    const d = join(work, 'ovl'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    const f = { start: 0, end: 4, mode: 7, phrase: true, text: 'GOOD affordable', key: 'GOOD', build: 'word', words: [[0, 0.1, 'GOOD'], [2, 2.1, 'affordable']], place: 'above', stack: 'italic-over', stackColor: '#ed3d0d' };
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'kinetic', lockup: { heroColor: '#ffcc00' }, flips: [f] }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6', '1.5,3'], { cwd: d, stdio: 'ignore', env: { ...process.env, STILLS_LAYERS: '1', THEME: 'neutral', FONTS: 'anton' } });
    const box = (file, hex) => JSON.parse(execFileSync(PY, ['-c', `import sys,json
from PIL import Image
im=Image.open(sys.argv[1]).convert('RGBA');h=sys.argv[2];c=tuple(int(h[i:i+2],16) for i in(1,3,5))
from PIL import ImageChops as X
d=X.difference(im.convert("RGB"),Image.new("RGB",im.size,c)).split();m=X.lighter(X.lighter(d[0],d[1]),d[2]).point(lambda v:0 if v else 255);print(json.dumps(X.multiply(m,im.getchannel("A").point(lambda v:255 if v>250 else 0)).getbbox()))`, join(d, 'stills-front', file), hex], { encoding: 'utf8' }));
    assert.strictEqual(box('t1.50.png', '#ed3d0d'), null, 'the italic word waits until it is said');
    const bold = box('t1.50.png', '#ffcc00'), top = box('t3.00.png', '#ed3d0d');
    assert.ok(bold && top && top[1] < bold[3] - 20 && top[3] > bold[3] - 60 && top[0] < bold[2] && top[2] > bold[0], `they overlap: ${bold} ${top}`);
  });

  await t('Studio: no draft from a reference look until its effects are listed and chosen', async () => {
    const job = 'fxinv-' + process.pid, st = C.defaultState(), item = { ...q[0], id: 1 };
    rmSync(join(q[0].out, 'effects.json')); rmSync(join(SD, 'effects-library.json')); mkdirSync(SD, { recursive: true });
    writeFileSync(join(SD, 'state.json'), JSON.stringify({ ...st, job, clips: 'clips', reference: { ...st.reference, mode: 'look', status: 'ready', active: 1, queue: [item], out: item.out, file: item.file, extracted: { colors: [] } } }));
    writeFileSync(join(item.out, 'frames-read.json'), JSON.stringify({ [job]: { read: [[0, 1]], notes: [] } })); // its frames were looked at for this video
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_TX_SIGNOFF: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome') } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
      const req = async (p, body) => { const r = await fetch(url + p, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
      let d = await req('/api/draft', {}); assert.strictEqual(d.status, 409); assert.ok(/frame by frame/.test(d.j.error), d.j.error);
      FX.save(FX.target(C.load()), [over, sketch]);
      d = await req('/api/draft', {}); assert.strictEqual(d.status, 409); assert.ok(/have not said which effects/.test(d.j.error), d.j.error);
      // the list is posted in the chat, and nothing is planned before the answer
      d = await req('/api/beat-plan', {}); assert.strictEqual(d.status, 409, JSON.stringify(d.j).slice(0, 200)); d = await req('/api/effect-pick', {}); assert.ok(d.status === 200 && d.j.items.length === 2, JSON.stringify(d.j)); assert.ok(C.load().chat.some(m => m.role === 'assistant' && /Which of these do you want/.test(m.text)));
      assert.strictEqual((await req('/api/effect-pick', { use: 'all' })).status, 400, 'an answer needs their message'); await req('/api/chat', { text: 'all you can do' }); const said = C.load().chat.filter(m => m.role === 'user').pop();
      d = await req('/api/effect-pick', { use: 'all', message: said.id }); assert.ok(d.status === 200 && d.j.all && d.j.message === said.id, JSON.stringify(d.j)); d = await req('/api/draft', {}); assert.ok(!/have not said which effects/.test(d.j.error || ''), JSON.stringify(d.j).slice(0, 300)); for (let i = 0; i < 100 && (C.load().task || {}).status === 'running'; i++) await new Promise(r => setTimeout(r, 100));
      assert.strictEqual((await req('/api/state', { reference: { effects: { use: [] } }, from: 'assistant' })).status, 400, 'not without the person');
      assert.strictEqual((await req('/api/state', { reference: { effects: { use: [{ ref: 1, id: 'sketch' }, { ref: 1, id: 'italic-over-bold' }] } } })).status, 200);
      d = await req('/api/draft', {}); assert.ok(!/Waiting for the effects/.test(d.j.error || ''), JSON.stringify(d.j).slice(0, 300));
      if (d.status === 202) {
        assert.ok(d.j.effectWarnings.some(x => /pencil sketch/.test(x)));
        assert.ok(C.load().chat.some(m => /pencil sketch/.test(m.text)), 'the chat says what is missing');
      } else left(`the draft did not start, so ffmpeg or Python is missing: ${d.status} ${JSON.stringify(d.j).slice(0, 300)}`);
      for (let i = 0; i < 100 && (C.load().task || {}).status === 'running'; i++) await new Promise(r => setTimeout(r, 100)); // the stand-in draft writes its folder
    } finally { srv.kill(); rmSync(join(ROOT, 'jobs', job), { recursive: true, force: true }); }
  });
  console.log(`\n${n} effect inventory tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
