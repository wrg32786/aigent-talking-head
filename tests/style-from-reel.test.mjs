// "Create from a reel", my styles as skills, and the build list of what references do and Studio cannot make yet.
// Run: node tests/style-from-reel.test.mjs   (parts need ffmpeg and Python with OpenCV; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'reelstyle-')); Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), LOOKS_DIR: join(work, 'looks'), SCENES_DIR: join(work, 'scenes') });
const C = await import('../kit/studio/core.mjs'), MEM = await import('../kit/studio/memory.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), TASKS = await import('../kit/studio/build-tasks.mjs'), RS = await import('../kit/studio/reel-style.mjs'), ST = await import('../kit/studio/style-memory.mjs'), BEATS = await import('../kit/studio/beat-plan.mjs'), USE = (await import('module')).createRequire(import.meta.url)('../kit/effect-use.cjs'), { PY } = await import('../kit/logo-fetch.mjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0;
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
// a small reference: its breakdown, and a video that cuts every second
const td = join(work, 'ref'), video = join(work, 'ref.mp4'); mkdirSync(join(td, 'videomd'), { recursive: true });
writeFileSync(join(td, 'Reel.md'), ['---', 'videomd: 1', 'name: elk', 'description: elk', 'source:', '  file: ref.mp4', '  duration: 6', 'shots: 3', 'lang: en', 'x-reel: 1', '---', '', '# elk', '', '## Style', '- captions: kinetic', '- glitch: off', '', '## Shots', '', '```videomd-timeline', '#01 0-2 | framing close-up', '#02 2-4 | framing close-up', '#03 4-6 | framing close-up', '```', ''].join('\n'));
writeFileSync(join(td, 'videomd', 'breakdown.json'), JSON.stringify({ source: { duration: 6 }, shots: [], speech: { words: [[0, 0.4, 'we'], [0.5, 1, 'hunt'], [1.2, 2, 'elk']] } }));
if (FF) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=270x480:r=24:d=6', '-f', 'lavfi', '-i', 'color=c=navy:s=270x480:r=24:d=6', '-filter_complex', "[0][1]overlay=enable='gte(mod(t,2),1)'", '-pix_fmt', 'yuv420p', video]);
const item = { id: 1, out: td, file: video, url: 'https://www.instagram.com/reel/ELK1/', status: 'ready', title: 'The elk reel', alone: true, extracted: { colors: [{ hex: '#cffc00', role: 'key words' }, { hex: '#ffffff', role: 'small words' }] } };
const s = C.defaultState(); Object.assign(s, { job: `reelstyle-${process.pid}` }); s.reference.queue = [item];
const effects = [{ id: 'pile', kind: 'kinetic', studio_effect: 'titleBuild:pile', status: 'has', description: 'a pile of words round the head', times: [{ start: 0, end: 2 }, { start: 3, end: 5 }] }, { id: 'sketch', kind: 'visual', studio_effect: null, status: 'missing', missing_detail: 'turns the person into a drawing', description: 'the person becomes a pencil sketch', times: [{ start: 2, end: 3 }] },
  { id: 'cut', kind: 'transition', type: 'hard cut', studio_effect: 'transition:cut', status: 'has', description: 'a plain cut', times: [1, 2, 3, 4].map(x => ({ start: x, end: x + 0.1, on: 'the beat' })) }];

try {
  await t('what a reference does and Studio cannot goes on the build list, with frames, until it is built', async () => {
    const T = FX.target(s, 1), doc = FX.save(T, effects, 'agent'), added = await TASKS.queue(T, doc.effects); assert.deepStrictEqual(added.map(x => [x.effect, x.status]), [['sketch', 'open']]); assert.strictEqual((await TASKS.queue(T, doc.effects)).length, 0, 'saving the list again adds nothing');
    const b = TASKS.brief(TASKS.take(added[0].id)); assert.ok(b.status === 'building' && /pencil/.test(b.what) && b.from.id === 'sketch'); if (FF) { assert.ok(b.frames.length >= 3 && b.frames.every(f => existsSync(f) && f.startsWith(join(work, 'studio'))), 'the frames are its own copies'); }
    const L = MEM.saveEffect({ name: 'Pencil sketch', what: 'the person becomes a pencil sketch', type: 'technique', make: { steps: 'turn the person into a drawing with the sketch scene' }, use: USE.useOf('titleBuild:pile'), from: { ref: T.key, id: 'sketch' } }); assert.deepStrictEqual(TASKS.done(FX.nowBuilt(L), MEM.id(L)), [added[0].id]); assert.strictEqual(TASKS.list().length, 0); assert.ok(!b.frames.some(existsSync), 'its frames go with it');
    const lost = await TASKS.queue(T, [{ ...effects[1], id: 'other', description: 'a thing nobody can make' }]); TASKS.drop(lost[0].id, 'needs a 3D camera'); assert.throws(() => TASKS.drop(lost[0].id, ''), /why/); assert.ok(TASKS.list().length === 0 && TASKS.list({ all: true }).some(x => x.status === 'dropped' && /3D/.test(x.why)));
  });

  await t('a reel becomes a style of its own: fonts, colors, text, pace, cuts and effects with how to use them, and a later video can use it', async () => {
    if (!FF || !CV) return skip('no ffmpeg or Python with OpenCV for the style test');
    FX.save(FX.target(s, 1), effects, 'agent'); writeFileSync(join(td, 'fonts.json'), JSON.stringify([{ role: 'hero', font: 'anton', match: 'matched' }, { role: 'accent', font: 'caveat-brush', match: 'guess' }]));
    const { entry } = await RS.make(s, 1, 'Elk hunt'); assert.deepStrictEqual([entry.name, entry.title, entry.needs], ['elk-hunt', 'Elk hunt', []]); assert.ok(existsSync(join(td, 'frames.json')), 'every frame was read'); assert.deepStrictEqual(entry.on.colors, { key: '#cffc00', small: '#ffffff' }); assert.deepStrictEqual(entry.settings.fontRoles, { hero: 'anton' }, 'a font that was only a guess is left out');
    assert.ok(entry.summary.some(x => /pieces of text a second/.test(x)) && entry.summary.some(x => /a cut every/.test(x)) && entry.summary.some(x => /hard cut 4/.test(x)), entry.summary.join(' ')); const f = x => entry.files.find(q => q.endsWith(x)), skill = readFileSync(f('SKILL.md'), 'utf8');
    assert.ok(/^---\nname: style-elk-hunt\n/.test(skill) && /studio_use_style/.test(skill) && /titleBuild:pile/.test(skill) && /Avoid:/.test(skill) && !/—/.test(skill), skill); assert.ok(JSON.parse(readFileSync(f('effects.json'), 'utf8'))[0].use.when);
    assert.ok(entry.measured.m.newPerSecond >= 0 && entry.measured.cuts.length === 4 && entry.measured.types[0] === 'hard cut', 'a video in this style is judged against it'); assert.ok(!s.styleLook && !s.reference.active, 'the open video is as it was'); await assert.rejects(RS.make({ ...s, reference: { ...s.reference, queue: [{ ...item, out: td, url: 'https://www.instagram.com/reel/OTHER/' }] } }, 1, 'Elk hunt'), /already/);
    C.save(s); const tool = (await import('../kit/studio/memory-tools.mjs')).tools({ seen() {}, agentName: () => 'test' }).find(x => x.name === 'studio_create_style'), got = await tool.direct({ ref: 1, name: 'Elk hunt' }); assert.ok(got.style === 'elk-hunt' && got.files.some(x => x.endsWith('SKILL.md')), 'the agent gets its files to read');
    const next = C.defaultState(); Object.assign(next, { job: `reelstyle-next-${process.pid}` }); const r = ST.use(next, 'Elk hunt'); assert.ok(next.styleLook && next.myStyle === 'elk-hunt' && r.read.endsWith('SKILL.md')); assert.deepStrictEqual(next.fontRoles, { hero: 'anton' });
    const P = BEATS.suggest(next, [{ n: 1, start: 0, end: 3, said: 'I left my job to film elk' }, { n: 2, start: 3, end: 6, said: 'Then nobody believed in it' }, { n: 3, start: 6, end: 9, said: 'Comment ELK for the guide' }]); assert.ok(P.beats.some(b => b.fires.some(x => x.id === 'titleBuild:pile' && /your style "Elk hunt"/.test(x.why))), JSON.stringify(P.beats.map(b => b.fires)));
  });

  await t('the page: a link and a name start it, it shows as being made, a name that is taken is refused', async () => {
    if (!existsSync(join(ROOT, 'node_modules'))) return skip('no node packages for the server test');
    const port = await new Promise(ok => { const x = createServer().listen(0, '127.0.0.1', () => { const p = x.address().port; x.close(() => ok(p)); }); }), td2 = join(work, 'fake-teardown.mjs'); writeFileSync(td2, 'setTimeout(() => {}, 60000);\n');
    const srv = spawn(process.execPath, [join(ROOT, 'kit', 'studio', 'server.mjs'), '--port', String(port), '--no-open'], { env: { ...process.env, CI: '1', STUDIO_TEARDOWN: td2, STUDIO_DIR: join(work, 'srv') }, stdio: 'ignore' }), url = p => `http://127.0.0.1:${port}${p}`, post = async (p, b) => { const r = await fetch(url(p), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }); return [r.status, await r.json()]; };
    try {
      for (let i = 0; i < 60; i++) { try { await fetch(url('/api/styles')); break; } catch { await new Promise(r => setTimeout(r, 250)); } }
      assert.strictEqual((await post('/api/styles/from-reel', { url: 'https://example.com/a.mp4' }))[0], 400, 'it needs a name'); const [code, j] = await post('/api/styles/from-reel', { url: 'http://127.0.0.1:1/reel.mp4', name: 'Sunny' }); assert.strictEqual(code, 202, JSON.stringify(j)); assert.ok(j.making.some(m => m.name === 'Sunny'));
      const st = (await (await fetch(url('/api/state'))).json()).state; assert.ok(st.reference.queue[0].alone && !st.reference.active, 'it is apart from the open video');
    } finally { srv.kill(); }
  });
  console.log(`\n${n} style tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); for (const j of [`reelstyle-${process.pid}`, `reelstyle-next-${process.pid}`]) rmSync(join(ROOT, 'jobs', j), { recursive: true, force: true }); }
