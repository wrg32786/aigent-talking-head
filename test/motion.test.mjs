// The animation step (kit/motion): word cues, checks, templates, re-timing to a take, split inserts, the page and
// its runtime, the MCP tools, and the MotionForge and Blender engines' guards. A tiny track renders when Chrome is here.
// node --test test/motion.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, existsSync, statSync, readFileSync, mkdirSync, symlinkSync, unlinkSync, rmdirSync, writeFileSync, realpathSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'motion-'));
const require = createRequire(import.meta.url);
const E = require('../kit/motion/engine.cjs'), LIB = require('../kit/motion/library.cjs');
const W = [[0, 0.2, 'You'], [0.3, 0.6, 'illegal.'], [1, 1.4, 'Illegal'], [2, 2.2, "competitor's"], [3, 3.3, '1.'], [3.5, 3.9, 'Watermark']];

test('word cues: seconds, word numbers, words, nth, ends and offsets', () => {
  assert.equal(E.cue(2.5, W), 2.5); assert.equal(E.cue('1.25', W), 1.25);
  assert.equal(E.cue('w:1', W), 0.3); assert.equal(E.cue('w:1.end', W), 0.6);
  assert.equal(E.cue('word:illegal', W), 0.3); assert.equal(E.cue('word:illegal#2', W), 1); assert.equal(E.cue('word:illegal#2.end', W), 1.4);
  assert.equal(E.cue('word:illegal-0.1', W), 0.2); assert.equal(E.cue('word:competitors+0.5', W), 2.5); assert.equal(E.cue('word:1', W), 3);
  assert.throws(() => E.cue('word:nothere', W), /no such word/); assert.throws(() => E.cue('soon', W), /number of seconds/);
});

test('scenes are HTML and CSS only: no scripts, handlers or outside URLs; known templates, fx and props', () => {
  const base = { id: 'a', start: 0, end: 1 };
  assert.deepEqual(E.checkScene({ ...base, html: '<div class="x">hi</div>', anim: [{ sel: '.x', at: 0, fx: 'pop' }] }), []);
  assert.match(E.checkScene({ ...base, html: '<script>alert(1)</script>' }).join(), /no scripts/);
  assert.match(E.checkScene({ ...base, html: '<div onclick="x()">' }).join(), /no scripts/);
  assert.match(E.checkScene({ ...base, html: '<img src="https://evil.example/x.png">' }).join(), /only data:/);
  assert.equal(E.checkScene({ ...base, html: '<img src="asset:street.jpg">' }).length, 0);
  assert.match(E.checkScene({ ...base, template: 'nope' }).join(), /not in the library/);
  assert.match(E.checkScene({ ...base, html: '<i>', anim: [{ sel: 'i', at: 0, to: { colour: 1 } }] }).join(), /props are/);
  assert.match(E.checkScene({ ...base, html: '<i>', anim: [{ sel: 'i', at: 0, fx: 'explode' }] }).join(), /fx is one of/);
  assert.match(E.check({ name: 'Bad Name', duration: 5 }).join(), /name/);
});

test('every template builds with its defaults and passes the scene checks', () => {
  for (const t of LIB.list()) {
    const b = LIB.get(t.id).build({ at: {}, items: [{ name: 'A', icon: 'eye' }, { name: 'B' }], posts: [{ sub: 'r/x', text: 'y' }] }, { seconds: 5, theme: LIB.THEME, w: 1080, h: 960 });
    assert.ok(b.html.length > 20, t.id); assert.deepEqual(E.checkMarkup(b.html, b.css), [], t.id); assert.deepEqual(E.checkAnim(b.anim), [], t.id);
    assert.ok(t.what && t.params, t.id + ' documents itself');
  }
});

