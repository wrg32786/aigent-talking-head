// kit/gl-seams.cjs: "transition": "gl:<Name>" draws a gl-transitions shader at the cut, licence fenced (MIT or BSD only,
// fail-closed). A name in the catalog that the fence refuses, or any cut it cannot draw, plays the stock fade with a note
// and the render goes on; a name not in the catalog is an unknown transition, a loud error. The tests that run ffmpeg or
// Chrome skip without them in npm run check; the smoke job runs this file (kit/smoke.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url);
const GLS = require('../kit/gl-seams.cjs'), R = require('../kit/rules.cjs');
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const hasChrome = spawnSync(process.execPath, [join(ROOT, 'kit', 'chrome.mjs')], { stdio: 'ignore' }).status === 0;
const ff = (...x) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...x]);
const quiet = fn => { const w = console.warn, notes = []; console.warn = m => notes.push(String(m)); try { return [fn(), notes.join('\n')]; } finally { console.warn = w; } };

test('only a shader whose licence is MIT or BSD is drawn; no licence, another licence or extra pictures is refused, a typo is unknown', () => {
  const list = [{ name: 'Ok', license: 'MIT' }, { name: 'Bsd', license: 'BSD 3 Clause' }, { name: 'Gpl', license: 'GPL-3.0' }, { name: 'None' }, { name: 'Tex', license: 'MIT', textures: ['luma'] }];
  assert.equal(GLS.shader('gl:ok', list).name, 'Ok');
  assert.equal(GLS.shader('GL:Bsd', list).name, 'Bsd');
  for (const n of ['Gpl', 'None', 'Tex']) { assert.equal(GLS.shader('gl:' + n, list), undefined, n + ' is not drawn'); assert.match(GLS.lookup('gl:' + n, list).why, /licence|pictures/, n + ' says why'); }
  assert.equal(GLS.lookup('gl:Missing', list), undefined, 'not in the catalog');
  assert.equal(GLS.shader('crossfade', list), null, 'not a gl name');
  const all = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'gl-transitions', 'gl-transitions.json'), 'utf8'));
  const used = all.filter(t => GLS.shader('gl:' + t.name));
  assert.ok(used.length >= 400, 'the catalog loads: ' + used.length);
  assert.ok(used.every(t => GLS.LICENCES.has(t.license) && !(t.textures || []).length));
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/gl-transitions'];
  assert.match(lock.integrity, /^sha512-/, 'pinned by integrity');
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies['gl-transitions'], lock.version, 'one exact version');
});

