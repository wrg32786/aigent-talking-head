// The live sample on every step (kit/studio/step-sample.mjs): the clipped cut, the window per step, the signature,
// the cache, the build that never blocks, and the two assemble options that change nothing when unset.
import assert from 'assert';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { delimiter, dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { execFileSync, spawnSync } from 'child_process';
import { createRequire } from 'module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const TMP = mkdtempSync(join(tmpdir(), 'step-sample-test-'));
process.env.STUDIO_DIR = join(TMP, 'state'); process.env.CI = '1'; delete process.env.STUDIO_STEP_SAMPLE;
const SS = await import('../kit/studio/step-sample.mjs');

let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 0.002, `${m || ''} ${a} is not ${b}`);
const POSIX = process.platform !== 'win32';
const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;

// 4 pieces of 5 s: output seams at 5, 10, 15; the whole cut is 20 s
const CUT = {
  segs: [{ file: '../clips/a.mp4', in: 2, out: 7 }, { file: '../clips/a.mp4', in: 10, out: 15, transition: 'crossfade', finish: 'grain' }, { file: '../clips/b.mp4', in: 0, out: 5, zoom: 1.2 }, { file: '../clips/b.mp4', in: 20, out: 25 }],
  tail: 0.3, punch: true, bed: 'music.wav', bedStart: 1, overlay: 'ovl/%04d.png', titles: 'ovlt/%04d.png', mask: 'mask.mkv',
  hits: [[5, 20], [15, 10]], sfx: { whoosh: [5, [10, 0.5]] }, sfxHits: [{ id: 'x', t: 12 }],
  inserts: [{ file: '../broll/one.mp4', at: 8, dur: 3, in: 1, place: 'top' }, { file: '../broll/two.png', at: 12, dur: 2 }, { at: 16, dur: 1, skip: true, file: 'gone.mp4' }],
};

await ok('sampleCut clips and shifts segments, inserts, sounds and music, and never changes the cut it is given', () => {
  const before = JSON.stringify(CUT);
  const s = SS.sampleCut(CUT, [{ t0: 4, dur: 6 }], '/job/build');
  assert.strictEqual(JSON.stringify(CUT), before, 'the source cut is untouched');
  assert.strictEqual(s.segs.length, 2);
  near(s.segs[0].in, 6); near(s.segs[0].out, 7); near(s.segs[1].in, 10); near(s.segs[1].out, 15);
  near(s.segs.reduce((a, g) => a + g.out - g.in, 0), 6, 'six seconds of picture');
  assert.ok(s.segs[0].file.replace(/\\/g, '/').endsWith('/job/clips/a.mp4'), 'paths resolve from the build folder');
  assert.strictEqual(s.segs[0].fadeIn, 0, 'no fade in the middle of the reel');
  assert.strictEqual(s.segs[1].transition, 'crossfade', 'a whole cut keeps its transition');
  assert.strictEqual(s.segs[1].finish, 'grain');
  // the punch toggle is by segment number in the full cut: piece 0 plain, piece 1 punched
  near(s.segs[0].zoom, 1); near(s.segs[1].zoom, 1.1); assert.strictEqual(s.punch, 0);
  assert.strictEqual(s.inserts.length, 1);
  near(s.inserts[0].at, 4); near(s.inserts[0].dur, 2); near(s.inserts[0].in, 1); assert.strictEqual(s.inserts[0].place, 'top');
  assert.deepStrictEqual(s.hits, [[1, 20]]);
  assert.deepStrictEqual(s.sfx, { whoosh: [1] });
  assert.deepStrictEqual(s.sfxHits, []);
  near(s.bedStart, 5, 'the music starts where the window starts');
  assert.ok(s.bed.replace(/\\/g, '/').endsWith('/job/build/music.wav'));
  assert.strictEqual(s.tail, 0);
  for (const k of ['overlay', 'titles', 'mask']) assert.ok(!(k in s), k + ' is left to the page');
  // an insert cut by the window start plays from the right place
  const t = SS.sampleCut(CUT, [{ t0: 9, dur: 6 }]);
  near(t.inserts[0].at, 0); near(t.inserts[0].dur, 2); near(t.inserts[0].in, 2);
  near(t.inserts[1].at, 3); near(t.inserts[1].dur, 2);
  assert.strictEqual(t.segs[0].transition, undefined, 'a piece cut at its start has no transition');
  near(t.segs[1].zoom, 1.2, 'a set zoom stays');
  assert.deepStrictEqual(t.sfx, { whoosh: [[1, 0.5]] }); assert.deepStrictEqual(t.sfxHits, [{ id: 'x', t: 3 }]);
  assert.strictEqual(SS.sampleCut(CUT, [{ t0: 0, dur: 6 }]).segs[0].fadeIn, undefined, 'the real first frame keeps its fade');
});

