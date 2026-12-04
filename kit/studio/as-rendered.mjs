// A draft as the next render will see it, on copies: with the B-roll lane placed (that only goes into cut.json when a render
// starts), so the storyboard, its pictures, the quick preview and the judge all show the B-roll that will be there.
// The server keeps the lane's plan beside the draft (build/storyboard/lane.json); every process reads it from there.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import { applyLane } from './broll-run.mjs';
const R = createRequire(import.meta.url)('../rules.cjs'), json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

export const laneFile = build => join(build, 'storyboard', 'lane.json');
// plan: kit/studio/broll-api.mjs plan(s, { dry: true }), or null for none. Written only when it changed
export function keepLane(build, plan) {
  const t = JSON.stringify(plan ? { inserts: plan.inserts, skipped: plan.skipped } : null), f = laneFile(build); if (!existsSync(join(build, 'cut.json')) || (existsSync(f) ? readFileSync(f, 'utf8') === t : !plan)) return;
  mkdirSync(join(build, 'storyboard'), { recursive: true }); writeFileSync(f, t);
}
// cut and caps may be handed in (already read); they are changed in place
export function placeLane(build, cut, caps) { const plan = json(laneFile(build)); if (plan && cut) applyLane({ cut, caps, rplan: json(join(build, 'plan.json')), plan, build }); return { cut, caps }; }
export const asRendered = build => placeLane(build, json(join(build, 'cut.json')), existsSync(join(build, 'captions.js')) ? R.readCaptions(join(build, 'captions.js')) : null);
