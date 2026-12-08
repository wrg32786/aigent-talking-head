// Selects the measured references for this plan and remembers the choice.
// In: job directory, Studio reference queue and spoken beats
// Out: saved ids, selection reasons and compact cards for the planner
import { mkdirSync, renameSync, writeFileSync } from 'fs';
import { basename, extname, join } from 'path';
import { closestEyes, eyeCard } from '../library/index.mjs';

export function selectEyes(state, beats) {
  const ref = state.reference || {};
  const queue = [...(ref.queue || [])].filter(q => !q.alone).sort((a,b)=>Number(b.id===ref.active)-Number(a.id===ref.active));
  const ids = q => [q.url, q.id, q.title, q.file && basename(q.file,extname(q.file))].filter(v=>typeof v==='string');
  const refs = ref.mode === 'off' ? [] : [...queue.flatMap(ids),...ids(ref)];
  return closestEyes({topics:state.point, text:beats.map(b=>b.said).join(' ')},{refs});
}

export function planEyes(dir, state, beats) {
  const found = selectEyes(state,beats);
  mkdirSync(dir,{recursive:true});
  const file = join(dir,'eye-refs.json');
  writeFileSync(file+'.'+process.pid+'.tmp',JSON.stringify({ids:found.map(r=>r.id), at:new Date().toISOString(), why:found.map(r=>({id:r.id,why:r.why}))},null,2));
  renameSync(file+'.'+process.pid+'.tmp',file);
  return {eyeRefs:found.map(r=>eyeCard(r.eye)), eyeGuidance:'Shape the plan from these: their type size, where the title sits against the head, the measured frequency of moves, the hook in the first 1.5 s.'};
}
