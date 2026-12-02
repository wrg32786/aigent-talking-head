// What an energy (calm, standard, punchy) stands for in the settings a draft reads, set just before the draft on
// fields you have not set yourself. The numbers are kit/brain.json "energy": how tight the pauses are cut, the music
// energy and the sound effect cap. Nothing happens unless you picked an energy on Edit or the B-roll brain is on
// (on by default since v2.0, settings.mjs brainOn), and never in repo mode, which keeps its own pace.
//   brainDefaults(s)   fills the state in place and returns it
//   checkDraft(job)    the brain's plan check rows at the end of a draft (kit/plan-check.mjs autoRun)
import { createRequire } from 'module';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { autoRun } from '../plan-check.mjs';
import { brainOn } from './settings.mjs';
import { pickedType } from './brain-type.mjs';

const CFG = createRequire(import.meta.url)('../brain.json');
const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
export const ENERGIES = Object.keys(CFG.energy);
const FACTORY = { 'pace.tighten': null, 'music.energy': 'auto', 'sound.cap': 'on' };

// what the energy filled (brainSet) is not your look: in look, those values go back to the factory ones
export function dropFilled(look, set) {
  for (const [id, v] of Object.entries(set || {})) { const [g, k] = id.split('.'); if (look[g] && look[g][k] === v) look[g][k] = FACTORY[id]; }
  return look;
}

export function brainDefaults(s) {
  const picked = ENERGIES.includes(s.pace && s.pace.energy), rc = (s.videoPlan && s.videoPlan.content) || {};
  if (rc.repoFeature && (rc.repos || []).length) return s;
  if (!picked && !brainOn(s)) {
    // back to Auto: what Energy filled and you left alone goes back to the factory value; what is yours stays yours
    const yours = {};
    for (const [id, v] of Object.entries(s.brainSet || {})) { const [group, key] = id.split('.'), o = s[group]; if (v === 'yours') yours[id] = v; else if (o && o[key] === v) o[key] = FACTORY[id]; }
    if (Object.keys(yours).length) s.brainSet = yours; else delete s.brainSet;
    return s;
  }
  const E = CFG.energy[picked ? s.pace.energy : (CFG.types[pickedType(s)] || {}).energy || 'standard'];
  const want = { 'pace.tighten': E.tighten, 'music.energy': E.musicEnergy, 'sound.cap': E.sfxCap }, was = s.brainSet || {}, now = {};
  for (const [id, v] of Object.entries(want)) {
    const [group, key] = id.split('.'), o = s[group]; if (!o) continue;
    // yours: a value that is not the factory one, or one you changed after we filled it (back to the factory value
    // too). It is never overwritten, and 'yours' is remembered so no later draft takes it back.
    // shortcut: a value you picked that equals ours counts as ours, so a later energy change moves it; track real touches in the state patch if that ever matters
    if (id in was ? o[key] !== was[id] : o[key] !== FACTORY[id]) { if (id in was) now[id] = 'yours'; continue; }
    if (id === 'pace.tighten' && o[key] === null && (s.output || {}).goal === 'ad') continue; // an ad with no pacing chosen stays Very tight (server.mjs pacingFor)
    o[key] = v; now[id] = v;
  }
  s.brainSet = now;
  return s;
}

export const checkDraft = job => autoRun(join(ROOT, 'jobs', job, 'build'));