test('resolve: templates become steps, stamps add a hit, word cues re-time to a take, missing words fall back scaled', () => {
  const tr = { name: 'cue-test', duration: 5, words: W, scenes: [
    { id: 'hook', start: 0, end: 'word:1', template: 'stamp', params: { word: 'ILLEGAL', at: { stamp: 'word:illegal' } } },
    { id: 'card', start: 'word:1', end: 'end', template: 'number-card', params: { n: 1, icon: 'eraser', name: 'Watermark\nRemover', meter: 1 } }] };
  assert.deepEqual(E.check(tr), []);
  const r = E.resolve(tr);
  assert.deepEqual(r.scenes.map(s => [s.id, s.start, s.end]), [['hook', 0, 3], ['card', 3, 5]]);
  assert.ok(r.sfx.some(x => x.sound === 'stamp' && Math.abs(x.at - 0.3) < 0.01), 'stamp sound on the word');
  assert.ok(r.scenes[0].anim.some(a => a.sel === '.st' && a.to && a.to.scale === 1));
  // a slower take: everything moves with the words; a word the take lacks uses the reference time scaled
  const take = W.map(([a, b, w]) => [a * 2, b * 2, w]).filter(x => x[2] !== "competitor's");
  const r2 = E.resolve(tr, take, { duration: 10 });
  assert.deepEqual(r2.scenes.map(s => [s.start, s.end]), [[0, 6], [6, 10]]);
  const tr2 = { ...tr, scenes: [{ id: 'x', start: 'word:competitors', end: 'end', html: '<i>' }] };
  const r3 = E.resolve(tr2, take, { duration: 10 });
  assert.equal(r3.scenes[0].start, 4); assert.match(r3.warnings.join(), /not in these words/);
});

test('full-frame gaps split the panel into top inserts; flip keeps tiles visible before it', () => {
  const r = E.resolve({ name: 'gap', duration: 10, scenes: [{ id: 'a', start: 0, end: 4, html: '<i>' }, { id: 'g', start: 4, end: 5, full: true }, { id: 'b', start: 5, end: 'end', html: '<b>' }] });
  assert.deepEqual(E.inserts(r, 'p.mp4').map(x => [x.at, x.dur, x.in, x.place]), [[0, 4, 0, 'top'], [5, 5, 5, 'top']]);
  const steps = E.expand([{ sel: '.l', at: 1, fx: 'flip' }]).steps;
  assert.equal(steps[0].from.sy, 1, 'a flip starts from the tile as it is');
});

test('tracks save, list, take scenes and refuse bad ones', () => {
  E.create({ name: 'disk-test', duration: 4, words: W });
  assert.ok(E.list().some(t => t.name === 'disk-test'));
  E.upsertScene('disk-test', { id: 's1', start: 0, end: 2, template: 'kinetic-words', params: { words: ['ten', 'skills'] } });
  const again = E.upsertScene('disk-test', { id: 's1', start: 0, end: 'word:illegal#2', template: 'kinetic-words', params: { words: ['ten'] } });
  assert.equal(again.replaced, true); assert.equal(E.load('disk-test').scenes.length, 1);
  assert.throws(() => E.upsertScene('disk-test', { id: 's2', start: 0, end: 'word:zzz', html: '<i>' }), /no such word/);
  assert.equal(E.removeScene('disk-test', 's1'), true);
  const kept = E.keepScene({ id: 'my-card', html: '<div class="c">x</div>', css: '.c{color:red}', anim: [{ sel: '.c', at: 0, fx: 'pop' }] });
  assert.ok(E.keptScenes().some(s => s.id === kept.id));
});

