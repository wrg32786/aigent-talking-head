// Record successful research calls for the open video and check the editor's declared sources.
// In: job directory, tool call and current reference ids.
// Out: consultation history and missing research.
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import marks from '../brand-marks/index.cjs';
import { effectIds } from './editor-library.mjs';
import { compositionNames, creditProblem, iconNames, referenceId } from './decision-credit.mjs';
import { join } from 'node:path';

const file = dir => join(dir,'storyboard','consulted.jsonl');
export function record(dir, tool, a, result, active) {
  let kind, item, references, seen, total;
  if (tool === 'studio_read_skill' && !result.text?.trim()) return;
  if (tool === 'studio_read_skill' || tool === 'studio_memory_get' && result.skill) {
    kind = 'skill'; item = result.id || result.file || a.name;
  } else if (tool === 'studio_effect_index' || tool === 'studio_effect_catalog' && !a.kind && !a.moment && !a.ids) {
    kind = 'effects'; item = a.q || 'full catalog';
    if (!a.q) { seen = result.items?.length || 0; total = result.total; }
  } else if (tool === 'studio_get_effect') { kind = 'effect'; item = a.id;
  } else if (tool === 'find_icon') { kind = 'icons'; item = a.q || (a.names || []).join(', ');
  } else if (tool === 'hyperframes_check' && result.stills?.files?.length) { kind = 'hyperframes'; item = a.name;
  } else if (tool === 'find_reference_recipes') {
    references = a.id ? [String(a.id)] : (result.results || []).map(r => String(r.id));
    kind = 'recipes'; item = a.id || a.text || [].concat(a.topics || a.style || 'reference library').join(', ');
  } else if (['studio_get_reference_teardown','studio_get_effect_inventory','studio_reference_frames','studio_reference_timeline','studio_reference_hints','studio_reference_transitions'].includes(tool)) {
    if (tool === 'studio_get_reference_teardown' && !result.teardown?.extracted || tool === 'studio_get_effect_inventory' && (!a.ref || !result.references?.length)) return;
    kind = 'reference'; item = String(result.teardown?.id ?? a.ref ?? a.id ?? active ?? 'active');
  } else return;
  mkdirSync(join(dir,'storyboard'),{recursive:true});
  appendFileSync(file(dir),JSON.stringify({at:Date.now(),kind,tool,item,references,offset:a.offset || 0,seen,total,...(tool === 'studio_get_reference_teardown' && result.titleLayout ? {titleLayout:true,layoutOffset:result.titleLayout.offset,layoutNext:result.titleLayout.next} : {})})+'\n');
}
export function consultation(dir, plan, references = []) {
  let trail = [];
  try { trail = readFileSync(file(dir),'utf8').trim().split('\n').filter(Boolean).map(JSON.parse); }
  catch (e) { if (e.code !== 'ENOENT') throw e; }
  const missing = [];
  if (!plan?.authored) missing.push('Write the storyboard with studio_plan_video.');
  const pages = trail.filter(r => r.kind === 'effects' && r.item === 'full catalog');
  if (!trail.some(r => r.kind === 'effects')) missing.push('Search the full effects library with studio_effect_index.');
  else if (!pages.some(r => r.total)) missing.push('Page through the whole effects library: studio_effect_index with no q from offset 0 until next is null.');
  else {
    // Will wants the whole library looked through every video: every unfiltered page from 0 to total must have been read.
    // A full pass of the library as it was then still counts after new effects merge: a later look at its first page
    // must not reopen an approved board (take 3A 12-14: 483 read, then one page at 487, and the render was refused).
    const totals = pages.map(r => r.total || 0).filter(Boolean), total = Math.max(...totals), read = new Set();
    for (const r of pages) for (let i = r.offset; i < r.offset + (r.seen || 0); i++) read.add(i);
    let next = 0; while (read.has(next)) next++;
    if (next < Math.min(...totals)) missing.push('Page through the whole effects library: studio_effect_index with no q and offset '+next+' (you have seen '+read.size+' of '+total+').');
  }
  if (plan?.authored && !plan.skills?.length) missing.push('List the relevant skill ids in studio_plan_video.skills.');
  if (!trail.some(r => r.kind === 'skill')) missing.push('Read a relevant editing skill with studio_read_skill.');
  const skills = new Set(plan?.skills || []);
  const citedRefs = new Set();
  const effects = plan?.beats?.length && effectIds();
  for (const b of plan?.beats || []) {
    for (const pick of [b,...(b.fires || []),...(b.placements || [])]) {
      const problem = creditProblem(pick,effects);
      if (problem) missing.push('Beat '+b.n+' ('+(pick.id || 'beat')+'): '+problem+'.');
      if (pick.skill) skills.add(pick.skill);
      const ref = referenceId(pick.source);
      if (ref) citedRefs.add(ref);
    }
  }
  if (plan?.authored && plan.beats.some(b => b.fires?.length || b.broll || b.placements?.length) && skills.size &&
      [...skills].every(id => /^skills\/aigent-studio\/(SKILL|CHAT-FIRST|SKILL-INDEX)\.md$/.test(id))) {
    missing.push('Consult the craft skill(s) relevant to your picks and include their ids in the plan.');
  }
  for (const skill of skills) {
    if (!trail.some(r => r.kind === 'skill' && r.item === skill)) missing.push('Read '+skill+' with studio_read_skill.');
  }
  for (const ref of citedRefs) {
    if (!trail.some(r => r.kind === 'reference' && r.item === ref || r.kind === 'recipes' && r.references?.includes(ref))) missing.push('Consult cited reference '+ref+' with studio_get_reference_teardown or find_reference_recipes.');
  }
  if (!references.length && !trail.some(r => ['recipes','reference'].includes(r.kind))) missing.push('Search the reference library for this brief with find_reference_recipes.');
  for (const ref of references) if (!trail.some(r => r.kind === 'reference' && r.item === String(ref))) missing.push('Read reference '+ref+' with studio_get_reference_teardown.');
  const nudges = [];
  if (plan?.beats?.some(b => b.fires?.some(f => f.id === 'titleLayer:behind' || f.fields?.layer === 'behind')))
    nudges.push('Inspect the behind-title event’s sampled word shares and estimated body parts before settling its placement.');
  if (plan?.beats?.some(b => b.fires?.some(f => /^(entrance|effect|transition):/.test(f.id))) &&
      !trail.some(r => r.item === 'preview:motion'))
    nudges.push('Play the labelled motion previews to check the entrances, effects and transitions.');
  if (plan?.beats?.some(b => marks.mentioned(b.said || '').length || [...(b.placements || []),...(b.fires || [])].some(f => /brand|logo|app-label|mark-in-relief/i.test([f.id,f.kind,f.logo,f.brand,f.fields?.scene,f.scene].join(' ')))) &&
      !trail.some(r => String(r.item).startsWith('brand-mark:')))
    nudges.push('Check the owner mark and compare the raised tile, extruded, glass and badge brushes at the intended size.');
  if (plan?.beats?.some(b => [...(b.placements || []),...(b.fires || [])].some(p => iconNames(p.source))) && !trail.some(r => r.kind === 'icons'))
    nudges.push('Search the Lucide icons with find_icon and compare candidates on a sheet before settling on one.');
  const compositions = [...new Set((plan?.beats || []).flatMap(b => [...(b.placements || []),...(b.fires || [])].flatMap(p => compositionNames(p.source) || [])))];
  for (const name of compositions.filter(name => !trail.some(r => r.kind === 'hyperframes' && r.item === name)))
    nudges.push('Look at stills of the HyperFrames composition '+name+' (hyperframes_check with at) before settling on it.');
  const captures = join(dir,'assets','pages');
  let entries = [];
  try { entries = readdirSync(captures); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const latest = new Map();
  for (const entry of entries.filter(f => f.endsWith('.json'))) {
    let page;
    try { page = JSON.parse(readFileSync(join(captures,entry),'utf8')); } catch { continue; }
    if (page.source && (!latest.has(page.source) || page.fetched >= latest.get(page.source).fetched)) latest.set(page.source,page);
  }
  if (latest.size || plan?.beats?.some(b => b.placements?.some(p => /^page:/.test(p.source))))
    nudges.push('If a web page illustrates an offer, check that the price, terms and included items are readable at the placement size.');
  for (const page of latest.values()) if (page.warning) nudges.push(page.warning);
  if (plan?.beats?.some(b => b.fires?.some(f => /^title/.test(f.id))) &&
      !trail.some(r => /script-accent|cursive/i.test(r.item)))
    nudges.push('Compare the reference’s script-accent runs or title sheets with the script-accent faces in studio_effect_index. Choose whether one word needs that contrast.');
  const typeSkill = /^(video-ai-skills\/(designing-with-type|typography-principle|graphic-design-bible|visual-design|motion-design-toolkit)\/|kit\/type-sense\/|kit\/studio\/ref-(clusters|titles)\.mjs$)/;
  if (!trail.some(r => r.kind === 'skill' && typeSkill.test(r.item))) nudges.push('Read a type or layout skill with studio_read_skill before presenting the board.');
  for (const ref of references) {
    const pages = new Map(trail.filter(r => r.item === String(ref) && r.titleLayout)
      .map(r => [r.layoutOffset || 0,r.layoutNext ?? null]));
    let offset = 0;
    while (pages.has(offset) && pages.get(offset) > offset) offset = pages.get(offset);
    if (!pages.has(offset)) nudges.push('Read the title and cluster layout of reference '+ref+
      ' with studio_get_reference_teardown'+(offset ? ' at layoutOffset '+offset : '')+'.');
  }
  return {trail,missing,nudges};
}
