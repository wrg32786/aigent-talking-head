// One right file (lap5f item 3). The render made reel-v1.mp4 and, in its effects pass, reel-fx-v1.mp4 with a darker look, and the agent's message
// handed over both ("the darker grade went into the copy with effects, reel-fx-v1.mp4 ... the plain copy, reel-v1.mp4, keeps the lighter grade").
// The Outputs library and list_outputs played the plain copy as the reel; the effects pass numbered its copy on its own (the next free reel-fx-vN),
// so reel-fx-v1 could sit beside a newer reel-v2 as if it were part of version 1. Now:
//   1. the reel of a version is its effects copy when the render made one (the complete one), else the reel; the plain copy beside it is labelled
//      "Without effects" wherever files are listed (the Render step, the Outputs library, Post), never as the reel
//   2. the effects copy takes the version of the reel it adds the effects to (reel-v2 -> reel-fx-v2), as the spoken effects copy already did
//   3. a reply of the agent that names the plain copy beside its effects copy is refused with the one file to name, unless the person named it
// Run: node tests/one-reel.test.mjs
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), read = f => readFileSync(join(ROOT, f), 'utf8');
const d = mkdtempSync(join(tmpdir(), 'one-reel-')); let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
try {
  const SZ = await import('../kit/studio/sizes.mjs'), X = require('../kit/exports.cjs');
  const lap5f = ['jobs/video-2026-12-06/reel-fx-v1.mp4', 'jobs/video-2026-12-06/reel-v1.mp4', 'jobs/video-2026-12-06/reel-v1-reels.mp4'];
  t('the reel of a version is its effects copy when the render made one; the plain copy beside it is "Without effects"', () => {
    assert.strictEqual(typeof SZ.reelOf, 'function', 'kit/studio/sizes.mjs reelOf');
    assert.strictEqual(SZ.reelOf(lap5f, 1), 'jobs/video-2026-12-06/reel-fx-v1.mp4');
    assert.strictEqual(SZ.reelOf(['jobs/j/reel-v2.mp4', 'jobs/j/reel-fx-v1.mp4', 'jobs/j/reel-v1.mp4'], 2), 'jobs/j/reel-v2.mp4', 'a version with no effects copy: its reel');
    assert.strictEqual(SZ.reelOf(['jobs/j/reel-v1-feed-4x5.mp4'], 1), null, 'a size alone is no reel');
    assert.strictEqual(SZ.labelIn('jobs/video-2026-12-06/reel-v1.mp4', lap5f), 'Without effects');
    assert.strictEqual(SZ.labelIn('jobs/video-2026-12-06/reel-fx-v1.mp4', lap5f), 'With effects');
    assert.strictEqual(SZ.labelIn('jobs/j/reel-v2.mp4', ['jobs/j/reel-v2.mp4', 'jobs/j/reel-fx-v1.mp4']), 'For Reels and Stories', 'alone in its version it is the reel');
    const view = SZ.viewOf({ sizes: [] }, lap5f); assert.strictEqual(view.files['jobs/video-2026-12-06/reel-v1.mp4'].use, 'Without effects', 'the Render step');
    const srv = read('kit/studio/server.mjs').split('function versionsOf')[1].split('\nfunction ')[0];
    assert.ok(/main = SIZES\.reelOf\(fs_, v\)/.test(srv) && /SIZES\.labelIn\(f, fs_\)/.test(srv), 'the Outputs library and list_outputs hand over the reel of each version');
    assert.ok(/SZ\.labelIn\(f, /.test(read('kit/studio/post.mjs')), 'Post');
  });
  t('the effects copy takes the version of the reel it adds the effects to', () => {
    assert.strictEqual(typeof X.fxFileOf, 'function', 'kit/exports.cjs fxFileOf');
    const job = join(d, 'job'); mkdirSync(job);
    assert.strictEqual(X.fxFileOf(job), join(job, 'reel-fx-v1.mp4'), 'no reel yet: the first');
    for (const f of ['reel-v1.mp4', 'reel-fx-v1.mp4', 'reel-v2.mp4']) writeFileSync(join(job, f), '');
    assert.strictEqual(X.fxFileOf(job), join(job, 'reel-fx-v2.mp4'), 'reel-v2 gets reel-fx-v2, never a reel-fx-v1 beside it');
    writeFileSync(join(job, 'reel-v10.mp4'), ''); assert.strictEqual(X.fxFileOf(job), join(job, 'reel-fx-v10.mp4'), 'by number, not by name');
    assert.ok(/X\.fxFileOf\(job\)|fxFileOf\(job\)/.test(read('kit/fx.cjs')) && !/while \(fs\.existsSync\(path\.join\(job, `reel-fx-v\$\{v\}\.mp4`\)\)\) v\+\+/.test(read('kit/fx.cjs')), 'kit/fx.cjs names its copy so');
  });
  t('the agent names the one file: a reply that names the plain copy beside its effects copy is refused, unless the person named it', () => {
    const said = 'Your reel is rendered (16 s, in the Files panel), but it isn\'t finished yet. The darker grade went into the copy with effects, "reel-fx-v1.mp4", and that pass added two short sparkle sounds. The plain copy, "reel-v1.mp4", has no added sounds but keeps the lighter grade.';
    const e = SZ.plainNamed(said, lap5f, '');
    assert.ok(e && /reel-v1\.mp4/.test(e) && /reel-fx-v1\.mp4/.test(e) && /one file/.test(e), e);
    assert.strictEqual(SZ.plainNamed('Your reel is ready: "reel-fx-v1.mp4", 16 s.', lap5f, ''), null, 'the one file');
    assert.strictEqual(SZ.plainNamed(said, lap5f, 'what is the difference between reel-v1.mp4 and the other one?'), null, 'they asked about it');
    assert.strictEqual(SZ.plainNamed('Ready: reel-v2.mp4', ['jobs/j/reel-v2.mp4', 'jobs/j/reel-fx-v1.mp4'], ''), null, 'a reel with no effects copy is the one file');
    assert.ok(/SZ\.plainNamed\(text, C\.outputsOf\(s\), CN\.theirs\(s\)\)/.test(read('kit/studio/channel.mjs')), 'studio_reply runs it (kit/studio/channel.mjs reply)');
  });
  console.log(`\none reel: ${n} tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