await ok('sampleCut plays several parts back to back (the Review trailer)', () => {
  const s = SS.sampleCut(CUT, [{ t0: 0, dur: 5 }, { t0: 15, dur: 5 }]);
  assert.strictEqual(s.segs.length, 2); near(s.segs[1].in, 20); near(s.segs[1].out, 25);
  assert.deepStrictEqual(s.hits, [[5, 10]], 'the hit at 15 s lands at the start of the second part');
  near(s.bedStart, 1);
});

await ok('windowOf picks the seconds that show each step', () => {
  const flips = [{ start: 0.2, end: 3, text: 'hi' }, { start: 11, end: 13, mode: 7, text: 'TITLE' }, { start: 12, end: 14, mode: 9, text: '1' }, { start: 1, end: 2, mode: 7, text: 'ONE' }];
  const w = (step, ctx = {}) => SS.windowOf(CUT, ctx, step);
  assert.deepStrictEqual(w('start').parts, [{ t0: 0, dur: 6 }]);
  assert.deepStrictEqual(w('picture').parts, [{ t0: 0, dur: 6 }]);
  assert.deepStrictEqual(w('cut').parts, [{ t0: 3, dur: 6 }], 'two seconds before the first cut');
  assert.deepStrictEqual(w('text', { flips }).parts, [{ t0: 10.5, dur: 6 }], 'the window with the most titles and graphics');
  assert.deepStrictEqual(w('text', { flips: [flips[0]] }).parts, [{ t0: 0, dur: 6 }], 'plain captions only: the hook');
  assert.deepStrictEqual(w('broll').parts, [{ t0: 10.5, dur: 5 }], 'the first full screen shot, 1.5 s either side');
  assert.deepStrictEqual(w('broll', { at: 9 }).parts, [{ t0: 6.5, dur: 6 }], 'the chosen shot');
  assert.deepStrictEqual(w('music').parts, [{ t0: 6, dur: 6 }], 'across the first B-roll shot');
  const r = w('review');
  assert.deepStrictEqual(r.parts, [{ t0: 0, dur: 5 }, { t0: 15, dur: 5 }], 'hook and ending; the shot between them would overlap the ending');
  near(r.dur, 10);
  const long = { ...CUT, segs: [...CUT.segs, { file: 'c.mp4', in: 0, out: 20 }] };
  assert.deepStrictEqual(SS.windowOf(long, {}, 'review').parts, [{ t0: 0, dur: 5 }, { t0: 11, dur: 5 }, { t0: 35, dur: 5 }], 'hook, the best shot, the ending');
  assert.strictEqual(w('render'), null);
  const short = { segs: [{ file: 'a.mp4', in: 0, out: 4 }] };
  assert.deepStrictEqual(SS.windowOf(short, {}, 'picture').parts, [{ t0: 0, dur: 4 }], 'never longer than the cut');
  assert.deepStrictEqual(SS.windowOf(short, {}, 'review').parts, [{ t0: 0, dur: 4 }]);
  assert.strictEqual(SS.windowOf({ segs: [] }, {}, 'start'), null);
});

await ok('the signature is stable, and changes only with the picture or the sound', () => {
  const a = SS.sampleCut(CUT, [{ t0: 4, dur: 6 }]), sig = SS.sigOf(a, { scale: '360x640' });
  assert.match(sig, /^[0-9a-f]{20}$/);
  assert.strictEqual(SS.sigOf(SS.sampleCut(CUT, [{ t0: 4, dur: 6 }]), { scale: '360x640' }), sig, 'the same twice');
  assert.strictEqual(SS.sigOf(SS.sampleCut({ ...CUT, overlay: 'other/%04d.png', titles: null }, [{ t0: 4, dur: 6 }]), { scale: '360x640' }), sig, 'the words layers are not in it');
  assert.strictEqual(SS.sigOf(SS.sampleCut({ ...CUT, hits: [[19, 5]] , inserts: [...CUT.inserts, { file: 'late.mp4', at: 17, dur: 2 }] }, [{ t0: 0, dur: 4 }]), 1), SS.sigOf(SS.sampleCut(CUT, [{ t0: 0, dur: 4 }]), 1), 'a change outside the window is not in it');
  const diff = c => assert.notStrictEqual(SS.sigOf(SS.sampleCut(c, [{ t0: 4, dur: 6 }]), { scale: '360x640' }), sig);
  diff({ ...CUT, finish: 'teal' }); diff({ ...CUT, bed: 'other.wav' }); diff({ ...CUT, punch: false });
  diff({ ...CUT, inserts: [{ ...CUT.inserts[0], file: '../broll/swap.mp4' }] });
  diff({ ...CUT, segs: CUT.segs.map((g, i) => (i === 1 ? { ...g, in: 10.5 } : g)) });
  assert.notStrictEqual(SS.sigOf(a, { scale: '540x960' }), sig); assert.notStrictEqual(SS.sigOf(SS.sampleCut(CUT, [{ t0: 5, dur: 6 }]), { scale: '360x640' }), sig);
});

