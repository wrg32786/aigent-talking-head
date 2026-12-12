// kit/gl-seams.cjs: "transition": "gl:<Name>" draws a gl-transitions shader at the cut, licence fenced (MIT or BSD only,
// fail-closed), with the stock fade wherever it cannot draw. The drawing test needs ffmpeg and Chrome: npm run check skips
// it without them, and the smoke job runs this file (kit/smoke.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url)), require = createRequire(import.meta.url);
const GLS = require('../kit/gl-seams.cjs'), R = require('../kit/rules.cjs');
const hasFfmpeg = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
const hasChrome = spawnSync(process.execPath, [join(ROOT, 'kit', 'chrome.mjs')], { stdio: 'ignore' }).status === 0;

test('only a shader whose licence is MIT or BSD is used; no licence, another licence or extra pictures is refused', () => {
  const list = [{ name: 'Ok', license: 'MIT' }, { name: 'Bsd', license: 'BSD 3 Clause' }, { name: 'Gpl', license: 'GPL-3.0' }, { name: 'None' }, { name: 'Tex', license: 'MIT', textures: ['luma'] }];
  assert.equal(GLS.shader('gl:ok', list).name, 'Ok');
  assert.equal(GLS.shader('GL:Bsd', list).name, 'Bsd');
  for (const n of ['Gpl', 'None', 'Tex', 'Missing']) assert.equal(GLS.shader('gl:' + n, list), undefined, n + ' is refused');
  assert.equal(GLS.shader('crossfade', list), null, 'not a gl name');
  const all = JSON.parse(readFileSync(join(ROOT, 'node_modules', 'gl-transitions', 'gl-transitions.json'), 'utf8'));
  const used = all.filter(t => GLS.shader('gl:' + t.name));
  assert.ok(used.length >= 400, 'the catalog loads: ' + used.length);
  assert.ok(used.every(t => GLS.LICENCES.has(t.license) && !(t.textures || []).length));
  const lock = JSON.parse(readFileSync(join(ROOT, 'package-lock.json'), 'utf8')).packages['node_modules/gl-transitions'];
  assert.match(lock.integrity, /^sha512-/, 'pinned by integrity');
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).dependencies['gl-transitions'], lock.version, 'one exact version');
});

test('a gl name is a known transition that plays the fade where it cannot draw; assemble draws it only on this machine', () => {
  assert.equal(R.xfadeMode('gl:CrossWarp'), 'fade');
  assert.equal(R.xfadeMode('gl:NoSuchShader'), undefined);
  const LOOK = require('../kit/look.cjs'), cuts = LOOK.cutsOf({ segs: [{}, { transition: 'gl:CrossWarp', transitionDur: 0.5 }] }, {});
  assert.equal(cuts[1].m, 'fade'); assert.equal(cuts[1].gl.name, 'CrossWarp'); assert.equal(cuts[1].d, 0.5);
  const asm = readFileSync(join(ROOT, 'kit', 'assemble.cjs'), 'utf8');
  assert.match(asm, /tr\.seam = tr\.gl && !SF && !basePieces \? GLS\.seam\(/, 'not in a quick sample or the cloud pieces');
  assert.match(asm, /tr\.seam \? `\[2:v\][^`]*concat=n=2[^`]*` : `\[p\$\{i\}\]\[q\$\{i\}\]xfade=/, 'the seam, else the xfade');
});

test('the seam is drawn the right way up, the shot before first, and Chrome stops', { skip: !(hasFfmpeg && hasChrome) && 'needs ffmpeg and Chrome on this machine' }, t => {
  const dir = mkdtempSync(join(tmpdir(), 'gl-seams-')), a = join(dir, 'a.mkv'), b = join(dir, 'b.mkv'), out = join(dir, 'out.mkv');
  const ff = (...x) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...x]);
  ff('-f', 'lavfi', '-i', 'color=c=red:s=64x112:r=24:d=1,drawbox=x=0:y=56:w=64:h=56:color=green:t=fill', '-frames:v', '6', '-pix_fmt', 'rgba', '-c:v', 'ffv1', a);
  ff('-f', 'lavfi', '-i', 'color=c=blue:s=64x112:r=24:d=1', '-frames:v', '6', '-pix_fmt', 'rgba', '-c:v', 'ffv1', b);
  const r = spawnSync(process.execPath, [join(ROOT, 'kit', 'gl-seams.cjs'), a, b, 'Fade', '6', out], { encoding: 'utf8', env: { ...process.env, STUDIO_GL_SOFTWARE: '1' } });
  if (r.status === 2) return t.skip('no WebGL2 here: ' + r.stderr.trim());   // the caller would play the fade
  assert.equal(r.status, 0, r.stderr);
  const px = k => [...ff('-i', out, '-vf', `select=eq(n\\,${k}),scale=1:2:flags=area,format=rgb24`, '-f', 'rawvideo', '-')];
  const [t0, b0] = [px(0).slice(0, 3), px(0).slice(3)], late = px(5);
  assert.ok(t0[0] > 200 && t0[2] < 40 && b0[1] > 90 && b0[0] < 40, 'frame 0 is the shot before, red on top: ' + px(0));
  assert.ok(late[2] > late[0] && late[5] > late[4], 'the last frame is mostly the next shot: ' + late);
  assert.match(r.stdout, /gl seam: Fade \(MIT/);
});
