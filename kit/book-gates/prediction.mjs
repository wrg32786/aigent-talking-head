// Calibrates the editor's pre-render score and freezes its inputs in the build that produced the MP4.
// In: the same artifact, compiled books and options accepted by scoreCard.
// Out: calibrated pre scorecard and a versioned prediction in Studio's render snapshot.
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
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

export function scorePre(artifact, books = parser.load(), opts = {}) {
  if (artifact.stage !== 'pre') throw new Error('A prediction needs a pre-render artifact.');
  const { scoreCard = require('./score.cjs').scoreCard, historyDir = stateDir(), ...options } = opts;
  const adjust = options.adjust ?? calibration.adjuster(historyDir);
  const pre = scoreCard(artifact, books, { ...options, adjust });
  const build = join(jobs, artifact.job, 'build');
  if (existsSync(join(build, 'cut.json'))) {
    const file = join(build, predictionFile);
    const bytes = JSON.stringify({ schema: 1, job: artifact.job, books, pre, plan: artifact.plan, refs: artifact.refs });
    if (!existsSync(file) || readFileSync(file, 'utf8') !== bytes) {
      const tmp = file + '.' + randomUUID() + '.tmp';
      writeFileSync(tmp, bytes);
      renameSync(tmp, file);
    }
  }
  return pre;
}