await ok('a Look picked after the draft shows in the sample: its finish and its music', () => {
  const look = SS.lookOf({ pack: 'cinematic', music: { bed: 'auto' } });
  assert.strictEqual(look.finish, 'teal'); assert.strictEqual(look.packBed, 'cinematic-build');
  const s = SS.applyLook(SS.sampleCut(CUT, [{ t0: 4, dur: 6 }]), look);
  assert.strictEqual(s.finish, 'teal'); assert.ok(s.segs.every(g => !g.finish)); assert.strictEqual(s.bed, 'cinematic-build');
  const same = SS.applyLook(SS.sampleCut({ ...CUT, pack: 'cinematic' }, [{ t0: 4, dur: 6 }]), look);
  assert.strictEqual(same.segs[1].finish, 'grain', 'the draft already has this Look: its own finishes stay'); assert.ok(/music\.wav$/.test(same.bed));
  assert.ok(!('bed' in SS.applyLook(SS.sampleCut(CUT, [{ t0: 4, dur: 6 }]), SS.lookOf({ pack: null, music: { bed: 'none' } }))), 'No music');
  assert.ok(/music\.wav$/.test(SS.applyLook(SS.sampleCut(CUT, [{ t0: 4, dur: 6 }]), SS.lookOf({ pack: 'cinematic', music: { bed: 'upload' } })).bed), 'your uploaded music stays');
  // your own theme and font come before the Look's, as in a draft
  const mine = SS.lookOf({ pack: 'cinematic', music: { bed: 'auto' }, picks: { theme: { allow: ['mytheme'] }, font: { allow: ['theme', 'Inter'] } } });
  assert.strictEqual(mine.theme, 'mytheme'); assert.strictEqual(mine.fonts, 'Inter');
  assert.strictEqual(SS.lookOf({ pack: null, music: {}, picks: { theme: { allow: ['mytheme'] } } }).theme, 'mytheme', 'a theme with no Look');
  assert.strictEqual(SS.lookOf({ pack: 'cinematic', music: {}, picks: { font: { allow: ['theme'] } } }).fonts, look.fonts, 'no pick: the Look\'s font');
});

// a stand-in ffmpeg and ffprobe on the PATH: each call is logged, and it can sleep
const bin = join(TMP, 'bin'), LOG = join(TMP, 'ffmpeg.log'), PID = join(TMP, 'ffmpeg.pid');
const realPath = process.env.PATH;
function stub(sleep) {
  mkdirSync(bin, { recursive: true }); rmSync(LOG, { force: true }); rmSync(PID, { force: true });
  for (const name of ['ffmpeg', 'ffprobe']) { const f = join(bin, name);
    writeFileSync(f, `#!/bin/sh\necho "${name} $*" >> "${LOG}"\n${sleep ? `echo $$ > "${PID}"\nexec sleep ${sleep}\n` : name === 'ffmpeg' ? 'for a in "$@"; do last="$a"; done\n: > "$last"\n' : ''}`); chmodSync(f, 0o755); }
  process.env.PATH = bin + delimiter + realPath;
}
// a job folder with a draft, as Studio sees it
const jobRoot = join(TMP, 'root'), buildDir = join(jobRoot, 'jobs', 'demo', 'build');
mkdirSync(buildDir, { recursive: true }); mkdirSync(join(jobRoot, 'jobs', 'demo', 'clips'), { recursive: true });
writeFileSync(join(jobRoot, 'jobs', 'demo', 'clips', 'a.mp4'), 'x');
writeFileSync(join(buildDir, 'cut.json'), JSON.stringify({ segs: [{ file: '../clips/a.mp4', in: 0, out: 8 }], tail: 0.3 }));
writeFileSync(join(buildDir, 'captions.js'), 'window.CAPTIONS = ' + JSON.stringify({ flips: [{ start: 0.2, end: 3, text: 'Hello there' }] }) + ';\n');
const ctx = { ROOT: jobRoot, C: { draftIsCurrent: () => true } }, state = { job: 'demo', footage: [], pack: null, music: { bed: 'auto' } };

