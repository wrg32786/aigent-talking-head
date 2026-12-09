// The MCP tools of an editor that learns (kit/mcp.mjs spreads them into its list): what Studio remembers, the plan before a
// draft, the notes of the open video, the sign-offs given in the chat, the look back at a render, and the report of a run.
import { creditFields, creditKeys, placementKinds } from './decision-credit.mjs';
import { gated } from './editor-mode.mjs';
import { existsSync, mkdirSync, readFileSync, statSync } from 'fs';
import { join, relative, resolve, sep } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import { kitPicture } from './channel.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import {reviewJob} from '../book-gates/studio.mjs';
import BookReport from '../book-gates/score-report.cjs';
import * as RFX from './ref-effects.mjs';
import * as BP from './board-preview.mjs';
import * as RR from './render-review.mjs';
import * as JUDGE from './judge.mjs';
import * as QR from './quick-render.mjs';
import * as TASKS from './build-tasks.mjs';
import * as RSTYLE from './reel-style.mjs';
import * as STYLE from './style-memory.mjs';
import { report } from './run-report.mjs';
import * as PF from './preview-fails.mjs';
import * as KEPT from './picked-kept.mjs';
import { builtIn } from '../effect-skills.mjs';
import * as GA from './grade-ask.mjs';

const require = createRequire(import.meta.url), VS = require('../video-skills.cjs'), SS = require('../script-sense/index.cjs'), WE = require('../word-edits.cjs'), SP = require('../spoken.cjs'), PINS = require('../card-pins.cjs'), SCN = require('../scenes.cjs'), ME = require('../motion/engine.cjs'), USE = require('../effect-use.cjs');
const obj = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}), additionalProperties: false }), str = description => ({ type: 'string', description }), tags = { type: 'array', items: { type: 'string' } };
const needJob = s => { if (!s.job || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(s.job)) throw new Error('name the job first (lowercase letters, numbers and dashes)'); return join(C.ROOT, 'jobs', s.job); };
export const USE_SCHEMA = { type: 'object', description: 'when and where to use it', properties: { moments: { type: 'array', minItems: 1, items: { type: 'string', enum: Object.keys(USE.MOMENTS) } }, when: str('the kind of line it belongs on'), where: str('where it sits against the head, shoulders, safe area and caption band'), pairs: str('what goes well with it'), avoid: str('what it clashes with, how often is too often, the footage it fails on'), example: str('one line that is said, and what happens on which word') }, required: ['moments', ...USE.FIELDS], additionalProperties: false };

