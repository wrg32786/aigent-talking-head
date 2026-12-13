// Check the inputs and resources for the requested Studio export before starting its render.
// In: the open session, whether to draw the master, the mask fallback and the Studio checks.
// Out: the mask estimate, or a refusal with the review findings, missing tools or memory choices.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import MC from '../memcheck.cjs';
import { ROOT, effortOf } from './core.mjs';
import { gated } from './editor-mode.mjs';
import { requireBooks } from '../book-gates/studio.mjs';

export function renderPreflight(s, master, choice, { needFor, checkTranscript, syncLane, laneGone = () => [] }) {
  let memory;
  if (master) {
    const build = s.job && join(ROOT, 'jobs', s.job, 'build');
    if (!build || !existsSync(join(build, 'cut.json'))) throw Object.assign(new Error('make a draft first'), { code: 400 });
    const gone = laneGone(s); // a B-roll clip whose file is gone would be left out without a word (kit/studio/broll-run.mjs goneClips)
    if (gone.length) throw Object.assign(new Error(gone.join(' ')), { code: 409, gone });
    if (gated()) {
      checkTranscript(s, { render: true });
      syncLane(s);
      requireBooks(s.job);
    }
    const { mask } = effortOf(s);
    memory = MC.renderCheck(build, mask ? { model: mask } : {});
    if (memory.needed && !memory.ok && !['front', 'light', 'anyway'].includes(choice)) {
      throw Object.assign(new Error(memory.message), { code: 409, memory });
    }
  }
  const miss = needFor('render');
  if (miss) throw Object.assign(new Error(miss.error), { code: 400, fix: miss.fix, setup: true });
  return memory;
}
