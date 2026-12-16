// A look with a colour file: its path reaches ffmpeg whole, also with the colon of a Windows drive. The preview gives the full path, ffmpeg took C: for the start of the
// next option, and no storyboard still was drawn on Windows for a reel that copies a look. And the error the person saw was a folder the first try had left.
// Run: node --test test/colour-file-path.test.mjs   (needs ffmpeg)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url), KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit'), B = require('../kit/beats.cjs'), skip = spawnSync('ffmpeg', ['-version']).status === 0 ? false : 'this needs ffmpeg';
// a colour file that turns everything red, in a folder with a colon in its path: the drive on Windows, a name of its own elsewhere
const cube = d => { const at = process.platform === 'win32' ? d : join(d, 'c:look'); mkdirSync(at, { recursive: true }); const f = join(at, 'red.cube'), L = ['LUT_3D_SIZE 2']; for (let i = 0; i < 8; i++) L.push('1 0 0'); writeFileSync(f, L.join('\n') + '\n'); assert.match(f, /:/); return f; };
const red = f => { const [r, g, b] = execFileSync('ffmpeg', ['-v', 'error', '-ss', '0.5', '-i', f, '-frames:v', '1', '-vf', 'scale=1:1,format=rgb24', '-f', 'rawvideo', '-']); return r > 180 && g < 70 && b < 70; };

test('a colour file with a colon in its full path is used by the filter and by a whole assemble', { skip }, t => {
  const d = mkdtempSync(join(tmpdir(), 'lut-')); t.after(() => rmSync(d, { recursive: true, force: true })); const lut = cube(d);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x2040c0:s=270x480:r=24:d=2', '-f', 'lavfi', '-i', 'sine=f=220:r=48000:d=2', '-shortest', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(d, 'a.mp4')]);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(d, 'a.mp4'), '-an', '-filter_complex', `[0:v]${B.lutFilter(lut)}[v]`, '-map', '[v]', join(d, 'f.mp4')]); assert.ok(red(join(d, 'f.mp4')), 'the filter');
  writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: join(d, 'a.mp4'), in: 0, out: 1.5, lut }], tail: 0, sfx: {}, hits: [], glitch: false, grade: false })); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'o.mp4'], { cwd: d, stdio: 'pipe', env: { ...process.env, SAMPLE_SCALE: '360x640', SAMPLE_FAST: '1', SAMPLE_MUTE: '1', NOBED: '1', STUDIO_CLOUD: 'off' } }); assert.ok(existsSync(join(d, 'o.mp4')) && red(join(d, 'o.mp4')), 'the preview piece');
});

test('every filter with a colour file is made in one place', () => { for (const f of ['assemble.cjs', 'grade-pick.cjs']) assert.doesNotMatch(readFileSync(join(KIT, f), 'utf8').replace(/\/\/.*/g, ''), /lut3d=/, f); });