test('a refused gl name is a fade with nothing to draw; a typo is unknown; assemble passes the quick-sample and cloud cases to seam()', () => {
  assert.equal(R.xfadeMode('gl:CrossWarp'), 'fade');
  assert.equal(R.xfadeMode('gl:LumaWipe'), 'fade', 'in the catalog, refused by the fence (it needs a picture): the fade');
  assert.equal(R.xfadeMode('gl:NoSuchShader'), undefined, 'not in the catalog: unknown');
  const LOOK = require('../kit/look.cjs'), cuts = LOOK.cutsOf({ segs: [{}, { transition: 'gl:CrossWarp', transitionDur: 0.5 }, { transition: 'gl:LumaWipe' }] }, {});
  assert.equal(cuts[1].m, 'fade'); assert.equal(cuts[1].gl.name, 'CrossWarp'); assert.equal(cuts[1].d, 0.5);
  assert.equal(cuts[2].m, 'fade'); assert.equal(cuts[2].gl, null);
  const asm = readFileSync(join(ROOT, 'kit', 'assemble.cjs'), 'utf8');
  assert.match(asm, /tr\.seam = tr\.gl \? GLS\.seam\(\{[^\n]*skip: SF \? 'a quick sample' : basePieces \? 'a cloud assembly' : ''/);
  assert.match(asm, /tr\.seam \? `\[2:v\][^`]*concat=n=2[^`]*` : `\[p\$\{i\}\]\[q\$\{i\}\]xfade=/, 'the seam, else the xfade');
});

test('when it cannot draw, seam() says why and gives the fade, never an error', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gl-fallback-')), tr = { d: 0.5, gl: { name: 'CrossWarp' } };
  const [r1, n1] = quiet(() => GLS.seam({ tr, i: 1, open: ['-i', join(dir, 'missing.mp4')], g: [], dir }));
  assert.equal(r1, null); assert.match(n1, /CrossWarp blend was not drawn .* plays the stock fade/);
  const [r2, n2] = quiet(() => GLS.seam({ tr, i: 1, open: [], g: [], dir, skip: 'a cloud assembly' }));
  assert.equal(r2, null); assert.match(n2, /a cloud assembly draws no gl seams/);
});

const clips = dir => {
  ff('-f', 'lavfi', '-i', 'color=c=red:s=64x112:r=24:d=3,drawbox=x=0:y=56:w=64:h=56:color=green:t=fill', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(dir, 'a.mp4'));
  ff('-f', 'lavfi', '-i', 'color=c=blue:s=64x112:r=24:d=3', '-pix_fmt', 'yuv420p', '-c:v', 'libx264', join(dir, 'b.mp4'));
};

test('the seam is drawn the right way up, the shot before first; a cut it cannot draw exits at once', { skip: !(hasFfmpeg && hasChrome) && 'needs ffmpeg and Chrome on this machine' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gl-seams-')), a = join(dir, 'a.mkv'), b = join(dir, 'b.mkv'), out = join(dir, 'out.mkv');
  ff('-f', 'lavfi', '-i', 'color=c=red:s=64x112:r=24:d=1,drawbox=x=0:y=56:w=64:h=56:color=green:t=fill', '-frames:v', '6', '-pix_fmt', 'rgba', '-c:v', 'ffv1', a);
  ff('-f', 'lavfi', '-i', 'color=c=blue:s=64x112:r=24:d=1', '-frames:v', '6', '-pix_fmt', 'rgba', '-c:v', 'ffv1', b);
  // full-size frames, more than a pipe holds, and no leave for a software renderer: a GPU draws (0), a machine without one
  // refuses (2), either way at once (an ffmpeg reader left blocked on its pipe once kept the run to the caller's timeout)
  const A = join(dir, 'big-a.mkv'), B = join(dir, 'big-b.mkv');   // not A.mkv: names that differ only in case are one file on Windows
  ff('-f', 'lavfi', '-i', 'color=c=red:s=1080x1920:r=24:d=1', '-frames:v', '6', '-pix_fmt', 'rgba', '-c:v', 'ffv1', A);
  ff('-f', 'lavfi', '-i', 'color=c=blue:s=1080x1920:r=24:d=1', '-frames:v', '6', '-pix_fmt', 'rgba', '-c:v', 'ffv1', B);
  const t0 = Date.now(), plain = spawnSync(process.execPath, [join(ROOT, 'kit', 'gl-seams.cjs'), A, B, 'Fade', '6', join(dir, 'plain.mkv')], { encoding: 'utf8', timeout: 60000 });
  assert.ok(plain.status === 0 || plain.status === 2, `exit ${plain.status}: ${plain.stderr}`);
  assert.ok(Date.now() - t0 < 30000, `the run ended in ${Date.now() - t0} ms; a cut it cannot draw must not wait for the caller's timeout`);
  if (plain.status === 2) assert.match(plain.stderr, /software renderer|WebGL2|shader/);
  const r = spawnSync(process.execPath, [join(ROOT, 'kit', 'gl-seams.cjs'), a, b, 'Fade', '6', out], { encoding: 'utf8', timeout: 60000, env: { ...process.env, STUDIO_GL_SOFTWARE: '1' } });
  if (r.status === 2) { assert.match(r.stderr, /WebGL2|shader/); return; }   // no WebGL2 at all here: the caller plays the fade
  assert.equal(r.status, 0, r.stderr);
  const px = k => [...ff('-i', out, '-vf', `select=eq(n\\,${k}),scale=1:2:flags=area,format=rgb24`, '-f', 'rawvideo', '-')];
  const [t, bo] = [px(0).slice(0, 3), px(0).slice(3)], late = px(5);
  assert.ok(t[0] > 200 && t[2] < 40 && bo[1] > 90 && bo[0] < 40, 'frame 0 is the shot before, red on top: ' + px(0));
  assert.ok(late[2] > late[0] && late[5] > late[4], 'the last frame is mostly the next shot: ' + late);
  assert.match(r.stdout, /gl seam: Fade \(MIT/);
});

test('a reel with gl cuts: drawn, refused or a quick sample, it renders with the same frames; a typo stops it', { skip: !hasFfmpeg && 'needs ffmpeg on this machine' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'gl-reel-')); clips(dir);
  const reel = name => {
    const d = mkdtempSync(join(dir, 'r-')); writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: join(dir, 'a.mp4'), in: 0, out: 1.5 }, { file: join(dir, 'b.mp4'), in: 0, out: 1.5, transition: name, transitionDur: 0.5 }] }));
    return (env = {}) => { const r = spawnSync(process.execPath, [join(ROOT, 'kit', 'assemble.cjs'), 'reel.mp4'], { cwd: d, encoding: 'utf8', timeout: 240000, env: { ...process.env, NOSFX: '1', NOBED: '1', STUDIO_GL_SOFTWARE: '1', ...env } });
      const frames = r.status === 0 ? +execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', '-select_streams', 'v:0', join(d, 'reel.mp4')]).toString().trim() : null;
      return { ...r, out: r.stdout + r.stderr, frames }; };
  };
  const fade = reel('fade')(), refused = reel('gl:LumaWipe')(), sample = reel('gl:Fade')({ SAMPLE_FAST: '1' }), typo = reel('gl:NoSuchShader')();
  assert.equal(fade.status, 0, fade.out);
  assert.equal(refused.status, 0, refused.out); assert.match(refused.out, /"gl:LumaWipe" plays the stock fade: it needs extra pictures/); assert.equal(refused.frames, fade.frames);
  assert.equal(sample.status, 0, sample.out); assert.match(sample.out, /a quick sample draws no gl seams/);
  assert.equal(typo.status, 1); assert.match(typo.out, /unknown transition "gl:NoSuchShader"/);
  if (hasChrome) { const drawn = reel('gl:Fade')(); assert.equal(drawn.status, 0, drawn.out); assert.match(drawn.out, /gl seam: Fade|blend was not drawn/); assert.equal(drawn.frames, fade.frames); }
});