if (POSIX) await ok('a sample already made is served at once with no ffmpeg call; tests make none unless asked', () => {
  stub(0);
  const a = SS.sampleOf(ctx, state, 'picture');
  assert.strictEqual(a.status, 'missing', 'CI makes no samples'); assert.strictEqual(a.url, null);
  assert.deepStrictEqual([a.t0, a.dur, a.words], [0, 6, true]); assert.match(a.overlay, /^\/api\/sample\/overlay\/overlay\.html\?v=/);
  // the same picture for another step is the same file
  const sig = SS.sigOf(SS.sampleCut(JSON.parse(readFileSync(join(buildDir, 'cut.json'), 'utf8')), [{ t0: 0, dur: 6 }], buildDir), { scale: SS.SCALE, stamps: [[1, Math.round(statSync(join(jobRoot, 'jobs', 'demo', 'clips', 'a.mp4')).mtimeMs)]] });
  mkdirSync(join(buildDir, 'samples'), { recursive: true }); writeFileSync(join(buildDir, 'samples', sig + '.mp4'), 'made');
  process.env.STUDIO_STEP_SAMPLE = '1';
  for (const step of ['picture', 'start']) { const b = SS.sampleOf(ctx, state, step); assert.strictEqual(b.status, 'ready', step); assert.strictEqual(b.url, `/api/sample/file/${sig}.mp4`); }
  assert.ok(!existsSync(LOG), 'ffmpeg was not called');
  assert.strictEqual(SS.sampleOf(ctx, state, 'render').status, 'missing');
  delete process.env.STUDIO_STEP_SAMPLE; process.env.PATH = realPath;
});

await ok('the words layer knows where the B-roll sits: captions take the split line (off your face) and wait for cards', async () => {
  const cutF = join(buildDir, 'cut.json'), keep = readFileSync(cutF, 'utf8');
  writeFileSync(cutF, JSON.stringify({ ...JSON.parse(keep), mask: 'mask.mkv', inserts: [{ file: 'r.mp4', at: 1, dur: 2, place: 'top', repo: true }, { file: 'f.mp4', at: 4, dur: 2 }, { file: 'gone.mp4', at: 6, dur: 1, skip: true }] }));
  let body = ''; const res = { writeHead() {}, end(b) { body = b; } };
  assert.ok(await SS.route({ ...ctx, C: { ...ctx.C, load: () => state } }, '/api/sample/overlay/lockover.js', 'GET', null, {}, res));
  const L = JSON.parse(body.replace(/^window\.LOCKOVER=/, '').replace(/;\s*$/, ''));
  assert.strictEqual(L.inserts.length, 2);
  const sp = L.inserts.find(x => x.split === 'top');
  assert.ok(sp && sp.y > 0 && sp.card === true && sp.at === 1 && sp.dur === 2, 'the split shot carries its caption line: ' + body);
  assert.strictEqual(sp.y, createRequire(import.meta.url)('../kit/split.cjs').layout({ place: 'top' }, null, { mask: false, frame: null }).capY, 'the line of the sample picture, which has no mask');
  writeFileSync(cutF, keep);
});

await ok('the words layer is drawn in the theme of the draft (a reference brings its own colors), until another theme is picked', async () => {
  writeFileSync(join(buildDir, 'theme.js'), "window.THEME={name:'reference',colors:{accent:'#ffcc00'}};");
  const look = async s => { let body = ''; const g = {}; await SS.route({ ...ctx, C: { ...ctx.C, load: () => s } }, '/api/sample/overlay/look.js', 'GET', null, {}, { writeHead() {}, end(b) { body = b; } }); new Function('window', body)(g); return g.LOOK.theme; };
  assert.strictEqual((await look(state)).colors.accent, '#ffcc00'); assert.strictEqual((await look({ ...state, picks: { theme: { allow: ['magazine'], deny: [] } } })).name, 'magazine');
  rmSync(join(buildDir, 'theme.js'));
});

