// Pairs an archived prediction with measurements of the MP4 produced by that build.
// In: the versioned reel, its judge rows, retained frames, contact sheets and encoded audio.
// Out: the post scorecard, current per-book gaps and the durable calibration entry.
import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { stateDir } from '../studio/core.mjs';
import { predictionFile } from './prediction.mjs';
import calibration from './calibration.cjs';
import audioReader from './render-audio.cjs';

const require = createRequire(import.meta.url);
export function predictionFor(file) {
  const version = /^reel(?:-fx)?-v(\d+)\.mp4$/.exec(basename(file));
  if (!version) return null;
  const snapshot = join(dirname(file), 'reel-v' + version[1] + '.build', predictionFile);
  if (!existsSync(snapshot)) return null;
  const data = JSON.parse(readFileSync(snapshot, 'utf8'));
  if (data.schema !== 1 || data.job !== basename(dirname(file)) || data.pre?.stage !== 'pre' || !Array.isArray(data.books))
    throw new Error('The saved prediction does not match this render.');
  return data;
}

function audioRow(audio) {
  const sync = audio.sync;
  const timing = sync ? `Audio minus picture is ${sync.startOffsetSeconds} s at the start and ${sync.endOffsetSeconds} s at the end.`
    : 'Stream alignment could not be measured.';
  return { id: 'sounds', source: 'encoded-audio', ok: audio.ok ?? null,
    ours: audio.reason || `Integrated loudness ${audio.integratedLufs ?? 'unmeasured'} LUFS, true peak ${audio.truePeakDbtp ?? 'unmeasured'} dBTP. ${timing}` };
}

export function assessRender({ job, file, prediction, frames, sheets, judge, inserts, revision, historyDir = stateDir(), scoreCard }) {
  if (!prediction) return { scorecard: null, calibration: { recorded: false,
    reason: 'This render has no saved pre-render prediction to compare.' } };
  if (!frames.length || judge?.video !== basename(file) || judge.kind !== 'render' || !Array.isArray(judge.checks))
    return { scorecard: null, calibration: { recorded: false, required: true, reason: 'The render needs readable frames and a matching frame judge report.' } };
  const audio = audioReader.measureAudio(file);
  if (!audio.available) return { scorecard: null, audio, calibration: { recorded: false, required: true,
    reason: audio.reason || 'The encoded audio could not be measured.' } };
  const checks = [...judge.checks, audioRow(audio)];
  const render = { file, frames, sheets, audio, inserts, judge: { ...judge, checks } };
  const artifact = { stage: 'post', job, plan: prediction.plan, refs: prediction.refs, render };
  const score = scoreCard ?? require('./score.cjs').scoreCard;
  const post = score(artifact, prediction.books);
  const entry = calibration.record(historyDir, { job, render: basename(file), revision, pre: prediction.pre, post });
  const books = Object.fromEntries(Object.entries(entry.books).map(([id, b]) => [id, { version: b.version, pre: b.pre, post: b.post, gap: b.gap }]));
  const report = Object.entries(books).map(([id, b]) => {
    const change = b.gap === 0 ? 'matched' : `${Math.abs(b.gap).toFixed(2)} points ${b.gap < 0 ? 'below' : 'above'}`;
    return `${id} scored ${b.post.toFixed(2)}/10 on the render (${change} the ${b.pre.toFixed(2)} prediction).`;
  }).join('\n');
  return { scorecard: post, audio, calibration: { recorded: true, books, report } };
}
