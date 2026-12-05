// motion-match end to end with real ffmpeg: two tiny videos, a word box that comes in at different times, the compare, the sheet,
// the command line, and the one call the judge makes. Skipped when ffmpeg is not on PATH. Run: node --test test/motion-match-e2e.test.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { compareFiles, rows, buildSheets, probe, decodeGray } from '../kit/motion-match/index.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), CLI = join(ROOT, 'kit', 'motion-match', 'cli.mjs');
let have = true; try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); execFileSync('ffprobe', ['-version'], { stdio: 'ignore' }); } catch { have = false; }
const skip = have ? false : 'ffmpeg is not installed';
let dir, ref, same, late, dirRef;
const make = (file, c, from, to) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=270x480:r=25:d=2.4,drawbox=x=40:y=190:w=190:h=50:color=white:t=fill:enable='between(t,${from},${to})'`, '-pix_fmt', 'yuv420p', file]);
// the reference's own frames.json: one big word from frame 10 to 44, in the box it stands in (percent)
const FRAMES = { version: 1, fps: 25, frames: 60, seconds: 2.4, per: {}, events: [], texts: [{ f0: 10, f1: 44, box: [14, 39, 72, 11], size: 'big', color: '#ffffff', place: 'on the chest' }] };

before(() => {
  if (!have) return; dir = mkdtempSync(join(tmpdir(), 'mm-e2e-')); dirRef = join(dir, 'teardown', 'ref'); mkdirSync(dirRef, { recursive: true });
  ref = join(dirRef, 'ref.mp4'); same = join(dir, 'same.mp4'); late = join(dir, 'late.mp4');
  make(ref, '0x203040', 0.4, 1.8); make(same, '0x402030', 0.4, 1.8); make(late, '0x402030', 0.6, 1.8); // another room, same word timing / the word 0.2 s late
  writeFileSync(join(dirRef, 'frames.json'), JSON.stringify(FRAMES));
});
after(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

test('ffprobe and decode read a real video', { skip }, () => {
  const p = probe(ref); assert.equal(p.width, 270); assert.equal(p.height, 480); assert.ok(Math.abs(p.fps - 25) < 0.01);
  const d = decodeGray(ref, { fps: 25, width: 90 }); assert.equal(d.w, 90); assert.equal(d.h, 160); assert.ok(d.n >= 59 && d.n <= 61, 'about 60 frames, got ' + d.n);
});
test('the same timing in another room passes: the picture is not what is judged', { skip }, () => {
  const { report } = compareFiles(ref, same, FRAMES); assert.equal(report.ok, true); assert.equal(report.offset, 0);
  const inn = report.regions[0].events.find(e => e.kind === 'in'); assert.equal(inn.errorS.start, 0);
});
test('a word 0.2 s late fails, with the size of the miss, and a sheet that shows it', { skip }, () => {
  const { report } = compareFiles(ref, late, FRAMES); assert.equal(report.ok, false);
  const inn = report.regions[0].events.find(e => e.kind === 'in'); assert.ok(inn.errorS.start >= 0.16 && inn.errorS.start <= 0.24, 'about +0.2 s, got ' + inn.errorS.start); assert.equal(inn.pass, false);
  assert.equal(report.regions[0].events.find(e => e.kind === 'out').pass, true, 'the exit is on time');
  const sheets = buildSheets({ refFile: ref, cloneFile: late, report, outDir: join(dir, 'sheets'), width: 120, perSheet: 4 }); assert.ok(sheets.length >= 1);
  for (const f of sheets) { assert.ok(existsSync(f)); assert.deepEqual([...readFileSync(f).subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]); }
});
test('the command line: exit 1 on a fail with the report and sheets written, 0 on a pass; timeline and easing run', { skip }, () => {
  const fr = join(dirRef, 'frames.json'), out = join(dir, 'cli-out');
  const bad = spawnSync(process.execPath, [CLI, 'compare', ref, late, '--frames', fr, '--out', out, '--sheets'], { encoding: 'utf8' }); assert.equal(bad.status, 1, bad.stderr);
  assert.equal(JSON.parse(readFileSync(join(out, 'report.json'), 'utf8')).ok, false); assert.ok(existsSync(join(out, 'sheet-01.png')));
  assert.equal(spawnSync(process.execPath, [CLI, 'compare', ref, same, '--frames', fr], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [CLI, 'compare', ref, late, '--frames', fr, '--limit', '0.3'], { encoding: 'utf8' }).status, 0, 'a looser limit is a decision the caller states');
  const tl = spawnSync(process.execPath, [CLI, 'timeline', fr, '--video', ref, '--out', join(dir, 'rows.json')], { encoding: 'utf8' }); assert.equal(tl.status, 0, tl.stdout + tl.stderr);
  const rowsOut = JSON.parse(readFileSync(join(dir, 'rows.json'), 'utf8')); assert.equal(rowsOut.length, 2); assert.ok(rowsOut.some(r => r.source === 'easing_fit'), 'a hard cut is still fitted');
  const ez = spawnSync(process.execPath, [CLI, 'easing', '--series', '[[0,0],[100,0.25],[200,0.5],[300,0.75],[400,1]]'], { encoding: 'utf8' }); assert.equal(JSON.parse(ez.stdout).family, 'linear');
  assert.equal(spawnSync(process.execPath, [CLI, 'nope'], { encoding: 'utf8' }).status, 2);
});
test('the judge call: a row with the numbers for a recreate, nothing for any other mode, never a throw', { skip }, async () => {
  const lead = { lead: true, same: true, scale: 1, video: ref, dir: dirRef }, review = join(dir, 'review');
  const bad = await rows({ file: late, refs: [lead], dir: review, name: 'render-v1' }); assert.equal(bad.length, 1);
  assert.equal(bad[0].id, 'text motion'); assert.equal(bad[0].ok, false); assert.match(bad[0].ours, /0 of 1 pieces of text move within 0.08 s/); assert.match(bad[0].at[0].what, /comes in 0\.\d+ s late/); assert.match(bad[0].fix, /set_word_edits/);
  assert.ok(existsSync(join(review, 'motion-render-v1.json')) && existsSync(bad[0].sheets), 'the numbers and the sheet are kept in the review folder');
  const good = await rows({ file: same, refs: [lead] }); assert.equal(good[0].ok, true); assert.match(good[0].ours, /1 of 1/);
  assert.deepEqual(await rows({ file: late, refs: [{ ...lead, same: false }] }), [], 'a copy of the look has its own words at its own times');
  assert.deepEqual(await rows({ file: late, refs: [{ ...lead, lead: false }] }), []); assert.deepEqual(await rows({ file: late, refs: [] }), []); assert.deepEqual(await rows({ file: join(dir, 'gone.mp4'), refs: [lead] }), []); assert.deepEqual(await rows(), []);
  const junk = join(dir, 'junk.mp4'); writeFileSync(junk, 'not a video'); const note = await rows({ file: junk, refs: [lead] }); assert.equal(note.length, 1); assert.equal(note[0].ok, null); assert.ok(note[0].note);
});