if (POSIX) await ok('the build runs beside the server and a hung ffmpeg is stopped at the timeout', async () => {
  stub(30);
  let ticks = 0; const iv = setInterval(() => ticks++, 20), t0 = Date.now();
  const made = await SS.build('hang', 'a'.repeat(20), { segs: [{ file: join(TMP, 'nothing.mp4'), in: 0, out: 2 }], tail: 0 }, join(TMP, 'out', 'hang.mp4'), { timeout: 700 });
  clearInterval(iv);
  assert.strictEqual(made, false); assert.ok(!existsSync(join(TMP, 'out', 'hang.mp4')));
  assert.ok(Date.now() - t0 < 6000, 'stopped at the timeout, not after 30 s');
  assert.ok(ticks > 10, 'the event loop kept running while it built: ' + ticks);
  const pid = +readFileSync(PID, 'utf8'); await new Promise(r => setTimeout(r, 200));
  assert.throws(() => process.kill(pid, 0), 'the hung ffmpeg is gone');
  assert.strictEqual(SS.statusOf('hang', 'a'.repeat(20), join(TMP, 'out', 'hang.mp4')), 'missing');
  // newest wins: a second request for the same video stops the first
  const first = SS.build('race', 'b'.repeat(20), { segs: [{ file: 'x.mp4', in: 0, out: 1 }], tail: 0 }, join(TMP, 'out', 'b.mp4'), { timeout: 20000 });
  assert.strictEqual(SS.statusOf('race', 'b'.repeat(20), join(TMP, 'out', 'b.mp4')), 'building');
  await new Promise(r => setTimeout(r, 300));
  const second = SS.build('race', 'c'.repeat(20), { segs: [{ file: 'x.mp4', in: 0, out: 1 }], tail: 0 }, join(TMP, 'out', 'c.mp4'), { timeout: 600 });
  assert.strictEqual(await first, false); assert.strictEqual(await second, false);
  process.env.PATH = realPath;
});

if (POSIX) await ok('with the sample options unset the assembler runs ffmpeg exactly as before; set, only the seek, the size and the encode change', () => {
  const dir = join(TMP, 'asm'); mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'cut.json'), JSON.stringify({ segs: [{ file: 'a.mp4', in: 0, out: 2 }, { file: 'a.mp4', in: 3, out: 5 }], tail: 0.3, punch: true, hits: [[2, 10]] }));
  const run = env => { stub(0); const e = { ...process.env, ...env }; if (!env.SAMPLE_FAST) { delete e.SAMPLE_FAST; delete e.SAMPLE_SCALE; }
    execFileSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'out.mp4'], { cwd: dir, env: e, stdio: 'pipe' });
    return readFileSync(LOG, 'utf8').split('\n').filter(l => l.startsWith('ffmpeg '))[0]; };
  const plain = run({}), small = run({ SAMPLE_SCALE: '360x640', SAMPLE_FAST: '1' });
  assert.ok(plain.includes('-crf 17 -preset medium') && !plain.includes('scale=360') && plain.includes('trim=0:4.3[vo]'), 'the full size encode: ' + plain.slice(-200));
  assert.ok(small.includes('trim=0:4.3,scale=360:640[vo]') && small.includes('-crf 30 -preset veryfast'));
  assert.ok(small.includes('-ss 3 -t 2.500 -i a.mp4') && small.includes('[1:v]trim=0:2,') && plain.includes('[1:v]trim=3:5,') && !plain.includes('-ss '), 'a sample seeks on the input: ' + small.slice(0, 200));
  assert.strictEqual(small.replace(/-ss \S+ -t \S+ /g, '').replace('[1:v]trim=0:2,', '[1:v]trim=3:5,').replace(',scale=360:640[vo]', '[vo]').replace('-crf 30 -preset veryfast', '-crf 17 -preset medium'), plain, 'nothing else differs');
  process.env.PATH = realPath;
});

if (hasFfmpeg) await ok('a real 6 s sample of a test clip is made small, with sound, in under 25 s', async () => {
  const clip = join(TMP, 'take.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:r=24:d=10', '-f', 'lavfi', '-i', 'sine=f=440:d=10', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', clip]);
  const cut = { segs: [{ file: clip, in: 0, out: 4 }, { file: clip, in: 5, out: 10 }], tail: 0.3, punch: true, hits: [[4, 12]], sfx: { whoosh: [4] }, inserts: [{ file: clip, at: 4.5, dur: 1.5, in: 2, place: 'pip' }] };
  const win = SS.windowOf(cut, {}, 'cut'), sample = SS.sampleCut(cut, win.parts), dest = join(TMP, 'cache', 'real.mp4'), t0 = Date.now();
  assert.strictEqual(await SS.build('real', SS.sigOf(sample), sample, dest), true, 'the sample was made');
  const took = Date.now() - t0; assert.ok(took < SS.TIMEOUT, `took ${took} ms`);
  const j = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', dest]).toString());
  const v = j.streams.find(x => x.codec_type === 'video');
  assert.deepStrictEqual([v.width, v.height], [360, 640]); assert.ok(j.streams.some(x => x.codec_type === 'audio'));
  near(Math.round(+j.format.duration), 6);
  console.log(`   (${took} ms)`);
});

rmSync(TMP, { recursive: true, force: true });
console.log(`\n${n} step sample tests passed`);
