// A Wide job (cut.json "canvas": [1920, 1080]) is assembled in a 1920x1080 frame, and a job without one stays 1080x1920.
// kit/assemble.cjs runs here as a dry run (ASSEMBLE_PLAN): every ffmpeg call it would make is written to a file and nothing
// is encoded, and the frame sizes in those calls are read back. STUDIO_CLOUD is cleared so nothing goes to the cloud.
// Run: node --test tests/wide-canvas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const dir = mkdtempSync(join(tmpdir(), 'wide-canvas-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// every planned ffmpeg call of a dry run; layers: frame folders made with one (empty) frame in each, as render.mjs leaves them
function plan(cut, name, layers = []) {
  const build = join(dir, name, 'build'); mkdirSync(build, { recursive: true });
  for (const l of layers) { mkdirSync(join(build, l), { recursive: true }); writeFileSync(join(build, l, '0001.png'), ''); }
  writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
  const out = join(dir, name, 'plan.json'), env = { ...process.env, ASSEMBLE_PLAN: out, STUDIO_CLOUD: 'off' };
  for (const k of ['SAMPLE_SCALE', 'SAMPLE_FAST', 'BASE', 'BASEONLY']) delete env[k];
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: build, env, stdio: 'pipe' });
  const calls = JSON.parse(readFileSync(out, 'utf8'));
  assert.ok(calls.length > 0, 'the dry run planned ffmpeg calls');
  return calls.flat().join(' ');
}
// the frame sizes in every planned ffmpeg call: w:h and wxh pairs of 3 or 4 digits
const sizes = (cut, name) => plan(cut, name).match(/\b\d{3,4}[:x]\d{3,4}\b/g) || [];
const segs = [0, 1, 2].map((i) => ({ file: '../take.mp4', in: i * 2, out: i * 2 + 2, cropX: 0.5, cropY: 0.4 }));

test('a Wide job is assembled in a 1920x1080 frame, zoom punches included', () => {
  const s = sizes({ canvas: [1920, 1080], segs, tail: 0.3, punch: 0.1 }, 'wide');
  assert.ok(s.some((x) => /^1920[:x]1080$/.test(x)), s.join(' '));
  assert.deepEqual(s.filter((x) => /^1080[:x]1920$|^2160[:x]3840$/.test(x)), [], 'no vertical size left');
});

test('a job with no canvas, or a bad one, stays 1080x1920', () => {
  for (const [name, canvas] of [['none', undefined], ['odd', [1919, 1080]], ['text', ['wide', 'x']]]) {
    const s = sizes({ ...(canvas ? { canvas } : {}), segs, tail: 0.3, punch: 0.1 }, name);
    assert.ok(s.some((x) => /^1080[:x]1920$/.test(x)), name + ': ' + s.join(' '));
    assert.deepEqual(s.filter((x) => /^1920[:x]1080$/.test(x)), [], name + ': no wide size');
  }
});

// Step one of 16:9: captions, titles and panels are still drawn at 1080x1920 (kit/overlay.html), so on a Wide job each layer is
// scaled to the frame's height and centred, clear at the sides; on a vertical job each goes in as it is.
test('a Wide job fits the caption, title and panel layers into its frame; a vertical job takes them as they are', () => {
  const layers = { overlay: 'ovl/%04d.png', titles: 'ovlt/%04d.png', panels: 'ovlp/%04d.png' }, dirs = ['ovl', 'ovlt', 'ovlp'];
  const fit = /format=rgba,scale=-2:1080,pad=1920:1080:\(ow-iw\)\/2:0:color=black@0\[(tl|pl|ol)\]/g;
  const wide = plan({ canvas: [1920, 1080], segs, tail: 0.3, ...layers }, 'wide-layers', dirs);
  assert.deepEqual([...wide.matchAll(fit)].map((m) => m[1]).sort(), ['ol', 'pl', 'tl']);
  const tall = plan({ segs, tail: 0.3, ...layers }, 'tall-layers', dirs);
  assert.doesNotMatch(tall, /pad=1920:1080|\[(tl|pl|ol)\]/);
});

// Step three of 16:9: a Studio job made Wide drafts with --canvas 1920x1080 (kit/reel.cjs writes it into cut.json as "canvas"),
// the old draft goes stale because the frame of every piece changes, and a vertical job sends no --canvas at all.
test('a Wide job drafts with --canvas 1920x1080; a vertical job sends none', async () => {
  const C = await import('../kit/studio/core.mjs');
  const s = C.defaultState(), canvasOf = () => { const a = C.compose(s).args, i = a.indexOf('--canvas'); return i < 0 ? null : a[i + 1]; };
  assert.equal(canvasOf(), null, 'vertical: no --canvas');
  assert.deepEqual(C.applyPatch(s, { wide: true }).errs, []);
  assert.equal(canvasOf(), '1920x1080');
  assert.equal(s.draftStale, true, 'the frame changed, so the draft on disk is old');
  assert.deepEqual(C.applyPatch(s, { wide: false }).errs, []);
  assert.equal(canvasOf(), null);
  assert.equal(s.wide, undefined, 'vertical leaves no field behind');
});

test('--canvas takes WxH, both even and 64 or more', async () => {
  const { createRequire } = await import('node:module'), CV = createRequire(import.meta.url)('../kit/canvas.cjs');
  assert.deepEqual(CV.parse('1920x1080'), [1920, 1080]);
  assert.deepEqual(CV.parse('1080x1920'), [1080, 1920]);
  for (const bad of ['1920', '1921x1080', '32x32', 'widex1080', '', undefined]) assert.equal(CV.parse(bad), null, String(bad));
});
