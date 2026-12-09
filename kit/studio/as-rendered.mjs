// A draft as the next render will see it, on copies: with the B-roll lane placed (that only goes into cut.json when a render
// starts), in the safe area of the size that is rendered, on the beat, and with the effects of the last pass. The storyboard, its
// pictures, the quick preview and the judge all start here, so they show what will be there.
// The server keeps what it needs beside the draft (build/storyboard/lane.json, ahead.json); every process reads it from there.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import { applyLane } from './broll-run.mjs';
const require = createRequire(import.meta.url), R = require('../rules.cjs'), X = require('../exports.cjs'), SA = require('../safe-areas/index.cjs'), PFR = require('../plan-fidelity/rendered.cjs'), json = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

export const laneFile = build => join(build, 'storyboard', 'lane.json'), aheadFile = build => join(build, 'storyboard', 'ahead.json');
function put(build, f, t, none) { if (!existsSync(join(build, 'cut.json')) || (existsSync(f) ? readFileSync(f, 'utf8') === t : none)) return; mkdirSync(join(build, 'storyboard'), { recursive: true }); writeFileSync(f, t); return true; }
// plan: kit/studio/broll-api.mjs plan(s, { dry: true }), or null for none. Written only when it changed
export const keepLane = (build, plan) => put(build, laneFile(build), JSON.stringify(plan ? { inserts: plan.inserts, skipped: plan.skipped } : null), !plan);
// size: the --export of the next render. effects: the plan of its last pass (kit/fx.cjs). safe: the app picked in this session, when one was (kit/safe-areas)
export const keepAhead = (build, { size, effects, safe }) => put(build, aheadFile(build), JSON.stringify({ size: size || null, effects: effects || [], ...(safe ? { safe } : {}) }));
export const ahead = build => json(aheadFile(build)) || { size: (json(join(build, 'cut.json')) || {}).export || null, effects: [] };
// cut and caps may be handed in (already read); they are changed in place
export function placeLane(build, cut, caps) { const plan = json(laneFile(build)); if (plan && cut) applyLane({ cut, caps, rplan: json(join(build, 'plan.json')), plan, build }); return { cut, caps }; }
export function asRendered(build) {
  const out = placeLane(build, json(join(build, 'cut.json')), existsSync(join(build, 'captions.js')) ? R.readCaptions(join(build, 'captions.js')) : null), A = ahead(build), size = X.parseList(A.size);
  if (out.caps && size.main) out.caps.exportFrame = X.frameOf(size.main); else if (out.caps && !(out.caps.exportFrame && !X.isReframed(out.caps.exportFrame.name))) delete out.caps.exportFrame;
  if (out.caps) SA.intoCaps(out.caps, out.cut, A.safe); // and in the frame of the app, as that render writes it
  if (out.caps && !out.caps.authoredPlan) PFR.endAtCut(out.caps, out.cut); // a title of a page or a B-roll shot ends at its cut, as the render has it (lap5c)
  return out;
}