// word edits into the open video: every phrase must be said in this cut, and a card the person locked is theirs.
// early: before the first draft there is no cut yet, so they wait for it
export function placeOnWords(s, edits, { replace = false, early = false, theySaid, changed = [] } = {}) {
  const dir = needJob(s), build = join(dir, 'build'), cut = existsSync(join(build, 'cut.json'));
  if (!cut && !early) throw new Error('make a draft first: there is no cut to find the words in yet');
  if (s.task && s.task.status === 'running') throw new Error('wait for the draft or render to finish first');
  const v = WE.validate(edits); if (v.errs.length) throw new Error(v.errs.join('; ')); const old = WE.read(dir);
  // a title keeps what its line does (kit/script-sense guard, lap1): the line's hero stays the big word, a list stays a list, words round the head have company.
  // changed: what was changed and why, said back to the agent
  { const P = (() => { try { return NOTES.read(s.job).plan; } catch { return null; } })(), L = ((P || {}).beats || []).filter(b => b.sense).map(b => ({ said: b.said, class: b.sense.class, hero: b.sense.hero, kind: b.sense.kind }));
    if (gated() && L.length) { const g = SS.guard(v.edits.titles, L), ok = !WE.validate({ ...v.edits, titles: g.titles }).errs.length; if (ok) { v.edits.titles = g.titles; changed.push(...g.notes); } } }
  for (const t of v.edits.titles) if (t.asked != null) C.personSaid(s, t.asked, 0, 'this title'); // a title outside the plan is theirs to ask for (kit/planned-titles.cjs)
  if (cut) {
    const words = SP.timeline(JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')).segs, build);
    for (const e of WE.KINDS.flatMap(k => v.edits[k])) { const w = WE.find(words, e.say, e.nth || 1); if (!w) throw new Error(`"${e.say}"${e.nth > 1 ? ` (time ${e.nth})` : ''} is not said in this cut. Read get_spoken_words.`); PINS.guardRange(dir, w.start, w.end, 'titles and cuts'); }
    if (replace && old) for (const e of WE.KINDS.flatMap(k => old[k])) { const w = WE.find(words, e.say, e.nth || 1); if (w) PINS.guardRange(dir, w.start, w.end, 'titles and cuts (the saved ones there would be dropped)'); }
  }
  const next = replace ? v.edits : WE.merge(old, v.edits); if (gated()) KEPT.guard(s, old, next, theySaid); // what they picked is not taken out behind their back
  if (gated() && cut) GA.guardMood(next, ...GA.cutWords(build)); // a darker picture is the grade (set_grade), never a mood effect over the whole video (lap5f)
  mkdirSync(dir, { recursive: true }); return WE.write(dir, next);
}
// the picture of a saved effect: the one given, else the scene itself, else the newest storyboard frame
async function pictureOf(s, a) {
  if (a.preview && a.preview.file) {
    // only a picture a tool made in the kit, as for a chat picture; the tools give full paths. shortcut: a preview_scene sheet under a STUDIO_DIR outside the kit is refused, allow C.stateDir() too if Studio runs that way
    const f = relative(C.ROOT, resolve(C.ROOT, String(a.preview.file))).split(sep).join('/'); if (!kitPicture(f)) throw new Error(`preview.file: a picture a tool gave you in this kit (get_storyboard_previews, preview_scene), not ${a.preview.file}`);
    const b = MEM.frame(join(C.ROOT, f), a.preview.t || 0); if (!b) throw new Error(`no picture could be read from ${a.preview.file}`); return b; }
  const sc = a.make && typeof a.make.scene === 'string' ? SCN.get(a.make.scene) : null;
  if (sc) { const f = SCN.stillPath(sc.id); if (!existsSync(f)) try { await (await import('./broll-make.mjs')).sceneStill(SCN.page(sc), { w: sc.box.w * 1080, h: sc.box.h * 1920, seconds: sc.seconds, file: f }); } catch {} return MEM.frame(f); }
  const p = s.job && BP.saved(join(C.ROOT, 'jobs', s.job, 'build')); return p && p.shots.length ? MEM.frame(p.shots[0].file) : null;
}

// the judge on the video that shows this draft: the render when it does, else a quick render, made first when the draft changed
// the quick preview of the draft as it is now: made when it is not there. Returns null when it is, or what to say while it is still being made
async function quickNow(a, { studioPost, studioGet }, tool) {
  if (QR.isFresh(C.load().job)) return null;
  await studioPost(a, '/api/quick', {}); let t; for (let i = 0; i < 90; i++) { await new Promise(r => setTimeout(r, 3000)); t = await studioGet(a, '/api/task/log'); if (t.status !== 'running') break; }
  if (t.status === 'running') return { running: true, next: `The quick preview is still being made. Call ${tool} again in a minute.` }; return t.status === 'done' ? null : PF.stopped(C.load(), t.why || t.status); // the first time it throws; after that the storyboard is shown as it is
}
// every frame of a card or a stretch of it, as sheets to Read, with what the text check says about it
async function watchNow(a, io) {
  const s = C.load(); needJob(s); const w = await quickNow(a, io, 'studio_watch'); if (w) return w; let from = a.from, to = a.to;
  if (a.card != null) { const b = await io.studioGet(a, '/api/storyboard'), c = (b.cards || []).find(x => x.n === a.card); if (!c) throw new Error(`no card ${a.card}`); from = from ?? c.start; to = to ?? c.end; }
  return QR.watch(s.job, from, to);
}
async function judgeNow(a, { studioPost, studioGet }) {
  const s = C.load(), build = join(needJob(s), 'build'), reel = RR.newest(s), m = f => { try { return statSync(f).mtimeMs; } catch { return 0; } };
  const on = a.on || (reel && m(join(C.ROOT, reel)) > m(join(build, 'captions.js')) - 60e3 && m(join(C.ROOT, reel)) > m(join(needJob(s), 'word-edits.json')) ? 'render' : 'quick');
  if (on === 'quick') { const w = await quickNow(a, { studioPost, studioGet }, 'studio_judge'); if (w) return w; }
  const v = JUDGE.subject(C.load(), on), file = v.file.slice(C.ROOT.length + 1).split('\\').join('/'); const measured = JUDGE.labelOf(s, file) ? JUDGE.saved(s, v.name) : await JUDGE.judge(C.load(), { on });
  const review = on === 'quick' ? reviewJob(s.job,{judgeResult:measured}) : RR.reviewOf(s,file);
  const scorecard = review?.card ?? review?.scorecard;
  if (!scorecard) return JUDGE.forAgent(measured);
  const bookReview = BookReport.describe(scorecard);
  const checks = [...measured.checks,{id:'book scorecard',ok:scorecard.pass,ours:bookReview}];
  return {...JUDGE.forAgent({...measured,checks,open:checks.filter(c => c.ok === false).length,
    verdict:scorecard.pass ? measured.verdict : 'fail'}),scorecard,bookReview};
}

export const tools = ({ seen, agentName, studioPost, studioGet }) => [
  { name: 'studio_memory_index', description: 'What Studio remembers for this person from earlier videos, one line per entry: lessons, saved styles, references, effects you built before, the built-in effect skills, and the editing skills from books (video-ai-skills/, every folder there). Read it at the start of EVERY video, before you plan anything. Then load only what fits with studio_memory_get.',
    inputSchema: obj({}), direct: () => { seen(); return MEM.index(); } },
  { name: 'studio_memory_get', description: 'Load entries of the memory in full: by name, by kind (lessons, styles, references, effects), by tags or by words (q). A reference comes with every text it shows on screen and when (text.json), its effects, a labelled contact sheet and up to 6 frames: Read the files. A built-in effect name returns its skill: when, where, what it goes with, what to avoid and the call that places it. The name of an editing skill from a book returns its SKILL.md, and files lists its other files to Read. At most 12 entries a call.',
    inputSchema: obj({ name: str('the name in the index'), kind: { type: 'string', enum: MEM.KINDS }, tags, q: str('plain words') }),
    direct: a => { seen(); const b = a.name && builtIn().find(x => x.name === a.name); if (b) return { skill: readFileSync(join(C.ROOT, 'skills', 'aigent-studio', 'effects', b.name + '.md'), 'utf8') }; const v = a.name && VS.get(a.name); if (v) return { skill: v.skill, file: v.file, files: v.files }; const l = MEM.find(a); if (!l.length) throw new Error('Nothing in the memory fits that. studio_memory_index lists what there is.'); return { entries: l }; } },
  { name: 'studio_memory_lesson', description: 'Keep a lesson for every later video: after each render, and each time the person pushes back ("too much text", "that cut is ugly"). lesson says what to do next time, in plain words that hold for other videos too. The same point again is merged into the lesson that is there (it counts up), so do not hold back. tags: what it is about (hook, titles, cta, pace, b-roll, music, colors ...). what: what happened this time.',
    inputSchema: obj({ lesson: str('what to do next time'), tags: { ...tags, minItems: 1 }, when: str('when it matters, e.g. "the closing title"'), what: str('what happened this time') }, ['lesson', 'tags']),
    direct: a => { seen(); const s = C.load(), r = MEM.lesson({ ...a, job: s.job }); return { merged: r.merged, lesson: r.entry.name, says: r.entry.title, count: r.entry.count }; } },
  { name: 'studio_save_to_library', description: 'Save what you built so every later video can use it: each new effect, graphic, title treatment, transition or technique, right after it works. Check the library first (studio_memory_get kind effects): the same thing again updates it. type: title, graphic, effect, transition or technique. make says how to make it again, with one or more of: title, graphic, effect, cut, shade (the same fields as set_word_edits, without say), scene (the id studio_make_scene returned), motion ({ html, css, anim } of a build_scene scene), selections (studio_set_selections fields) or steps (plain words). use: when and where it fits; it is refused without all of it. from: { ref, id, t }: the reference, the id in its effect list and the second you saw it; then that list says Studio has it from now on. preview: { file, t }: a picture of it (get_storyboard_previews, preview_scene); left out, Studio takes one. It shows in studio_effect_catalog as learned:<name>.',
    inputSchema: obj({ name: str('a few words'), what: str('what it looks like, so someone who has not seen it could draw it'), type: { type: 'string', enum: MEM.TYPES }, make: { type: 'object' }, use: USE_SCHEMA, from: obj({ ref: { type: ['number', 'string'] }, id: { type: 'string' }, t: { type: 'number' } }), tags, preview: obj({ file: { type: 'string' }, t: { type: 'number' } }, ['file']), bigOk: { type: 'number', description: 'only when Studio said it is too big: the id of the chat message where the person said yes' } }, ['name', 'what', 'type', 'make', 'use']),
    direct: async a => { seen(); const s = C.load(); let from = null; if (a.from) { let t = null; try { t = RFX.target(s, a.from.ref); } catch {} from = { ref: t ? t.key : a.from.ref || null, id: a.from.id || null, t: a.from.t ?? null, title: t ? t.title : null }; }
      if (a.bigOk !== undefined) C.personSaid(s, a.bigOk);
      const old = MEM.learnedBy(MEM.slug(a.name)), e = MEM.saveEffect({ ...a, from, job: s.job, by: agentName(), preview: await pictureOf(s, a) }, { big: a.bigOk !== undefined }), now = RFX.nowBuilt(e), closed = TASKS.done([...now, ...(from && from.ref && from.id ? [{ ref: from.ref, id: from.id }] : [])], MEM.id(e));
      if (s.job) NOTES.add(s.job, { kind: 'library', text: `${old ? 'Updated' : 'Saved'} for later videos: ${e.title}` }); return { saved: MEM.id(e), updated: !!old, picture: e.files.find(f => /preview\.jpg$/.test(f)) || null, ...(now.length ? { nowHas: now } : {}), ...(closed.length ? { tasksDone: closed } : {}) }; } },
  { name: 'studio_use_library_item', description: 'Put something you built before on the words of this video, with its saved parameters. name: learned:<name> from studio_effect_catalog, or its name in the memory. say: the words it lands on, as they are said (nth: 2 for the second time); it works before the first draft too. Change it for this time with text, seconds, layer, color, shadow or edge. One made as a motion scene takes track, start and end instead. One that is settings is applied as it is, and steps come back for you to follow. Draft again to see it.',
    inputSchema: obj({ name: { type: 'string' }, say: { type: 'string' }, nth: { type: 'number' }, text: { type: 'string' }, seconds: { type: 'number' }, layer: { type: 'string', enum: ['front', 'behind'] }, color: { type: 'string' }, shadow: { type: 'string', enum: WE.SHADOWS }, edge: { type: 'string', enum: ['start', 'end'] }, track: { type: 'string' }, start: {}, end: {} }, ['name']),
    direct: a => { seen(); const s = C.load(), e = MEM.learnedBy(a.name); if (!e) throw new Error(`no saved effect ${a.name} (studio_memory_get kind effects)`); const dir = needJob(s), m = e.make, out = { used: MEM.id(e), what: e.what, use: e.use };
      if (m.motion) { if (!a.track || a.start == null || a.end == null) throw new Error('this one is a motion scene: give track, start and end'); PINS.guardMotion(dir, a.track, 'add to it'); const r = ME.upsertScene(a.track, { id: e.name, ...m.motion, start: a.start, end: a.end }); out.scene = { track: r.track.name, id: e.name }; }
      else { const E = MEM.editsOf(e, a); if (WE.KINDS.some(k => E[k]?.length)) { if (!a.say) throw new Error('say: the words it lands on, as they are said'); placeOnWords(s, E, { early: true }); out.on = a.say; } }
      if (m.selections) { const r = C.applyPatch(s, { ...MEM.onlySettings(m.selections), from: 'agent' }); if (r.errs.length) throw new Error(r.errs.join('; ')); C.save(s); out.changed = r.log; } if (m.steps) out.steps = m.steps;
      MEM.usedIn(e.name, s.job); NOTES.add(s.job, { kind: 'library', text: `Reused: ${e.title}${a.say ? ` on "${a.say}"` : ''}` }); return { ...out, next: 'draft again to see it' }; } },
  { name: 'studio_create_style', description: 'Make a style from a reel ("make a style from this", a link they want as a style): Studio reads every frame and keeps its fonts, colors, how much text, pace, cuts, effects and a contact sheet under My styles. It never touches the open video. Start with url and name; it takes a few minutes (studio_get_reference_teardown). Then call it with ref (the reference id) and the same name: it says what it still needs (effects: go through the frames and save its effect list; fonts: studio_match_font), and takes up what you added each time you call it. What the reel does and Studio cannot is on the build list (studio_build_tasks). Later: "make it like <name>" is studio_use_style.',
    inputSchema: obj({ url: str('the link of the reel'), ref: { type: ['number', 'string'], description: 'a reference that is broken down' }, name: str('what the person calls it'), port: { type: 'number' } }, ['name']),
    direct: async a => { seen(); if (a.url) { const r = await studioPost(a, '/api/styles/from-reel', { url: a.url, name: a.name }); return { id: r.id, making: a.name, next: 'It is being downloaded and read. When studio_get_reference_teardown says ready, save its effects and fonts, then call this again with ref.' }; } const { entry, tasks } = await RSTYLE.make(C.load(), a.ref, a.name); return { style: entry.name, summary: entry.summary, needs: entry.needs, files: entry.files.filter(f => /\.(jpg|md)$/.test(f)), ...(tasks.length ? { toBuild: tasks } : {}) }; } },
  { name: 'studio_build_tasks', description: 'What the references do and Studio cannot make yet, each with frames of it to Read. It fills by itself when you save the effect list of a reference. With nothing: the open ones. take: the id you start on (returns its frames). Build it (studio_make_scene, title effects put together with set_word_edits, build_scene, build_mf_scene, build_3d), compare your preview with the frames, then studio_save_to_library with from: { ref, id }, which closes it. drop: the id of one that cannot be built here, with why in plain words; tell the person. Work on these while something renders, and before a draft when the opening or the ask needs one.',
    inputSchema: obj({ take: { type: 'number' }, drop: { type: 'number' }, why: { type: 'string' } }), direct: a => { seen(); if (a.take != null) return TASKS.brief(TASKS.take(a.take)); if (a.drop != null) return { dropped: TASKS.brief(TASKS.drop(a.drop, a.why)).id, open: TASKS.list().length }; return { tasks: TASKS.list().map(TASKS.brief) }; } },
  { name: 'studio_save_style', description: 'Keep the style of the open video (colors, fonts, how much text, pace, what fires, cuts) so a later video can use it. Offer it when the person likes the result. Call it with name first: it returns the points to show them in plain words. Save only after they say yes in the chat: call it again with message, the id of that message. It is kept as a skill of its own (SKILL.md), with when to use it and how to make it again.',
    inputSchema: obj({ name: str('what the person would call it'), message: { type: 'number' }, when: str('when to use it, e.g. "product videos"'), tags, bigOk: { type: 'number' } }, ['name']), direct: a => { seen(); return STYLE.save(C.load(), a); } },
  { name: 'studio_use_style', description: 'Use a saved style (studio_memory_get kind styles) on this video. Do it on your own when the person says "like last time" or when a saved style fits what the video is for.',
    inputSchema: obj({ name: { type: 'string' } }, ['name']), direct: a => { seen(); return STYLE.use(C.load(), a.name); } },
  { name: 'studio_job_notes', description: 'The notes of this video (jobs/<job>/NOTES.md): what was asked, decided, pushed back on and signed off, with the chat messages. Your own chat gets shortened without warning, so nothing important may live only there. With no arguments it returns them: read them at the start of every turn after your context was compacted or restarted, and before every draft and render. add: write things down as they happen, kind ask (an open request; close it by its number when done), decision, effects, style, pushback (what they did not like and what you changed), or gap, with message when a chat message says so. Studio adds sign-offs, drafts and renders itself.',
    inputSchema: obj({ add: { type: 'array', items: obj({ kind: { type: 'string', enum: Object.keys(NOTES.KINDS) }, text: { type: 'string' }, message: { type: 'number' } }, ['kind', 'text']) }, close: { type: 'array', items: { type: 'number' }, description: 'numbers of open asks that are done' } }),
    direct: a => { seen(); const s = C.load(); needJob(s); const push = (a.add || []).some(x => x.kind === 'pushback'); if (a.add && a.add.length) NOTES.add(s.job, a.add, { by: agentName(), chat: s.chat }); if (a.close) NOTES.close(s.job, a.close);
      return { notes: NOTES.text(s.job), ...(push ? { next: 'A pushback is a lesson: save it with studio_memory_lesson, then plan again (studio_plan_video).' } : {}) }; } },
  { name: 'studio_effect_pick', description: 'Which effects of their references do they want? Ask it after every reference is listed (studio_save_effect_inventory) and before you plan: Studio refuses a plan and a draft until it is answered. Call it with nothing: Studio posts the numbered list in the chat, in plain words. A long list is the 8 things the reels do most, in groups; each time they say "more" Studio shows more of it by itself, with the same numbers (they ask for it in other words: call it with more: true). Never paste the list yourself. Add nothing to it, and wait. Then call it with use ("all" when they say all you can do, "none", or the numbers they said or meant) and message, the id of their answer. A new reference or a new list asks again.',
    inputSchema: obj({ use: { description: '"all", "none", or a list of numbers', anyOf: [{ type: 'string', enum: ['all', 'none'] }, { type: 'array', items: { type: 'number' }, minItems: 1 }] }, message: { type: 'number', description: "the id of the person's chat message that answers it" }, more: { type: 'boolean', description: 'show the next part of a long list' }, port: { type: 'number' } }), direct: async a => { seen(); return studioPost(a, '/api/effect-pick', { ...(a.use !== undefined ? { use: a.use, message: a.message } : a.more ? { more: true } : {}) }); } },
  { name: 'studio_color_pick', description: 'Which fonts and colors do the titles get? Call it with nothing after the references are broken down and their fonts are matched (studio_match_font): Studio posts the pair of title fonts as a picture next to the reel\'s own title, why it works, up to three pairs to swap it for, and four to six named palettes as swatches, one from each reel (with the way its color runs down the letters), the colors they used before, and some built from the reel and their own footage. A color they said they are over is in none. The colors they pick are in every title, also where a brush word lies on a bold one. Ask nothing about fonts or colors yourself. Wait. A click saves itself. When they answer in words, call it with pick (the number of the colors, or their own as { key, small, accent, sub }: the bold words, the small words, the brush word, the line under them) or fonts (another pair: its id in this answer, or the name the question gives it, such as the name of a reel), and message, the id of their answer. The question names no id, and neither do you. With a reference Studio refuses a draft until the colors are picked. With none it shows the pair you or Studio chose for what is said, and nothing waits for it.',
    inputSchema: obj({ fonts: str('another pair of fonts, when they want one: its id, or the name the question gives it'), pick: { description: 'the number of a palette, or { key, small, accent, sub } as #rrggbb', anyOf: [{ type: 'number' }, obj({ key: { type: 'string' }, small: { type: 'string' }, accent: { type: 'string' }, sub: { type: 'string' } }, ['key', 'small'])] }, message: { type: 'number' }, noFonts: { type: 'boolean', description: 'only when the title words of a reel cannot be matched: ask without its fonts' }, port: { type: 'number' } }), direct: async a => { seen(); return studioPost(a, '/api/color-pick', { ...(a.fonts !== undefined ? { fonts: a.fonts, message: a.message } : a.pick !== undefined ? { pick: a.pick, message: a.message } : { noFonts: a.noFonts }) }); } },
  { name: 'studio_plan_video', description: 'Read the transcript beats with no arguments. Set suggest to request optional beat ideas. Supply beats to author the storyboard. Each beat and each fire requires skill, source and why. For items placed with other tools, add placements with kind, id, optional timeline at, and their own credits. For a transition sound, place SFX with its pack id and at set to the peak time in reel seconds. Include consulted skill ids in skills. Use plain for quiet beats. Place media with B-roll tools. Draft and show the board before asking for approval.',
    inputSchema: obj({
      suggest: {type:'boolean'}, skills: tags, whole: str('one line on the look of the whole video'),
      books: {type:'object',description:'Changed books keyed by id, each with its current version and decisions.'},
      beats: {type:'array',items:obj({
        n: {type:'integer',minimum:1}, ...creditFields,
        fires: {type:'array',items:obj({
          id: {type:'string'}, say: {type:'string'}, nth: {type:'number'}, ...creditFields,
          fields: {type:'object'}, seconds: {type:'number'},
        }, ['id','say',...(gated() ? ['why'] : creditKeys)])},
        placements: {type:'array',items:obj({
          kind: {type:'string',enum:placementKinds}, id: str('Exact storyboard event id'),
          at: {type:'number',minimum:0,description:'Event anchor in seconds, for repeated placements'}, ...creditFields,
        }, ['kind','id',...creditKeys])},
        broll: {type:'string'}, plain: {type:'string'},
        class: {type:'string',enum:SS.classes,description:'what the line is doing, as you read it'},
        hero: str('its hero words as said ("ask it")'),
      }, ['n',...(gated() ? [] : creditKeys)])},
      message: {type:'number',description:'id of the person’s chat message approving a legacy plan'}, port: {type:'number'},
    }),
    direct: async a => { seen(); const { port, ...b } = a; return studioPost(a, '/api/beat-plan', b); } },
  { name: 'approve_storyboard', description: 'Record the person’s approval of the current storyboard with their chat message id. Omit cards to approve the whole board. Edits reopen the board.',
    inputSchema: obj({ message: { type: 'number' }, cards: { type: 'array', items: { type: 'number' }, minItems: 1 }, textOk: { type: 'boolean' }, port: { type: 'number' } }, ['message']), direct: async a => { seen(); return studioPost(a, '/api/storyboard/approve', { message: a.message, cards: a.cards || 'all', ...(a.textOk === true ? { textOk: true } : {}) }); } },
  { name: 'waive_flag', description: 'Legacy gated mode only. AI-first storyboard approval needs no waivers.',
    inputSchema: obj({ card: { type: 'number' }, drift: { type: 'string' }, why: { type: 'string' }, message: { type: 'number' }, port: { type: 'number' } }, ['card', 'drift', 'why', 'message']), direct: async a => { seen(); return studioPost(a, '/api/storyboard/waive', { card: a.card, drift: a.drift, why: a.why, message: a.message }); } },
  { name: 'studio_watch', description: 'Watch the draft move before a render: every frame of a card, or of a stretch, from the quick preview (small, with the real cuts, B-roll, effects and words), as sheets to Read. Use it on every card with something that moves (a card that stretches in, words that fly, a drawn cut): what is wrong for a fraction of a second is on no still. card: its number, or from and to in seconds; with neither, the start of the draft. text lists what the text check found there. Makes the quick preview first when the draft changed (the parts that did not change are kept). It returns up to 4 sheets; next says how to go on.',
    inputSchema: obj({ card: { type: 'number' }, from: { type: 'number' }, to: { type: 'number' }, port: { type: 'number' } }), direct: async a => { seen(); return watchNow(a, { studioPost, studioGet }); } },
  { name: 'studio_judge', description: 'The strict judge: numbers with times, measured on every frame, never an opinion. It looks at the newest render of this draft, or makes a quick render (small and rough, 1 to 3 minutes) when the draft changed since, and at every frame of each reference. Checks: words that are said and never on screen (or covered, or gone too soon), how late each word comes up, how long the key words stand there (the word of a "comment X" ask: 2 s, and the biggest), how much text there is against the reference, stretches with none, text on the face or on text, title size, colors against the confirmed ones, cut pace and the longest shot, cuts missed or extra, transitions the reference does not use, and black or stray frames on a cut. Each flag has what we have, what the reference has, when, and how to fix it. Run it after every draft. Show the person the draft with what is still off in plain words, and fix every flag in your next draft when they say go: one draft for each go, every draft shown. One you cannot fix is said to them in plain words. on: quick or render picks the video.',
    inputSchema: obj({ on: { type: 'string', enum: ['quick', 'render'] }, port: { type: 'number' } }), direct: async a => { seen(); return judgeNow(a, { studioPost, studioGet }); } },
  { name: 'studio_review_draft', description: 'Look over a draft before the person sees it. Puts its storyboard previews next to each reference\'s frames at the same moments of the script, as sheets to Read, and lists what is off: frames and stretches with no text, text on the face, titles that are covered, text smaller than the reference uses, a call to action that goes too fast. Run it after every draft that follows a reference, Read every sheet, fix it (set_word_edits), draft again and look again. Only then show the storyboard. Waits until the previews are made (about a minute).',
    inputSchema: obj({ port: { type: 'number' } }), direct: async a => { seen(); for (let i = 0; i < 80; i++) { const b = await studioGet(a, '/api/storyboard'); if (!b.ready) throw new Error(b.why); if (b.previews.status !== 'building') { if (b.previews.status !== 'ready') throw new Error(b.previews.why || 'the previews could not be made'); break; } await new Promise(r => setTimeout(r, 3000)); } return RR.reviewDraft(C.load()); } },
  { name: 'studio_review_render', description: 'Look back at the newest render. It reports and changes nothing: dead air, titles and a closing ask that go too fast, text that does not match what is said, stretches with no text, text on the face or on other text, and sheets of our reel above each reference at the same moments of the script. Read the rendered frames and contact sheets, the post-render book scorecard and each book’s gap from its prediction.',
    inputSchema: obj({}), direct: () => { seen(); return RR.review(C.load()); } },
  { name: 'studio_judge_render', description: 'Score the render you just reviewed, against the references, before you tell the person it is done. It starts at "needs work": you must show why it is better. scores: one for each of hook, text, pace, effects, cuts, ending, from 1 to 10, with at (the second of our reel), saw (what the frames show) and reference (which one it is against). gaps: what falls short, with next (what to do next time) and tags; they are kept as lessons. The verdict is ready or needs work.',
    inputSchema: obj({ scores: { type: 'array', items: obj({ area: { type: 'string', enum: Object.keys(RR.AREAS) }, score: { type: 'number' }, at: { type: 'number' }, saw: { type: 'string' }, reference: { type: 'string' } }, ['area', 'score', 'at', 'saw']) }, gaps: { type: 'array', items: obj({ what: { type: 'string' }, next: { type: 'string' }, tags }, ['next', 'tags']) } }, ['scores']), direct: a => { seen(); return RR.judge(C.load(), a); } },
  { name: 'studio_versions', description: 'The versions of the edit: every change after the first draft is one. With nothing: the list, each with what changed and what was left alone. action: undo (the last change), redo, go (to version n), or compare (n with: another version, or the one before it): what is different, and a picture of each changed card before and after, to Read and choose from. "Go back to how it was", "which one was better?". Nothing is ever deleted. Studio writes what changed and what stayed the same under each of your replies by itself. Draft again after going back when you want to keep editing from there.',
    inputSchema: obj({ action: { type: 'string', enum: ['undo', 'redo', 'go', 'compare'] }, n: { type: 'number' }, with: { type: 'number' }, port: { type: 'number' } }),
    direct: async a => { seen(); if (!a.action) return studioGet(a, '/api/versions'); if (a.action === 'compare') return studioPost(a, '/api/versions', { action: 'compare', a: a.with, b: a.n }); return studioPost(a, '/api/versions', { action: a.action, n: a.n, by: agentName() }); } },
  { name: 'studio_run_report', description: 'What happened on this video, from start to now: what was asked, what you chose for each part and why, which effects came from which reference, what was saved or reused, sign-offs and pushbacks, how the renders scored, warnings and gaps. Use it when the person, or someone reviewing, wants to talk the run over.',
    inputSchema: obj({}), direct: () => { seen(); return report(C.load()); } },
];
