// Resolve presenter effects on the same timeline for the board and the final pass.
// In: Studio session, selections, renderer availability and saved choices.
// Out: word-anchored effects and the plan for the effects pass.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import WE from '../word-edits.cjs';
import SEC from '../sections.cjs';
import SP from '../spoken.cjs';
import { fxPlan, ROOT } from './core.mjs';
import { gated } from './editor-mode.mjs';

export function renderEffects(s, comp, ready, readChoices) {
  let fx = null;
  // effects pinned to a word (set_word_edits effects, the plan): where they are said, before the ones Studio spreads itself
  let pinned = [];
  try { pinned = WE.fxFor(join(ROOT,'jobs',s.job)); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!gated()) return {pinned,fx:pinned.length && ready ? {plan:{effects:pinned},skipped:[],unplaced:[]} : null}; // fxPlan's shape: the render route reads fx.unplaced
  if ((comp.effects.length || pinned.length) && ready) {
    // presenter effect timing from the builder plan (hook, key moments or the whole video)
    const when = Object.fromEntries(((s.videoPlan && s.videoPlan.presenter) || []).filter(x => x && String(x.id).startsWith('effect:')).map(x => [x.id.slice(7), x.when]));
    const ch = readChoices(s);
    // a draft from before sections: tag its beats from the cut as it is now (kit/sections.cjs), so Hook and Key moments work
    if (Object.values(when).some(w => w !== 'whole') && ch && Array.isArray(ch.beats) && ch.beats.some(b => !b.section)) {
      try { const b = join(ROOT, 'jobs', s.job, 'build'), cut = JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8'));
        const tags = SEC.tag(cut, SP.timeline(cut.segs, b)); if (tags.length === ch.beats.length) ch.beats.forEach((x, i) => { x.section = tags[i]; }); } catch (e) { console.error('sections: ' + e.message); }
    }
    fx = fxPlan(ch, comp.effects, when);
    if (pinned.length) fx.plan.effects = [...pinned, ...fx.plan.effects.filter(e => !pinned.some(p => p.start < e.end && e.start < p.end))].sort((a, b) => a.start - b.start);
  }
  return { fx, pinned };
}