test('the page: one runtime script, fonts and icons local, scene css scoped', () => {
  const r = E.resolve({ name: 'pg', duration: 2, scenes: [{ id: 'one', start: 0, end: 2, html: '<div class="x">{{icon:eraser}}</div>', css: '.x{color:red}', anim: [{ sel: '.x', at: 0, fx: 'pop' }] }] });
  const html = E.page(r);
  assert.equal((html.match(/<script>/g) || []).length, 3, 'the data, the layout rule and the runtime');
  assert.match(html, /#sc-one\{\.x\{color:red\}\}/); assert.match(html, /<svg/); assert.doesNotMatch(html, /(src|url)\(?=?['"]?https?:/);
});

test('MCP: the animation tools are listed with schemas', async () => {
  const { TOOLS } = await import('../kit/motion/tools.mjs');
  for (const n of ['motion_library', 'motion_new_track', 'build_scene', 'preview_scene', 'render_motion', 'motion_status', 'build_3d', 'build_mf_scene', 'use_motion_in_video']) {
    const t = TOOLS.find(x => x.name === n); assert.ok(t && t.inputSchema && t.direct, n);
  }
  const lib = TOOLS.find(x => x.name === 'motion_library').direct({});
  assert.ok(lib.templates.length >= 10); assert.ok(lib.engines.html);
});

test('MotionForge sources are limited; a missing Blender says how to fix it', async () => {
  const { checkSource } = await import('../kit/motion/motionforge.mjs');
  assert.deepEqual(checkSource("import React from 'react';import { spring } from 'motionforge';export default () => null;"), []);
  assert.match(checkSource("import fs from 'fs';export default () => null;").join(), /import only/);
  assert.match(checkSource("export default () => { fetch('x') }").join(), /no fetch/);
  const { findBlender } = await import('../kit/motion/blender.mjs');
  assert.equal(findBlender({ BLENDER_PATH: '/nonexistent/blender' }), null);
});

let chromeOk = false; try { (await import('../kit/chrome.mjs')).findChrome(); chromeOk = true; } catch {}
const ffOk = (await import('../kit/setup.mjs')).ffmpegState() === 'ready';   // ffmpeg with drawtext, probed as setup does
// the check job has no ffmpeg: stills() and render() need it to build the contact sheet and the panel
test('a tiny track renders the same frame twice and a contact sheet', { skip: (!chromeOk && 'no Chrome') || (!ffOk && 'no ffmpeg with drawtext') }, async () => {
  const { stills, render } = await import('../kit/motion/render.mjs');
  const tr = E.create({ name: 'tiny', duration: 1, w: 320, h: 240, fps: 12, words: W });
  E.upsertScene('tiny', { id: 'a', start: 0, end: 'end', html: '<div class="b" style="position:absolute;left:40px;top:40px;width:100px;height:100px;background:#e33"></div>', anim: [{ sel: '.b', at: 0.2, fx: 'pop' }] });
  const s = await stills('tiny', [0.1, 0.5, 0.9], { out: join(E.trackDir('tiny'), 'a.jpg') }); assert.ok(existsSync(s.file) && statSync(s.file).size > 1000);
  const s2 = await stills('tiny', [0.1, 0.5, 0.9], { out: join(E.trackDir('tiny'), 'b.jpg') });
  assert.ok(readFileSync(s.file).equals(readFileSync(s2.file)), 'the same moments draw the same pictures');
  const r = await render('tiny', { audio: true }); assert.ok(existsSync(r.file)); assert.equal(r.frames, 12); assert.deepEqual(r.warnings, []);
});

// a wide track's sheet is readable: each moment 960 wide (960x540 at 16:9), two to a row; a tall track keeps 480, four to a row
test('a 16:9 track draws its contact sheet at 960x540 a moment, a 9:16 track as before', { skip: (!chromeOk && 'no Chrome') || (!ffOk && 'no ffmpeg with drawtext') }, async () => {
  const { stills } = await import('../kit/motion/render.mjs');
  const size = f => { const b = readFileSync(f); for (let i = 2; i < b.length;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } };
  for (const [name, w, h, want] of [['wide169', 320, 180, [1920, 1080]], ['tall916', 180, 320, [1920, 853]]]) {
    E.create({ name, duration: 1, w, h, fps: 12, words: W });
    E.upsertScene(name, { id: 'a', start: 0, end: 'end', html: '<div style="position:absolute;inset:20px;background:#3a3"></div>' });
    const s = await stills(name, [0.1, 0.3, 0.5, 0.7], { out: join(E.trackDir(name), 'sheet.jpg') });
    assert.deepEqual(size(s.file), want, name);
  }
});

// a checkout under a folder with a space and an apostrophe (and ffmpeg's [ ] , ; for good measure): the page's font
// URLs and the drawtext font are still that path. The checkout is reached through a link of that name
// a directory link, or null where this filesystem or account cannot make one (EPERM, or links not supported)
const linked = (to, at) => { try { symlinkSync(to, at, 'junction'); return at; } catch (e) { if (['EPERM', 'EACCES', 'ENOTSUP', 'EINVAL', 'ENOSYS'].includes(e.code)) return null; throw e; } };
const unlink = at => { try { unlinkSync(at); } catch { rmdirSync(at); } }; // the link only: never a recursive remove through it
const odd = fn => async t => {
  const d = join(mkdtempSync(join(tmpdir(), 'motion-path-')), 'Studio Files', "O'Brien [a], b; c"); mkdirSync(dirname(d), { recursive: true });
  if (!linked(join(dirname(fileURLToPath(import.meta.url)), '..'), d)) return t.skip('this filesystem cannot make a directory link');
  try { await fn(d); } finally { unlink(d); }
};
test("a checkout under Studio Files/O'Brien: every @font-face url('...') of the page is whole and on disk", odd(async d => {
  // --preserve-symlinks: the engine finds its fonts through the link's name, as it would in such a checkout
  const js = "const h = require(process.argv[1]).page({ theme: {}, w: 64, h: 64, scenes: [] }); console.log(JSON.stringify([...h.matchAll(/src:url\\('([^']*)'\\)/g)].map(m => m[1])))";
  const r = spawnSync(process.execPath, ['--preserve-symlinks', '-e', js, join(d, 'kit', 'motion', 'engine.cjs')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr); const urls = JSON.parse(r.stdout);
  assert.equal(urls.length, 7, 'every @font-face url() is whole');
  for (const u of urls) { const f = fileURLToPath(u); assert.ok(f.includes("O'Brien") && existsSync(f), f); }
}));
test("a checkout under Studio Files/O'Brien: drawtext draws with the kit's own font", { skip: !ffOk && 'no ffmpeg with drawtext' }, odd(async d => {
  const { ffFont } = await import('../kit/motion/render.mjs');
  const fonts = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'fonts');
  const draw = f => { const r = spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=black:s=96x48:d=0.1', '-vf', `drawtext=fontfile=${ffFont(f)}:text=Ag:fontsize=36:fontcolor=white:x=4:y=4`, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 1 << 20 }); assert.equal(r.status, 0, String(r.stderr)); return r.stdout; };
  const want = draw(join(fonts, 'JetBrainsMono-VF.ttf'));
  assert.ok(want.equals(draw(join(d, 'kit', 'fonts', 'JetBrainsMono-VF.ttf'))), 'the same glyphs through the odd path');
  assert.ok(!want.equals(draw(join(fonts, 'Anton-Regular.ttf'))), 'another font draws other glyphs, so the line above can fail');
}));
test('the page loads only itself and files under its folders: another host or folder is refused with no disk access, a link out is refused', async t => {
  const { fileGuard } = await import('../kit/motion/render.mjs');
  const base = mkdtempSync(join(tmpdir(), 'route-')), frames = join(base, 'frames'), outside = join(base, 'outside'), page = join(base, 'page.html');
  mkdirSync(frames); mkdirSync(outside); for (const f of [join(frames, 'in.png'), join(outside, 'secret.png'), page]) writeFileSync(f, 'x');
  const link = linked(outside, join(frames, 'linked'));
  try {
    let looked = 0; const may = fileGuard(page, [frames], f => { looked++; return realpathSync.native(f); }), url = f => pathToFileURL(f).href;
    assert.equal(may('file://fileserver/share/x.png'), false); assert.equal(may(url(join(outside, 'secret.png'))), false);
    assert.equal(may(url(join(base, 'frames-sibling', 'x.png'))), false, 'a folder whose name only starts the same');
    assert.equal(looked, 0, 'refused by name alone, before any disk access');
    assert.equal(may(url(page)), true); assert.equal(may(url(join(frames, 'in.png'))), true);
    if (link) assert.equal(may(url(join(link, 'secret.png'))), false, 'a link inside frames/ that points out'); else t.diagnostic('no directory link here: the link case is not checked');
    assert.equal(may(url(join(frames, 'missing.png'))), false, 'a path that does not resolve');
    // real paths are compared as the disk spells them: on a folder that keeps case (realpath answers as asked), Frames is not frames
    const keepsCase = fileGuard(page, [frames], f => f);
    assert.equal(keepsCase(url(join(frames, 'in.png'))), true); assert.equal(keepsCase(url(join(base, 'Frames', 'in.png'))), false, 'a case-only sibling');
  } finally { if (link) unlink(link); }
});
