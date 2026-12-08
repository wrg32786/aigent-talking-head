// Follow a synthetic encoded reel through prediction, snapshot and the same review used by Studio's MCP tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, join } from 'node:path';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import snapshots from '../kit/snapshots.cjs';
import { freezeForRender, scorePre } from '../kit/book-gates/prediction.mjs';
import calibration from '../kit/book-gates/calibration.cjs';
import { PY } from '../kit/logo-fetch.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const effectsPython = join(ROOT, 'effects', '.venv', 'bin', 'python');
if (!process.env.PYTHON && existsSync(effectsPython)) process.env.PYTHON = effectsPython;
const { defaultState } = await import('../kit/studio/core.mjs');
const { review, judge } = await import('../kit/studio/render-review.mjs');

const book = { id: 'edit-better', version: 'v1', threshold: 7, rules: [{ rule: 'pace', must: false }] };

// This one draws a real MP4 and reads its frames, so it needs ffmpeg and the kit's Python (OpenCV). The check job on GitHub has neither
// and says so as skipped, like the other tests that draw; where both exist it runs and fails as usual.
const ready = !process.env.CI && spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0;
test('the editor gets retained MP4 images, a frame judge and encoded audio beside the paired scores', { skip: ready ? false : 'needs ffmpeg and Python with OpenCV (npm run setup:all)' }, async t => {
  mkdirSync(join(ROOT, 'jobs'), { recursive: true });
  const dir = mkdtempSync(join(ROOT, 'jobs', 'calibration-review-')), job = basename(dir), state = { ...defaultState(), job };
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const build = join(dir, 'build'), file = join(dir, 'reel-v1.mp4'), historyDir = join(dir, 'studio-state');
  mkdirSync(build);
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=navy:s=96x160:r=12:d=1',
    '-f', 'lavfi', '-i', 'sine=f=440:d=1', '-shortest', '-pix_fmt', 'yuv420p', '-threads', '1', file]);
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file, in: 0, out: 1 }], inserts: [], tail: 0 }));
  writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS={"flips":[]}');
  writeFileSync(join(build, 'shown.json'), JSON.stringify({ fps: 12, frames: 12, on: Array(12).fill(0), words: [] }));
  const plan = { beats: [], books: {}, point: 'the recorded prediction' };
  let evidence;
  // Only scoreCard comes from the parallel branch. Everything supplying its evidence is real.
  function scoreCard(artifact, books, opts = {}) {
    assert.deepEqual(books, [book]);
    assert.equal(artifact.plan.point, plan.point);
    const pre = artifact.stage === 'pre';
    if (!pre) evidence = artifact.render;
    const rawScore = pre ? 8 : artifact.render.audio.levelOK ? 8 : 5;
    const score = pre ? opts.adjust(book, book.rules[0], rawScore, 'pre') : rawScore;
    const rules = [{ ...book.rules[0], weight: 1, score, rawScore, kind: 'measured' }];
    return { stage: artifact.stage, books: { [book.id]: { book: book.id, version: book.version, rules, score } },
      overall: score, bar: 7.5, pass: score >= 7.5, failing: score >= 7.5 ? [] : [book.id] };
  }
  const predict = () => scorePre({ stage: 'pre', job, plan }, [book], { scoreCard, historyDir });
  assert.throws(() => freezeForRender(job, () => { predict(); throw new Error('gate failed'); }), /gate failed/);
  assert.equal(existsSync(join(build, 'book-prediction.json')), false);
  freezeForRender(job, predict);
  const frozen = readFileSync(join(build, 'book-prediction.json'), 'utf8');
  scorePre({ stage: 'pre', job, plan: { ...plan, point: 'another draft' } }, [book], {
    historyDir, scoreCard: () => ({ stage: 'pre', books: {} }) });
  assert.equal(readFileSync(join(build, 'book-prediction.json'), 'utf8'), frozen);
  const ungated = snapshots.save(dir, file, { name: 'ungated.build' });
  assert.equal(existsSync(join(ungated, 'book-prediction.json')), false);
  snapshots.save(dir, file, { bookPrediction: true });
  // A new working draft must not affect the prediction for this output.
  writeFileSync(join(build, 'book-prediction.json'), '{}');
  writeFileSync(join(build, 'cut.json'), '{"segs":[]}');
  const auto = await review(state, { scoreCard, historyDir, automatic: true });
  assert.equal(auto.scorecard?.stage, 'post', auto.calibration.reason);
  assert.throws(() => judge(state), /run studio_review_render/);
  const reviewed = await review(state, { scoreCard, historyDir });
  assert.equal(reviewed.automatic, false);
  assert.equal(reviewed.calibration.recorded, true, reviewed.calibration.reason);
  assert.deepEqual(evidence.frames, reviewed.frames);
  assert.ok(reviewed.frames.length >= 1);
  for (const frame of reviewed.frames) assert.equal(readFileSync(frame).readUInt16BE(0), 0xffd8);
  assert.ok(evidence.sheets.length && evidence.sheets.every(existsSync));
  assert.equal(evidence.judge.kind, 'render');
  assert.equal(evidence.judge.ours.seconds, 1);
  assert.ok(evidence.judge.checks.some(row => row.id === 'cuts look right'));
  assert.ok(evidence.judge.checks.some(row => row.source === 'encoded-audio' && row.ok === false));
  assert.ok(evidence.audio.integratedLufs < -15.5 && Number.isFinite(evidence.audio.truePeakDbtp));
  assert.equal(evidence.audio.sync.ok, true);
  assert.equal(reviewed.scorecard.stage, 'post');
  assert.equal(reviewed.calibration.books[book.id].gap, -3);
  assert.match(reviewed.calibration.report, /3.00 points below/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, 'review', 'reel-v1.json'))).frames, evidence.frames);
  await review(state, { scoreCard, historyDir });
  assert.deepEqual(calibration.gaps(historyDir)[book.id].rules.pace, { n: 1, mean: -3 });
});
