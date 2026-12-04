// "Save this style": the look of the video that is open, summed up, shown to the person, and kept only after their yes in
// the chat (the idea of a skill that writes style skills is from FireRed-OpenStoryline). It lives in Studio's memory as
// styles/<name>/: a summary in words, the settings that make it again, a few frames, and SKILL.md, so it is a skill of its own:
// when to use it and how to make it again. Styles made from a reel (kit/studio/reel-style.mjs) are kept the same way.
import { readFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as SLK from './stylelooks.mjs';
import { refsOf } from './beat-plan.mjs';
import { newest } from './render-review.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), WE = require('../word-edits.cjs'), SP = require('../spoken.cjs'), USE = require('../effect-use.cjs');
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
const tally = l => Object.entries(l.reduce((a, x) => { if (x) a[x] = (a[x] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).map(([k, n]) => (n > 1 ? `${k} (${n} times)` : k));

// the session's look as studio_set_selections fields
function settings(s) {
  const picks = Object.fromEntries(Object.entries(s.picks || {}).flatMap(([k, v]) => [...((v && v.allow) || []).map(id => [`${k}:${id}`, 'allow']), ...((v && v.deny) || []).map(id => [`${k}:${id}`, 'deny'])]));
  const pace = Object.fromEntries(['tighten', 'energy', 'punch', 'motion'].filter(k => (s.pace || {})[k] != null).map(k => [k, s.pace[k]]));
  return { pack: s.pack || null, ...(Object.keys(picks).length ? { picks } : {}), music: { ...(s.music.bed !== 'upload' ? { bed: s.music.bed } : {}), energy: s.music.energy }, sound: s.sound, pace, ...(s.fontRoles && Object.keys(s.fontRoles).length ? { fontRoles: s.fontRoles } : {}), ...Object.fromEntries(['keyWords', 'transitionsWhen', 'finishWhen', 'titles', 'boost'].filter(k => s[k]).map(k => [k, s[k]])) };
}
// the style of the open video: what it is made of, and the lines the person sees before anything is saved
export function summary(s) {
  if (!s.job) throw bad('name the job first'); const dir = join(C.ROOT, 'jobs', s.job), build = join(dir, 'build'), cut = read(join(build, 'cut.json')); if (!cut) throw bad('make a draft first: there is no style to save yet', 409);
  const caps = R.readCaptions(join(build, 'captions.js')), total = R.timeline(cut).total, words = SP.timeline(cut.segs, build), titles = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE), e = WE.read(dir) || WE.EMPTY(), col = C.confirmedColors(s.reference);
  const on = { colors: col ? { key: col.key, small: col.small } : null, fonts: Object.entries(s.fontRoles || {}).map(([k, f]) => `${k}: ${(R.fontFaces()[f] || {}).family || f}`), fontPairing: ((s.picks.font || {}).allow || [])[0] || null,
    density: `${Math.round(titles.length / total * 60)} big titles a minute`, pace: `${(total / cut.segs.length).toFixed(1)} s a shot, ${(words.length / total).toFixed(1)} words a second`,
    effects: tally([...e.titles.flatMap(t => [].concat(t.effect || [])), ...e.graphics.map(g => `graphic:${g.graphic}`), ...e.effects.map(f => `effect:${f.effect}`), ...titles.map(t => t.build && t.build !== 'word' ? `titleBuild:${t.build}` : null)]), transitions: tally(cut.segs.slice(1).map(x => x.transition || 'plain cut')), captions: caps.captionStyle || 'kinetic', music: s.music.bed, references: refsOf(s).map(r => r.ref) };
  const tell = [on.colors ? `Colors: key words ${on.colors.key}, the other words ${on.colors.small}.` : null, on.fonts.length ? `Fonts: ${on.fonts.join(', ')}.` : null, `Text: ${on.density}, ${on.captions} captions.`, `Pace: ${on.pace}.`, on.transitions.length ? `Cuts: ${on.transitions.slice(0, 4).join(', ')}.` : null, on.effects.length ? `What fires: ${on.effects.slice(0, 6).join(', ')}.` : null, on.references.length ? `It comes from ${on.references.join(' and ')}.` : null].filter(Boolean);
  return { on, settings: settings(s), tell };
}
// the catalog ids of what a style fires ("titleBuild:pile (3 times)")
export const idsOf = on => ((on || {}).effects || []).map(x => String(x).replace(/ \(\d+ times\)$/, ''));
const line = (t, n = 300) => String(t || '').replace(/—/g, ', ').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
// a style as a skill: what an agent reads to use it. guide: its effects with how to use each, [{ what, studio, use }]
export function skillOf(e, guide = []) {
  const g = guide.length ? guide.map(x => ({ id: x.studio, what: x.what, use: x.use, missing: x.status === 'missing' })) : idsOf(e.on).map(id => ({ id, what: id, use: USE.useOf(id) }));
  return [`---`, `name: style-${e.name}`, `description: "${line(`Make a video in the style ${e.title}. Use when ${e.when}`, 240).replace(/"/g, "'")}"`, `---`, `# ${line(e.title, 80)}`, '', ...e.summary.map(x => line(x)), '',
    '## Make it again', '', `1. \`studio_use_style { name: "${e.name}" }\`: its colors, fonts, pace, captions and sound.`, '2. `studio_plan_video`: the beats, in this style. What it fires comes first.', `3. \`density\`, sizes and cuts as the numbers above say. \`studio_judge\` measures them.`, '',
    ...(g.length ? ['## What fires', '', ...g.slice(0, 24).map(x => `- ${line(x.what, 160)}${x.id ? ` (\`${x.id}\`)` : ''}${x.missing ? '. Not possible yet: studio_build_tasks' : ''}${x.use ? `\n  - When: ${line(x.use.when)}\n  - Where: ${line(x.use.where)}\n  - Avoid: ${line(x.use.avoid)}` : ''}`), ''] : []), 'Pictures of it: sheet.jpg and the frames in this folder.', ''].join('\n');
}
// a: { name, message, when, tags }. Without message: the summary to show. With it: the person's yes, newer than the last summary
export function save(s, a) {
  const x = summary(s), name = MEM.slug(a.name || ''), seen = NOTES.read(s.job).style; if (!name) throw bad('name: a few words the person will know it by');
  if (a.message === undefined) { NOTES.setStyle(s.job, { name, at: Date.now() }); return { saved: false, name, showThem: x.tell, next: 'Show the person these points in plain words, and ask if you may keep it under this name. Their yes: call this again with message.' }; }
  if (!seen || seen.name !== name) throw bad('show the person the summary first (call this without message)', 409);
  const m = C.personSaid(s, a.message, seen.at, 'the summary'), files = {};
  const reel = newest(s), total = reel ? R.timeline(read(join(C.ROOT, 'jobs', s.job, 'build', 'cut.json'))).total : 0; if (reel) [0.1, 0.5, 0.9].forEach((f, i) => { const b = MEM.frame(join(C.ROOT, reel), total * f); if (b) files[`frame-${i + 1}.jpg`] = b; });
  // the reference's own look (colors, captions, framing) is kept as a style look, which a draft can use with no reference
  let look = s.styleLook || null; if (C.copiesStyle(s.reference) && SLK.refDir(s, C.ROOT)) { try { look = SLK.saveCurrent(s, C.ROOT, 'memory ' + name).name; } catch {} }
  const entry = { title: a.name, when: a.when || s.point || 'the person asks for this style', tags: a.tags || [], summary: x.tell, on: x.on, settings: { ...x.settings, ...(look ? { styleLook: look } : {}) }, from: { job: s.job, message: m.id } }; files['SKILL.md'] = skillOf({ ...entry, name });
  const e = MEM.put('styles', name, entry, files, { big: a.bigOk !== undefined && !!C.personSaid(s, a.bigOk) });
  NOTES.add(s.job, { kind: 'library', text: `Style saved: ${a.name}`, message: m.id }, { chat: s.chat }); return { saved: true, name: e.name, kept: x.tell };
}
// a saved style on this video: its settings, as one change the person can undo. Names that are gone since are left out and said
export function use(s, name) {
  const e = MEM.get('styles', MEM.slug(name)); if (!e) throw bad(`no saved style called ${name} (studio_memory_get kind styles)`, 404);
  const cat = C.catalog(), st = JSON.parse(JSON.stringify(MEM.onlySettings(e.settings))), gone = []; for (const k of Object.keys(st.picks || {})) if (!cat.items[k]) { gone.push(k); delete st.picks[k]; }
  if (st.pack && !cat.packs.some(p => p.name === st.pack)) { gone.push(st.pack); delete st.pack; } if (st.styleLook && !SLK.exists(st.styleLook)) { gone.push(st.styleLook); delete st.styleLook; }
  // its look takes the place of a reference in use, which would win over it; the planner takes what it fires (beat-plan.mjs)
  const { styleLook, ...rest } = st, r = C.applyPatch(s, { ...rest, from: 'agent' }); if (r.errs.length) throw bad(r.errs.join('; ')); if (styleLook) { const q = C.applyPatch(s, { useStyleLook: styleLook }); if (q.errs.length) throw bad(q.errs.join('; ')); r.log.push(...q.log); } s.myStyle = e.name; C.save(s);
  const skill = (e.files || []).find(f => /SKILL\.md$/.test(f)); if (s.job) NOTES.add(s.job, { kind: 'style', text: `Saved style in use: ${e.title}` }); return { style: e.title, changed: r.log, ...(gone.length ? { gone } : {}), effects: e.on.effects, ...(skill ? { read: skill } : {}), next: 'Read its skill file, plan the beats in this style (studio_plan_video), then draft.' };
}
