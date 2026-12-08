// Calibrates the editor's pre-render score and freezes its inputs in the build that produced the MP4.
// In: the same artifact, compiled books and options accepted by scoreCard.
// Out: calibrated pre scorecard and a versioned prediction in Studio's render snapshot.
import { renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import calibration from './calibration.cjs';
import parser from './parser.cjs';

const require = createRequire(import.meta.url);
// Studio loads this hook while importing its core. Keep the hook independent of that module graph.
const jobs = fileURLToPath(new URL('../../jobs/', import.meta.url));
const stateDir = () => resolve(process.env.STUDIO_DIR || join(jobs, '.studio'));
export const predictionFile = 'book-prediction.json';

// Final preflight runs synchronously in its own CLI process. A storyboard read in
// Studio can score a later edit while that render is drawing, but cannot archive it.
let capture;
export function freezeForRender(job, check) {
  let snapshot;
  const previous = capture;
  capture = data => { if (data.job === job) snapshot = data; };
  try { check(job); } finally { capture = previous; }
  if (snapshot) {
    const file = join(jobs, job, 'build', predictionFile), tmp = file + '.' + randomUUID() + '.tmp';
    writeFileSync(tmp, JSON.stringify(snapshot));
    renameSync(tmp, file);
  }
}

export function scorePre(artifact, books = parser.load(), opts = {}) {
  if (artifact.stage !== 'pre') throw new Error('A prediction needs a pre-render artifact.');
  const { scoreCard = require('./score.cjs').scoreCard, historyDir = stateDir(), ...options } = opts;
  const adjust = options.adjust ?? calibration.adjuster(historyDir);
  const pre = scoreCard(artifact, books, { ...options, adjust });
  capture?.({ schema: 1, job: artifact.job, books, pre, plan: artifact.plan, refs: artifact.refs });
  return pre;
}
