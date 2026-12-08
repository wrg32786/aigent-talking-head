// Check the inputs and resources for the requested Studio export before starting its render.
// In: the open session, whether the master reel will be drawn, and the selected mask fallback.
// Out: the mask estimate for the render notice, or a refusal with the missing tools or memory choices.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import MC from '../memcheck.cjs';
import { ROOT, effortOf } from './core.mjs';

export function renderPreflight(s, master, choice, needFor) {
  let memory;
  if (master) {
    const build = s.job && join(ROOT, 'jobs', s.job, 'build');
    if (!build || !existsSync(join(build, 'cut.json'))) throw Object.assign(new Error('make a draft first'), { code: 400 });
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
