// Studio core: the catalog Studio shows, the session state it shares with the MCP tools, and how a session becomes the
// same npm run reel arguments you could type yourself. No network, no keys; the server (kit/studio/server.mjs) and the
// MCP server (kit/mcp.mjs) both use this file, so the UI and an assistant always see and edit the same thing.
//   state file: jobs/.studio/state.json (or STUDIO_DIR); the server watches it and pushes changes to the page.
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync, rmSync } from 'fs';
import { dirname, join, resolve, relative, basename } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { loadMenu } from '../menu.mjs';
import * as CF from './conflicts.mjs';
import * as SLK from './stylelooks.mjs';
import { cleanPoint } from './point.mjs';
import { PICKABLE, pickedType } from './brain-type.mjs';
import { failView } from './stages.mjs';
import * as SZ from './sizes.mjs';
import { gated } from './editor-mode.mjs';
import { brainOn } from './settings.mjs';
import { dropFilled } from './brain-defaults.mjs';
import * as RFX from './ref-effects.mjs';
import * as FMT from './font-match.mjs';
import * as NOTES from './notes.mjs';
import * as CN from './chat-notes.mjs';
import * as TASTE from './color-taste.mjs';
import { hearCuts } from './plan-use.mjs';
import * as GA from './grade-ask.mjs'; import { readWhole, writeWhole } from './atomic-write.mjs'; import { join as joinSaves, remember, writeSession } from './two-saves.mjs';

const require = createRequire(import.meta.url);
const SA = require('../safe-areas/index.cjs');
export const STUDIO = dirname(fileURLToPath(import.meta.url));
export const KIT = dirname(STUDIO), ROOT = dirname(KIT);
const L = require('../locks.cjs');
const K = require('../packs.cjs');
const R = require('../rules.cjs');
const SCN = require('../scenes.cjs');

// ---------- catalog ----------
// how a click on a tile of each engine kind is used. multi: allow or forbid many. one: pick one. toggle: on or off.
// info: shown with its flag so you can see it, set elsewhere (the Music and pace panel, the choices table).
export const KIND_MODE = {
  transition: 'multi', entrance: 'multi', graphic: 'multi', finish: 'multi', effect: 'multi', font: 'multi',
  captionEntrance: 'one', captionStyle: 'one', look: 'one', theme: 'one', titleLayer: 'one', bed: 'one', beatSync: 'one',
  titleEffect: 'one', titleExit: 'one', // one Effect and one Exit for the titles of the reel (1.29.0)
};
const EDIT_TOGGLES = ['punch', 'tighten', 'cards-auto', 'colour-card', 'chapter-card', 'sfx-cap', 'sfx-map'];
const ANIMATED = { transition: 'transitions', entrance: 'titles', effect: 'effects', graphic: 'graphics', finish: 'finishes', titleLayer: 'title-layers', titleEffect: 'title-effects', titleExit: 'title-effects', captionEntrance: 'caption-entrances', captionStyle: 'caption-styles' };
const STILL = { transition: 'transition', effect: 'effect', graphic: 'graphic', finish: 'finish', entrance: 'entrance', captionStyle: 'caption', look: 'look', titleLayer: 'titleLayer', theme: 'theme', beatSync: 'beatSync', bed: 'bed', sfx: 'sfx', font: 'font', preset: 'preset' };
const rel = p => relative(ROOT, p).split('\\').join('/');

export function modeOf(it) {
  if (it.kind === 'editing') return EDIT_TOGGLES.includes(it.id) ? 'toggle' : 'info';
  if (it.kind === 'beatSync') return it.id === 'beatWindow' ? 'info' : 'one';
  return KIND_MODE[it.kind] || 'info';
}
function previewOf(it) {
  const a = ANIMATED[it.kind] && join(ROOT, 'docs', 'menu', ANIMATED[it.kind], it.id + '.webp');
  const st = STILL[it.kind] && join(ROOT, 'showcase', 'media', STILL[it.kind], it.id + '.jpg');
  const still = st && existsSync(st) ? rel(st) : null;
  if (a && existsSync(a)) return { src: rel(a), animated: true, still };
  if (still) return { src: still, animated: false, still };
  return null;
}
// The 9 layers of the Look step (categories.json layers): the tabs regrouped so every option lives in exactly one
// layer. A layer is a list of groups (a tab, optionally only some kinds); layerOrder says which layer claims an option
// first, owners moves one to a named layer, hidden drops a duplicate name. An option that lands nowhere is an error.
export function layersOf(map, categories, items, errs = []) {
  const L = map.layers || [], byCat = Object.fromEntries(categories.map(c => [c.id, c])), hidden = new Set(map.hidden || []), owners = map.owners || {};
  const ids = new Set(L.map(l => l.id)), order = (map.layerOrder || L.map(l => l.id)).filter(id => ids.has(id)).concat(L.map(l => l.id).filter(id => !(map.layerOrder || []).includes(id)));
  for (const [r, l] of Object.entries(owners)) { if (!items[r]) errs.push(`owners: no option ${r}`); if (!ids.has(l)) errs.push(`owners: ${r} names no layer ${l}`); }
  for (const r of hidden) if (!items[r]) errs.push(`hidden: no option ${r}`);
  const at = {}, out = Object.fromEntries(L.map(l => [l.id, { id: l.id, label: l.label, hint: l.hint || '', groups: (l.groups || []).map(g => ({ id: g.cat, label: g.label || (byCat[g.cat] || {}).label || g.cat, items: [] })) }]));
  for (const lid of order) { const l = L.find(x => x.id === lid);
    (l.groups || []).forEach((g, gi) => { const c = byCat[g.cat]; if (!c) { errs.push(`layer ${lid}: no tab ${g.cat}`); return; }
      for (const r of c.items) { const it = items[r]; if (at[r] || hidden.has(r)) continue; if (g.kinds && !g.kinds.includes(it.kind)) continue; if (g.notKinds && g.notKinds.includes(it.kind)) continue;
        if (owners[r] && owners[r] !== lid) continue; at[r] = lid; out[lid].groups[gi].items.push(r); } }); }
  if (L.length) for (const c of categories) for (const r of c.items) if (!at[r] && !hidden.has(r)) errs.push(`${r} (tab ${c.id}) is in no layer`);
  return L.map(l => { const x = out[l.id]; x.groups = x.groups.filter(g => g.items.length); x.items = x.groups.flatMap(g => g.items); x.count = x.items.length; return x; });
}
let cached = null, cachedScenes = null;
// the scenes made from references or by your agent (kit/scenes.cjs): REF items in the Graphics and Colour layers
const sceneSig = () => { try { return readdirSync(SCN.dir()).filter(f => f.endsWith('.json')).sort().join(',') + '|' + statSync(SCN.dir()).mtimeMs; } catch { return ''; } };
export const sceneStillUrl = id => `/api/scenes/${encodeURIComponent(id)}/still.png`;
function addScenes(c) {
  const sc = SCN.list(); if (!sc.length) return { ...c, scenesSig: '' };
  const items = { ...c.items }, refs = { graphic: [], effect: [] };
  for (const x of sc) { const ref = `graphic:${x.id}`;
    items[ref] = { ref, kind: 'graphic', id: x.id, section: 'scenes', label: `${x.name}. Made ${x.by === 'agent' ? 'by your agent' : 'from ' + (x.from && x.from.reference ? x.from.reference : 'a reference')} as HTML and CSS, kept for every job.`, flag: null, mode: 'multi',
      preview: { url: sceneStillUrl(x.id), src: null, animated: false }, made: { by: x.by || 'reference', from: (x.from && x.from.reference) || null, kind: x.kind, name: x.name } };
    refs[x.kind === 'effect' ? 'effect' : 'graphic'].push(ref); }
  const group = (lid, list) => ({ id: 'ref-made', label: 'Made from your references', items: list });
  const layers = c.layers.map(l => { const add = l.id === 'graphics' ? refs.graphic : l.id === 'color' ? refs.effect : []; if (!add.length) return l; const groups = [group(l.id, add), ...l.groups]; return { ...l, groups, items: groups.flatMap(g => g.items), count: groups.reduce((a, g) => a + g.items.length, 0) }; });
  const categories = [...c.categories, { id: 'ref-made', label: 'Made from your references', hint: 'Effects and graphics a reference had that the menu did not, made as scenes', items: [...refs.graphic, ...refs.effect], count: sc.length }];
  return { ...c, items, layers, categories, scenesSig: sc.map(x => x.id).join(',') };
}
export function catalog({ fresh = false } = {}) {
  const sig = sceneSig();
  if (cached && !fresh) { if (cachedScenes && cachedScenes.sig === sig) return cachedScenes.c; cachedScenes = { sig, c: addScenes(cached) }; return cachedScenes.c; }
  const menu = loadMenu(), fxcat = JSON.parse(readFileSync(join(ROOT, 'effects', 'catalog.json'), 'utf8'));
  const fxBy = Object.fromEntries(fxcat.effects.map(e => [e.name, e]));
  const map = JSON.parse(readFileSync(join(STUDIO, 'categories.json'), 'utf8'));
  const bySection = {};
  for (const it of menu.items) (bySection[it.section] = bySection[it.section] || []).push(it);
  const items = {}, errs = [];
  const add = it => {
    const ref = `${it.kind}:${it.id}`;
    if (!items[ref]) {
      const fx = it.kind === 'effect' ? fxBy[it.id] : null;
      items[ref] = { ref, kind: it.kind, id: it.id, section: it.section, label: it.label, flag: it.flag, mode: modeOf(it), preview: previewOf(it),
        ...(fx ? { camera: !!fx.camera, energy: fx.energy, moments: fx.moments, needsCopy: !!(fx.required && fx.required.length) || !!fx.needsCustomText } : {}),
        ...(it.energy && !fx ? { energy: it.energy } : {}) };
    }
    return ref;
  };
  const categories = map.categories.map(c => {
    const refs = [];
    for (const inc of c.include) {
      const pool = bySection[inc.section];
      if (!pool) { errs.push(`${c.id}: no menu section "${inc.section}"`); continue; }
      let pick = pool;
      if (inc.ids) { pick = []; for (const id of inc.ids) { const f = pool.find(x => x.id === id); if (f) pick.push(f); else errs.push(`${c.id}: section ${inc.section} has no "${id}"`); } }
      if (inc.where) pick = pick.filter(x => Object.entries(inc.where).every(([k, v]) => x.kind === 'effect' && fxBy[x.id] && fxBy[x.id][k] === v));
      for (const it of pick) { const r = add(it); if (!refs.includes(r)) refs.push(r); }
    }
    return { id: c.id, label: c.label, hint: c.hint, items: refs, count: refs.length };
  });
  const layers = layersOf(map, categories, items, errs);
  // sets: what the pack's base preset decides that other options depend on (kit/studio/conflicts.mjs)
  const setsOf = p => { try { const st = K.toPreset(p); return Object.fromEntries(['look', 'captionStyle', 'titles'].filter(k => st[k] !== undefined).map(k => [k, st[k]])); } catch { return {}; } };
  const packs = K.list().map(p => ({ name: p.name, label: p.label, description: p.description, version: p.version, shipped: !!p.shipped, locks: L.describe(p.locks || {}), sets: setsOf(p),
    preview: p.dir && existsSync(join(p.dir, 'preview.webp')) ? rel(join(p.dir, 'preview.webp')) : null }));
  const beds = JSON.parse(readFileSync(join(KIT, 'music', 'beds.json'), 'utf8'));
  // the sound tiles: every bed and sound with its waveform (docs/menu/sounds.json, made by kit/demos.mjs --sounds)
  const wave = (() => { try { return JSON.parse(readFileSync(join(ROOT, 'docs', 'menu', 'sounds.json'), 'utf8')); } catch { return { beds: {}, sfx: {} }; } })();
  const sfxTitle = id => { const w = id.replace(/^\d+-/, '').split('-'); const s = w.map(x => x.length === 1 || x === 'ui' ? x.toUpperCase() : x).join(' '); return s[0].toUpperCase() + s.slice(1); };
  const sfx = JSON.parse(readFileSync(join(KIT, 'sfx', 'sfx.json'), 'utf8')).sounds.map(x => ({ id: x.id, title: sfxTitle(x.id), category: x.category, seconds: x.duration, file: rel(join(KIT, 'sfx', x.file)), peaks: wave.sfx[x.id] || null }));
  cached = { categories, layers, items, packs, candidates: map.candidates || [], beds: Object.entries(beds).map(([id, b]) => ({ id, title: b.title, seconds: b.seconds, energy: b.energy, file: rel(join(KIT, 'music', b.file)), peaks: wave.beds[id] || null })), sfx,
    exports: menu.items.filter(i => i.section === 'exports').map(i => i.id), errs };
  cachedScenes = { sig, c: addScenes(cached) };
  return cachedScenes.c;
}

// ---------- state ----------
// the longest chat message Studio keeps. /api/chat and an AG-UI run refuse a longer one with a clear message instead of
// cutting it, so nothing a person typed is dropped without them knowing (chatTooLong). The saved line keeps 400 more,
// for the step or card label Studio puts in front.
export const CHAT_MAX = 12000;
export const chatTooLong = text => String(text || '').length > CHAT_MAX ? `That message is ${String(text).length.toLocaleString('en-US')} characters. Studio's chat takes up to ${CHAT_MAX.toLocaleString('en-US')} at once, so send it in two parts.` : null;
export const stateDir = () => resolve(process.env.STUDIO_DIR || join(ROOT, 'jobs', '.studio'));
export const statePath = () => join(stateDir(), 'state.json');
export function defaultState() {
  return { format: 'aigent-studio', version: 1, rev: 0, job: null, footage: [], clips: null,
    reference: { file: null, url: null, mode: gated() ? 'influence' : 'off', status: 'none', out: null, extracted: null, applied: false, queue: [], active: null },
    // v2.0: a new video starts on Cinematic; a saved session keeps its own pack, null too (load() reads cinematicNewOnly)
    // lookAuto: the Look is the one we picked, until you pick one (reference.mjs earlierLook does not count it as yours)
    pack: gated() ? 'cinematic' : null, lookAuto: gated(), picks: {}, music: { bed: gated() ? 'auto' : 'none', energy: 'auto', upload: null }, sound: { sfx: 'on', cap: gated() ? 'on' : 'off' }, pace: { tighten: gated() ? null : 'off', punch: gated() ? 'on' : 'off' },
    export: 'reels', sizes: [], chat: [], task: null, outputs: [], takes: [], output: null, cut: null, tx: {}, lines: {}, broll: {},
    finish: { from: gated() ? 'auto' : 'take', reel: true, clips: false, plain: false }, drafted: null, styleLook: null, point: '', contentType: null, fontLock: false, boost: null };
}
export function load() { // one that cannot be read is never taken for an empty one (readWhole): the next save would put that in its place, and the name, the picks and the chat were gone
  const s = readWhole(statePath()); if (!s) return defaultState(); try { const o = refOnly(oneBed({ ...defaultState(), ...s, reference: { ...defaultState().reference, ...(s.reference || {}) } }));
    if (SZ.EXTRA.includes(o.export)) { o.sizes = SZ.sizesOf(o); o.export = null; } // before 1.28.0 a 4:5 or 1:1 was the export: it is a size now, so its tick can be taken off
    if (!s.lookAuto) delete o.lookAuto; // only a video that started on our Cinematic says so
    // kit/brain.json cinematicNewOnly: off, a saved video that never chose a Look gets our Cinematic too
    if (require('../brain.json').decisions.cinematicNewOnly === false && !o.pack && !o.styleLook && !o.lookPicked && !o.noLook && o.reference.status === 'none') { o.pack = defaultState().pack; o.lookAuto = true; }
    dropRefEntrances(o); // an older session's entrance picks that are only the reference's (kit/studio/reference.mjs)
    return remember(o); }
  catch (e) { console.error('the saved session was not brought up to date: ' + e.message); return remember({ ...defaultState(), ...s }); }
}
// one place decides the music bed: music.bed. An older session kept a bed pick in picks.bed as well (a reference's bed),
// which the draft used while the music panel showed music.bed; the pick (what the draft used) moves into music.bed.
// a board saved before 1.28.0 with a reference in Recreate or Copy the look still has the last video's picks mixed in
// with the reference's (nothing recorded whose they were): the first read sets the board from the reference alone
function refOnly(s) {
  const r = s.reference;
  if (r && r.extracted && r.lookFor === undefined && styleKey(r)) { try { setReferenceLook(s); } catch {} if (r.lookFor === undefined) r.lookFor = null; }
  return s;
}
function oneBed(s) {
  const pb = s.picks && s.picks.bed;
  if (pb) { if (pb.allow && pb.allow[0]) s.music = { ...s.music, bed: pb.allow[0] }; delete s.picks.bed; }
  return s;
}
export function save(s) {
  mkdirSync(stateDir(), { recursive: true });
  autoName(s); try { NOTES.track(s); } catch (e) { console.error('notes: ' + e.message); }
  return writeSession(statePath(), s, KEEP_KEYS, (was, old) => { const there = savedVideo(was.job), mine = videoSession(old); mkdirSync(videosDir(), { recursive: true }); writeWhole(videoPath(was.job), JSON.stringify(there ? joinSaves(videoSession(was), mine, there) : mine, null, 2)); }); // what another program saved since this was loaded stays (kit/studio/two-saves.mjs)
}

// the person's own chat message with this id, sent after `since` (ms): what a yes given in the chat rests on
export function personSaid(s, id, since = 0, what = 'what they are saying yes to') {
  const m = (s.chat || []).find(x => x.id === +id && x.role === 'user' && x.from === 'ui');
  if (!m) throw Object.assign(new Error("message: the id of the person's own chat message that says so"), { code: 400 });
  const sentAt = Date.parse(m.at);
  if (!Number.isFinite(sentAt) || sentAt < since) throw Object.assign(new Error(`message ${m.id} is from before ${what}: show it to the person and wait for their answer`), { code: 409 });
  return m;
}

const JOB_RE = /^[a-z0-9][a-z0-9-]{0,48}$/;
const ENERGY = ['auto', 'low', 'mid', 'high'];
// a change from the page, the chat or an assistant. Refuses names the engine does not have.
//   { job, pack, picks: { "transition:whip": "allow" | "deny" | "clear" }, clearPicks: true, music: { bed, energy },
//     styleLook: "<a saved style look>" | null (Copy the look, kit/studio/stylelooks.mjs),
//     point: "what the video is for, one line" | "" (kit/studio/point.mjs),
//     sound: { sfx: on|off, cap: on|off }, pace: { tighten: null|number, punch: on|off }, export, reference: { mode },
//     say: "user chat line", reply: "assistant chat line", from: "ui" | "assistant" | "chat",
//     footage: [paths from state.footage, in the order to use; leave one out to drop it], clips: "<clip.py folder>" | null,
//     effort: quick | normal | best (EFFORT), asIs: true | false (the footage is already cut: one clip per file), glossary: [{ say, heard, after? }] | "heard = say; ...",
//     brands: [{ word, logo }] (logo: a file added in Studio or the kit's kit/example/skool-logo.svg) }
// Returns { errs, log, noop }: noop is true when the patch asked for a change and nothing changed, so a caller can say so
// instead of reporting success.
const CHAT_KEYS = ['say', 'reply', 'from', 'toAgent', 'replyTo', 'kind', 'attach', 'answers']; // answers: every message a reply answers (replyTo keeps the last, for the page)
// a check on a chat reply before it is written, set by kit/mcp.mjs: (s, patch) => null, { line } to add under the words, or a throw to refuse them.
// Every reply goes through applyPatch (studio_reply, studio_set_selections reply), so this is the one place the agent's words reach the person
let wordsCheck = null;
export const checkWords = f => { wordsCheck = f; };
const slash = x => String(x).replace(/\\/g, '/').replace(/^\.\//, '');
// how much work goes into a video (the Effort switch). mask: the cutout of a render (kit/mask.py; none: the fast one). frames: how many
// pictures a second of a reference are read, by the agent and by the text reader. quick also skips the second drawing for hard-to-read words. The video itself is encoded to match (kit/assemble.cjs)
export const EFFORT = {
  quick: { label: 'Quick', mask: 'mediapipe', frames: 3, text: 2, says: 'A rough cutout and a light look at references. The fastest, to try things out.' },
  normal: { label: 'Normal', mask: null, frames: 5, text: 3, says: 'A clean cutout and every part of a reference read. What most videos need.' },
  best: { label: 'Best', mask: 'best', frames: 10, text: 5, says: 'The finest cutout and a close read of references. Much slower: for the final render.' },
};
export const effortOf = s => ({ id: EFFORT[s && s.effort] ? s.effort : 'normal', ...EFFORT[EFFORT[s && s.effort] ? s.effort : 'normal'] });
export const brandsDir = () => join(stateDir(), 'brands');
export const KIT_BRANDS = ['kit/example/skool-logo.svg'];
// their brand list with the full path of each logo: what the render and the planner read (kit/brands.cjs, kit/line-graphics logoFor)
export const brandFiles = s => (Array.isArray(s && s.brands) ? s.brands : []).map(b => ({ ...b, logo: KIT_BRANDS.includes(b.logo) ? join(ROOT, b.logo) : join(brandsDir(), b.logo) }));
// Settings that rule out others (kit/studio/conflicts.mjs): after the change, a pick it ruled out is turned off and
// s.lastChange says so ("Single word captions turned off the Typewriter caption entrance.") with { undoChange: true }
// to put it back; a ruled out pick the same patch asked for is refused with the reason. switchFor: "kind:id" picks it
// and makes the one change it needs (the page's one click switch on a greyed option).
//   useReferenceLook: true sets the board from the reference alone (kit/studio/reference.mjs useReferenceLook): an
//   earlier look that was in use is set aside, your picks since the reference go. The same one Undo puts it back.
// what the titles are set in: the pair of this video (kit/studio/font-match.mjs), with the faces that were picked one by one
// A font listed among a reel's effects never goes over the pair: with two reels it would be half of one and half of the other
export const fontsNow = s => { const p = FMT.pairOf(s), fx = ((s.reference || {}).effects || {}).fonts || {}; return R.fontRules({ ...(p || {}).roles, ...Object.fromEntries(Object.entries(s.fontRoles || {}).filter(([k, f]) => !p || fx[k] !== f)) }).roles; };
export const fontRolesArg = s => Object.entries(fontsNow(s)).map(x => x.join('=')).join(',') || 'none';
const SETTLE_KEYS = ['pack', 'picks', 'clearPicks', 'music', 'sound', 'pace', 'reference', 'switchFor', 'keyWords', 'titles', 'transitionsWhen', 'finishWhen'];
const lookSnap = s => JSON.parse(JSON.stringify({ styleLook: s.styleLook || null, pack: s.pack || null, lookAuto: !!s.lookAuto, picks: s.picks || {}, music: s.music, sound: s.sound, pace: s.pace,
  reference: s.reference ? { mode: s.reference.mode, added: s.reference.added, prev: s.reference.prev, auto: s.reference.auto, applied: s.reference.applied, lookFor: s.reference.lookFor || null, prevLook: s.reference.prevLook || null, fontFor: s.reference.fontFor || null, prevFont: s.reference.prevFont || null, copyMode: s.reference.copyMode || null } : null, entranceLock: !!s.entranceLock, fontLock: !!s.fontLock, boost: s.boost ?? null, titles: s.titles || 'auto', keyWords: s.keyWords || 'off', transitionsWhen: s.transitionsWhen || 'every-cut', finishWhen: s.finishWhen || 'none' }));
export const effectsReady = () => existsSync(join(ROOT, 'effects', '.venv'));
export function applyPatch(s, p, cat = catalog(), { nested = false } = {}) {
  const errs = [], log = [];
  if (!p || typeof p !== 'object') return { errs: ['patch must be an object'], log, noop: false };
  // another look, template or reference: the template Start showed as chosen (POST /api/templates/use) is not it any more
  if (!nested && (p.pack !== undefined || p.styleLook !== undefined || p.useStyleLook || p.videoPlan !== undefined || (p.reference && p.reference.mode && p.reference.mode !== 'off'))) { delete s.startTemplate; delete s.lookBack; s.lookPicked = true; } // lookPicked: a look was chosen in this video (wizard/api.mjs startAbout)
  // any look edit: "Me talking" must not put an older look back over it (s.lookBack, wizard/api.mjs startAbout)
  if (!nested && (p.clearPicks || p.useStyleLook || LOOK_KEYS.some(k => p[k] !== undefined))) delete s.lookBack;
  const known = ['fontRoles', 'fontPair', 'keyWords', 'serifI', 'transitionsWhen', 'finishWhen', 'job', 'pack', 'picks', 'clearPicks', 'music', 'sound', 'pace', 'export', 'reference', 'say', 'reply', 'from', 'footage', 'clips', 'toAgent', 'replyTo', 'answers', 'kind', 'attach', 'asIs', 'keepEnds', 'wide', 'noBroll', 'glossary', 'brands', 'finish', 'switchFor', 'undoChange', 'useReferenceLook', 'useStyleLook', 'styleLook', 'point', 'contentType', 'sizes', 'boost', 'videoPlan', 'titles', 'safe', 'effort'];
  for (const k of Object.keys(p)) if (!known.includes(k)) errs.push(`unknown field "${k}" (${known.join(', ')})`);
  if (p.undoChange) {
    const u = s.lastChange && s.lastChange.undo; if (!u) { errs.push('undoChange: nothing to undo'); return { errs, log, noop: false }; }
    Object.assign(s, { pack: u.pack, picks: u.picks, music: u.music, sound: u.sound, pace: u.pace }); if (u.reference && s.reference) Object.assign(s.reference, u.reference);
    if (u.lookAuto) s.lookAuto = true; else delete s.lookAuto;
    if (u.entranceLock !== undefined) s.entranceLock = u.entranceLock;
    if (u.fontLock !== undefined) s.fontLock = u.fontLock;
    if ('boost' in u) s.boost = u.boost;
    if ('styleLook' in u) s.styleLook = u.styleLook;
    if (u.titles) s.titles = u.titles;
    if (u.keyWords) s.keyWords = u.keyWords;
    if (u.finishWhen) { if (u.finishWhen === 'none' && !s.finishWhen) delete s.finishWhen; else s.finishWhen = u.finishWhen; }
    if (u.transitionsWhen) { if (u.transitionsWhen === 'every-cut' && !s.transitionsWhen) delete s.transitionsWhen; else s.transitionsWhen = u.transitionsWhen; }
    delete s.lastChange; log.push('undid the last change'); return { errs, log, noop: false };
  }
  if (p.useReferenceLook) {
    if (!s.reference || !s.reference.extracted) return { errs, log, noop: true };
    const snap = lookSnap(s); useReferenceLook(s, cat);
    if (JSON.stringify(lookSnap(s), (k, v) => (k === 'at' || k === 'lookAuto' ? undefined : v)) === JSON.stringify(snap, (k, v) => (k === 'at' || k === 'lookAuto' ? undefined : v))) { Object.assign(s.reference, snap.reference); return { errs, log, noop: true }; }
    s.lastChange = { text: "Switched to the reference's look.", off: [], undo: snap, at: Date.now() };
    log.push(`the reference's look is in use (${s.reference.mode === 'recreate' ? 'Recreate' : 'Copy the look'})`);
    return { errs, log, off: [], noop: false };
  }
  // Use in this video (Look library, Picture): a saved look becomes this video's look as one change. A reference in
  // use steps back to Just my footage, since it would win over the saved look. Undo puts the earlier look and reference back.
  if (p.useStyleLook) {
    const n = String(p.useStyleLook), r = s.reference || {}, refOn = !!(r.extracted && r.mode !== 'off') || !!styleKey(r);
    if (!SLK.exists(n)) { errs.push(`styleLook: no saved look named "${n}"`); return { errs, log, noop: false }; }
    if (!refOn && s.styleLook === n) return { errs, log, noop: true };
    const snap = lookSnap(s), q = applyPatch(s, { ...(refOn ? { reference: { mode: 'off' } } : {}), styleLook: n }, cat, { nested: true });
    if (q.errs.length) return { errs: q.errs, log, noop: false };
    s.lastChange = { text: `${SLK.labelOf(n)} is now the look of this video.`, off: [], undo: snap, at: Date.now() };
    log.push(`style look ${n}`);
    return { errs, log, off: [], noop: false };
  }
  // the builder's plan (kit/studio/wizard/plan.mjs): checked, then turned into the same patch the classic steps send
  // (s.videoPlan keeps the plan as set; kit/studio/wizard/api.mjs planOf reads it again with the picks as they are now)
  if (p.videoPlan !== undefined) {
    if (p.videoPlan === null) { if (s.videoPlan) { s.videoPlan = null; s.titles = 'auto'; log.push('no builder plan'); } }
    else { const v = VP.validate(p.videoPlan, cat); if (!v.ok) return { errs: v.errs, log, noop: false };
      const { videoPlan, ...rest } = p; const next = VP.adoptBreakout(s.videoPlan, videoPlan); p = { ...VP.toState(next, cat), ...rest }; s.videoPlan = next; log.push('builder plan set');
      // a plan that names no template keeps the Cinematic we started the video on; any other plan makes the Look its own
      // (not a repo video: repo mode is as it was before v2.0, with the plan's own look)
      if (s.lookAuto && !next.template && rest.pack === undefined && !(next.content && next.content.repoFeature)) delete p.pack; else delete s.lookAuto; }
  }
  const touches = !nested && SETTLE_KEYS.some(k => p[k] !== undefined), before = touches ? lookSnap(s) : null;
  let switched = '';
  if (p.switchFor !== undefined) {
    const it = cat.items[p.switchFor];
    if (!it || it.mode === 'info') errs.push(`switchFor: no option "${p.switchFor}" to pick`);
    else { const ctx = CF.contextOf(s, cat), sp = CF.switchPatch(it, ctx) || { picks: { [it.ref]: 'allow' } }; switched = CF.switchText(it, ctx);
      p = { ...p, ...sp, picks: { ...(p.picks || {}), ...sp.picks }, ...(sp.music ? { music: { ...(p.music || {}), ...sp.music } } : {}), ...(sp.sound ? { sound: { ...(p.sound || {}), ...sp.sound } } : {}), ...(sp.pace ? { pace: { ...(p.pace || {}), ...sp.pace } } : {}) };
      if (switched) log.push(switched); }
  }
  if (p.job !== undefined) { if (p.job && !JOB_RE.test(p.job)) errs.push('job: lowercase letters, numbers and dashes'); else { s.job = p.job || null; log.push(`job ${s.job}`); } }
  if (p.pack !== undefined) {
    if (p.pack && !cat.packs.some(x => x.name === p.pack)) errs.push(`pack: no pack named "${p.pack}" (${cat.packs.map(x => x.name).join(', ')})`);
    else { s.pack = p.pack || null; delete s.lookAuto; log.push(s.pack ? `pack ${s.pack}` : 'no pack'); }
  }
  if (p.clearPicks) { s.picks = {}; s.fontLock = false; s.entranceLock = false; s.titles = 'auto'; log.push('cleared every pick'); }
  for (const [ref, how] of Object.entries(p.picks || {})) {
    const it = cat.items[ref];
    if (!it) { errs.push(`no such effect "${ref}" (use kind:id from the catalog, e.g. transition:whip)`); continue; }
    // a bed pick is the music panel's bed (one source of truth: music.bed)
    if (it.kind === 'bed') {
      if (!['allow', 'deny', 'clear'].includes(how)) { errs.push(`${ref}: use allow, deny or clear`); continue; }
      const was = s.music.bed;
      if (how === 'allow') s.music.bed = it.id; else if (s.music.bed === it.id) s.music.bed = 'auto';
      if (s.picks.bed) delete s.picks.bed;
      if (s.music.bed !== was) log.push(`bed ${s.music.bed}`);
      continue;
    }
    if (it.mode === 'info') { errs.push(`${ref} is shown for reference; set it ${it.kind === 'sfx' ? 'with the sound settings' : 'in the Music and pace panel or the choices table'}`); continue; }
    if (!['allow', 'deny', 'clear'].includes(how)) { errs.push(`${ref}: use allow, deny or clear`); continue; }
    const key = it.kind === 'editing' ? 'editing' : it.kind;
    const slot = s.picks[key] || (s.picks[key] = { allow: [], deny: [] });
    slot.allow = slot.allow.filter(x => x !== it.id); slot.deny = slot.deny.filter(x => x !== it.id);
    if (how === 'allow') { if (it.mode === 'one' || it.kind === 'font') slot.allow = []; slot.allow.push(it.id); } // a video has one font pair: a new pick replaces the one before; forbidding one stays
    if (how === 'deny') slot.deny.push(it.id); // any effect switches off with nothing in its place, one of a kind too (lap5d: a title's exit could not be)
    log.push(`${how === 'clear' ? 'cleared' : how === 'allow' ? 'picked' : 'forbade'} ${it.kind} ${it.id}`);
    // a font you pick yourself holds over a reference's font from here on (the lock); taking your last one back hands it back
    if (it.kind === 'font' && !nested) { s.fontLock = slot.allow.length > 0; delete s.fontPair; }
    // an entrance you pick yourself is a lock; the ones a reference read never are (kit/studio/reference.mjs)
    if (it.kind === 'entrance' && !nested) s.entranceLock = slot.allow.length > 0 || slot.deny.length > 0;
    // and any pick you change while a reference's style is copied is yours for this video, not your saved look
    // you took back or forbade a pick the reference set: it is yours now, and Back to my look leaves it alone
    if (how !== 'allow' && s.reference && s.reference.added) s.reference.added = s.reference.added.filter(x => x !== ref);
  }
  if (p.music) {
    const m = p.music;
    if (m.bed !== undefined) { if (m.bed && m.bed !== 'auto' && m.bed !== 'none' && !cat.beds.some(b => b.id === m.bed) && m.bed !== 'upload') errs.push(`music.bed: no bed "${m.bed}"`); else { const was = s.music.bed; s.music.bed = m.bed || 'auto'; if (s.picks.bed) delete s.picks.bed; if (s.music.bed !== was) log.push(`bed ${s.music.bed}`); } }
    if (m.energy !== undefined) { if (!ENERGY.includes(m.energy)) errs.push('music.energy: auto, low, mid or high'); else { s.music.energy = m.energy; log.push(`music energy ${m.energy}`); } }
  }
  if (p.sound) for (const k of ['sfx', 'cap']) if (p.sound[k] !== undefined) { const can = k === 'sfx' ? ['on', 'cuts', 'off'] : ['on', 'off']; if (!can.includes(p.sound[k])) errs.push(`sound.${k}: ${can.join(', ')}`); else { s.sound[k] = p.sound[k]; log.push(`sound ${k} ${p.sound[k]}`); } }
  if (p.pace) {
    if (p.pace.tighten !== undefined) { const t = p.pace.tighten; if (t !== null && t !== 'off' && !(+t >= 0.1 && +t <= 2)) errs.push('pace.tighten: null (preset decides), off, or 0.1 to 2 seconds'); else { s.pace.tighten = t === null ? null : t === 'off' ? 'off' : +t; log.push(`tighten ${s.pace.tighten ?? 'preset'}`); } }
    if (p.pace.energy !== undefined) { if (![null, 'calm', 'standard', 'punchy'].includes(p.pace.energy)) errs.push('pace.energy: calm, standard, punchy, or null (the kind of video decides)'); else { if (p.pace.energy) s.pace.energy = p.pace.energy; else delete s.pace.energy; log.push(`energy ${p.pace.energy || 'by the kind of video'}`); } }
    if (p.pace.punch !== undefined) { if (!['on', 'off'].includes(p.pace.punch)) errs.push('pace.punch: on or off'); else { s.pace.punch = p.pace.punch; log.push(`punch ${p.pace.punch}`); } }
    // how big the reference's camera moves are drawn (kit/shotplan.cjs MOTION); null: Medium
    if (p.pace.motion !== undefined) { if (![null, ...MOTIONS].includes(p.pace.motion)) errs.push('pace.motion: subtle, medium or strong'); else { if (p.pace.motion) s.pace.motion = p.pace.motion; else delete s.pace.motion; log.push(`camera moves ${p.pace.motion || MOTION_DEFAULT}`); } }
    if (p.pace.keepPauses !== undefined) { const k = [].concat(p.pace.keepPauses || []).map(String); if (k.some(x => !/^[\w-]+@\d+(\.\d+)?$/.test(x))) errs.push('pace.keepPauses: clip-id@seconds, from choices.json "pauses"'); else { s.pace.keepPauses = k; log.push(k.length ? `keep pauses ${k.join(', ')}` : 'cut every long pause'); } }
  }
  // big titles: auto (the Look decides) or off (none at all, the builder's "no big titles")
  // how big the strongest word of a kinetic caption line gets (reel.cjs --key-words); off is the size it always had
  if (p.keyWords !== undefined) { if (!['off', 'subtle', 'strong', 'dramatic'].includes(p.keyWords)) errs.push('keyWords: off, subtle, strong or dramatic'); else if (p.keyWords !== (s.keyWords || 'off')) { s.keyWords = p.keyWords; log.push(`key words ${p.keyWords}`); } }
  // the font of each title role (reel.cjs --font-roles, kit/fonts/faces.json); null goes back to the pairing's own
  // fontPair: a named pair (kit/fonts/faces.json "pairs"), or the one of a reel; null: Studio chooses again
  if (p.fontPair !== undefined) { if (p.fontPair === null) { delete s.fontPair; log.push('title fonts: Studio chooses'); } else { const r = FMT.choose(s, p.fontPair, p.from === 'ui' ? 'you' : 'agent'); errs.push(...r.errs); log.push(...r.log); if (!r.errs.length) clearFontPick(s); } }
  if (p.fontRoles !== undefined) { const e = p.fontRoles === null ? [] : R.fontRoleErrs(p.fontRoles), r = R.fontRules(e.length ? {} : p.fontRoles); if (e.length) errs.push('fontRoles: ' + e.join('; ')); else if (p.fontRoles || s.fontRoles) { s.fontRoles = r.roles; log.push(`title fonts ${fontRolesArg(s)}`, ...r.log); } }
  // which seams keep a named transition (reel.cjs --transitions-when, kit/sections.cjs); every-cut is how it always was
  if (p.transitionsWhen === null) { if (s.transitionsWhen) { delete s.transitionsWhen; log.push(`transitions where we decide (${whenOf(s) === 'topic' ? 'on topic and take changes' : 'on the hook and CTA only'})`); } } // null: we decide (whenOf)
  else if (p.transitionsWhen !== undefined) { if (!['every-cut', 'topic', 'hook-cta'].includes(p.transitionsWhen)) errs.push('transitionsWhen: every-cut, topic, hook-cta, or null (we decide)'); else if (p.transitionsWhen !== s.transitionsWhen) { s.transitionsWhen = p.transitionsWhen; log.push(`transitions ${p.transitionsWhen === 'every-cut' ? 'on every cut' : p.transitionsWhen === 'topic' ? 'on topic changes only' : 'on the hook and CTA only'}`); } }
  // where the filters show (reel.cjs --finish-when): on their own pieces of the video; none is how it always was
  // a filter changed where there is no timing control (a classic step, the chat, an agent's picks) puts timing back to
  // the look's way, so a later classic filter never shows only on the hook; the builder always says its timing
  if (p.finishWhen === undefined && s.finishWhen && s.finishWhen !== 'none' && (p.clearPicks || Object.keys(p.picks || {}).some(r => r.startsWith('finish:')))) { s.finishWhen = 'none'; log.push('filters: the look decides where'); } // none, not gone: a rebuild clears the old timing
  if (p.finishWhen !== undefined) { if (!['none', 'whole', 'hook', 'cta', 'hook-cta'].includes(p.finishWhen)) errs.push('finishWhen: none, whole, hook, cta or hook-cta'); else if (p.finishWhen !== (s.finishWhen || 'none')) { s.finishWhen = p.finishWhen; log.push(p.finishWhen === 'none' ? 'filters: the look decides where' : `filters on ${p.finishWhen === 'whole' ? 'the whole video' : 'the ' + p.finishWhen.replace('-', ' and ') + ' only'}`); } }
  if (p.titles !== undefined) { if (!['auto', 'off'].includes(p.titles)) errs.push('titles: auto or off'); else if (p.titles !== (s.titles || 'auto')) { s.titles = p.titles; log.push(p.titles === 'off' ? 'no big titles' : 'big titles: the Look decides'); } }
  if (p.export !== undefined) { if (p.export && !cat.exports.includes(p.export)) errs.push(`export: ${cat.exports.join(', ')}`); else if (SZ.EXTRA.includes(p.export)) { s.sizes = SZ.sizesOf({ sizes: s.sizes, export: p.export }); log.push(`sizes 9:16, ${s.sizes.join(', ')}`); } else { s.export = p.export || null; log.push(`export ${s.export}`); } }
  // sizes: the versions a render makes beside the 9:16 reel (kit/studio/sizes.mjs)
  if (p.sizes !== undefined) { const z = SZ.norm(p.sizes); if (z.bad.length) errs.push(`sizes: 9:16 (always made), 4:5 or 1:1 (not ${z.bad.join(', ')})`); else { s.sizes = z.sizes; log.push(`sizes 9:16${z.sizes.map(x => ', ' + SZ.SIZES.find(y => y.id === x).size).join('')}`); } }
  if (p.reference && p.reference.mode !== undefined) { if (!SLK.MODES.includes(p.reference.mode)) errs.push('reference.mode: influence, recreate, look or off'); else { const was = s.reference.mode; s.reference.mode = p.reference.mode; if (was !== s.reference.mode) for (const q of s.reference.queue || []) delete q.note; /* "set to Just my footage" is no longer true */ log.push(`reference mode ${p.reference.mode}`);
    // Recreate or Influence sets the Look from the reference; Just my footage takes it back out (your own picks stay)
    if (was !== s.reference.mode || (s.reference.mode !== 'off' && s.reference.extracted && !s.reference.auto)) { const a = setReferenceLook(s, cat); if (a) log.push(`set the look from the reference (${a.n} change${a.n === 1 ? '' : 's'})`); else if (was !== 'off' && s.reference.mode === 'off') log.push('back to your own look'); } } }
  // the reference's title colours, confirmed: "keep" for every one shown, or the ones to use as { key, small, accent }. An accent that is not named is left out
  if (p.reference && p.reference.colors !== undefined) {
    const found = Object.fromEntries((((s.reference || {}).extracted || {}).colors || []).map(c => [c.role, c.hex])), c = p.reference.colors === 'keep' ? {} : p.reference.colors;
    const bad = !c || typeof c !== 'object' || Array.isArray(c) || Object.entries(c).some(([k, v]) => !['key', 'small', 'accent'].includes(k) || !/^#[0-9a-f]{6}$/i.test(v));
    // the agent answers for the person only with the message they sent about these colours, like approve_transcript. The page is the person
    const id = p.reference.message, m = (s.chat || []).find(x => x.id === +id && x.role === 'user' && x.from === 'ui'), seen = (s.reference.colorsSeen || {}).at || 0;
    const key = !bad && (c.key || found['key words']), small = !bad && (c.small || found['small words']), accent = !bad && (p.reference.colors === 'keep' ? found.accent : c.accent);
    if (bad) errs.push('reference.colors: "keep", or { key: "#rrggbb", small: "#rrggbb" }, with accent: "#rrggbb" when they want a third color');
    else if (gated() && !(copiesStyle(s.reference) || s.reference.mode === 'influence') || !key) errs.push('reference.colors: no reference look with title colors is in use');
    else if (gated() && p.from !== 'ui' && !m) errs.push("reference.colors needs message: the id of the person's chat message that says keep or switch (or they click a swatch in the chat)");
    else if (gated() && p.from !== 'ui' && Date.parse(m.at) < seen) errs.push(`message ${m.id} is from before these colors were found: show the person the colors and wait for their answer`);
    else { s.reference.colors = { for: colorSig(s.reference), key: key.toLowerCase(), small: (small || '#ffffff').toLowerCase(), ...(accent ? { accent: accent.toLowerCase() } : {}), ...(m ? { message: m.id } : {}) }; log.push(`title colors: ${NOTES.colorWords(s.reference.colors)}`); }
  }
  // the effects to use from any reference, chosen by the person (kit/studio/ref-effects.mjs)
  if (p.reference && p.reference.effects !== undefined) { const r = RFX.choose(s, p.reference.effects, { from: p.from, message: p.reference.message }); errs.push(...r.errs); log.push(...(r.log || []), ...(r.notes || [])); }
  if (p.reference && p.reference.parts !== undefined) {
    const q = p.reference.parts || {}, bad = Object.keys(q).filter(k => !REF_PARTS.some(x => x.id === k) || typeof q[k] !== 'boolean');
    if (bad.length) errs.push(`reference.parts: { ${REF_PARTS.map(x => x.id).join(', ')} } each true or false`);
    else { s.reference.parts = { ...refParts(s.reference), ...q }; log.push('reference parts: ' + Object.entries(q).map(([k, v]) => `${k} ${v ? 'on' : 'off'}`).join(', '));
      if (s.reference.mode === 'influence' && s.reference.extracted) { const a = setReferenceLook(s, cat); if (a) log.push(`set the look from the reference (${a.n} change${a.n === 1 ? '' : 's'})`); } }
  }
  // a saved style look for drafts with no reference in use; null clears it
  // the point of the video, one optional line (kit/studio/point.mjs): it steers what we pick on the Cut step
  // the soft patch behind hard-to-read words: on, off, or null (on)
  if (p.boost !== undefined) { if (![null, 'on', 'off'].includes(p.boost)) errs.push('boost: on, off or null'); else if (p.boost !== (s.boost ?? null)) { s.boost = p.boost; log.push(p.boost === 'off' ? 'hard-to-read words are left as they are' : p.boost === 'on' ? 'hard-to-read words get a soft shadow' : 'hard-to-read words: we decide'); } }
  // two short serifs on a capital I that is a plain bar (reel.cjs --serif-i, kit/overlay.html): only when the person asks, so the font is drawn as it is
  if (p.serifI !== undefined) { if (![null, 'on', 'off'].includes(p.serifI)) errs.push('serifI: on, off or null'); else if (p.serifI !== (s.serifI ?? null)) { s.serifI = p.serifI; log.push(p.serifI === 'on' ? 'a capital I that is a plain bar gets two short serifs' : 'a capital I is drawn as the font has it'); } }
  // the kind of video (kit/studio/brain-type.mjs); null: we guess. A plan keeps a copy, so a template made from it does too. A draft the brain planned is out of date after it.
  if (p.contentType !== undefined) { const v = p.contentType; if (v !== null && !PICKABLE.includes(v)) errs.push(`contentType: ${PICKABLE.join(', ')}, or null (we guess). A GitHub repo video is set by its repo link, not here`); else if (v !== pickedType(s)) { s.contentType = v; if (s.videoPlan && s.videoPlan.content) s.videoPlan.content.type = v; if (s.drafted && brainOn(s)) s.draftStale = true; log.push(v ? `kind of video: ${v}` : 'kind of video: we guess'); } }
  if (p.point !== undefined) { const v = cleanPoint(p.point); if (v !== (s.point || '')) { s.point = v; log.push(v ? `point: ${v}` : 'no point set'); } }
  // the app the video is posted on (kit/safe-areas): { preset, paid, disclaimer }, a name alone, or null for Instagram Reels again
  if (p.safe !== undefined) { try { const v = SA.choice(p.safe === null ? null : s.safe, p.safe || {}); if (JSON.stringify(v) !== JSON.stringify(s.safe || null)) { s.safe = v; log.push(`safe area: ${SA.get(v.preset).label}${v.paid ? ', paid ad' : ''}`); } } catch (e) { errs.push('safe: ' + e.message); } }
  if (p.styleLook !== undefined) {
    const n = p.styleLook === null || p.styleLook === '' ? null : p.styleLook;
    if (n !== null && !SLK.exists(n)) errs.push(`styleLook: no saved look named "${n}"${SLK.list().length ? ` (${SLK.list().map(x => x.name).join(', ')})` : ''}`);
    else if (n !== (s.styleLook || null)) { s.styleLook = n; if (n) clearFontPick(s); /* a saved look brings its own font */ log.push(n ? `style look ${n}` : 'no style look'); }
  }
  if (p.clips !== undefined) { const c = p.clips ? slash(p.clips) : null; if (c && (c.includes('..') || !existsSync(join(resolve(ROOT, c), 'clips.json')))) errs.push(`clips: no clips.json in ${c}`); else if (c !== s.clips) { s.clips = c; log.push(c ? `clips folder ${c}` : 'clips folder cleared'); } }
  // footage: reorder or drop files the job already has (state.footage), or add a file already in the job's inbox
  if (p.footage !== undefined) {
    if (!Array.isArray(p.footage) || p.footage.some(x => typeof x !== 'string' || !x.trim())) errs.push('footage: a list of file paths from state.footage, in the order to use');
    else {
      const want = p.footage.map(slash), inbox = s.job ? `inbox/studio/${s.job}/` : null;
      const bad = want.filter(f => !s.footage.includes(f) && !(inbox && f.startsWith(inbox) && !f.includes('..') && existsSync(join(ROOT, f))));
      if (bad.length) errs.push(`footage: not in this job: ${bad.join(', ')} (use the paths in state.footage, or upload the file first)`);
      else if (new Set(want).size !== want.length) errs.push('footage: a file is listed twice');
      else if (JSON.stringify(want) !== JSON.stringify(s.footage)) {
        const adding = want.some(f => !s.footage.includes(f)), had = hasEdit(s), sameSet = want.length === s.footage.length && want.every(f => s.footage.includes(f));
        const stamp = draftStamp(s);
        s.footage = want; s.clips = null;
        if (adding && had) { onFootageAdded(s, { hadEdit: true, stamp }); log.push(footageResetNote()); }
        else if (!sameSet) onFootageListChanged(s, { added: adding, hadEdit: had, stamp });
        log.push(`footage ${want.length ? want.map(f => basename(f)).join(', ') : 'none'}`);
      }
    }
  }
  // finish: what the one Render makes. from: auto (your pieces when you kept any, else the whole take), pieces or
  // take; reel: the one reel; clips: each piece as its own reel too; plain: each piece as a plain clip too
  if (p.finish !== undefined) {
    const f = p.finish, cur = { ...defaultState().finish, ...(s.finish || {}) };
    if (!f || typeof f !== 'object') errs.push('finish: { from: auto|pieces|take, reel, clips, plain }');
    else {
      if (f.from !== undefined) { if (!['auto', 'pieces', 'take'].includes(f.from)) errs.push('finish.from: auto, pieces or take'); else cur.from = f.from; }
      for (const k of ['reel', 'clips', 'plain']) if (f[k] !== undefined) cur[k] = !!f[k];
      if (!cur.reel && !cur.clips && !cur.plain) errs.push('finish: make at least one thing (reel, clips or plain)');
      else if (JSON.stringify(cur) !== JSON.stringify(s.finish)) { s.finish = cur; log.push(`finish ${cur.from}${cur.reel ? ', reel' : ''}${cur.clips ? ', clips' : ''}${cur.plain ? ', plain clips' : ''}`); }
    }
  }
  if (p.effort !== undefined) { if (!EFFORT[p.effort]) errs.push(`effort: ${Object.keys(EFFORT).join(', ')}`); else if (p.effort !== effortOf(s).id) { s.effort = p.effort; log.push(`effort ${p.effort}`); } }
  if (p.asIs !== undefined) { const v = !!p.asIs; if (v !== !!s.asIs) { s.asIs = v; log.push(v ? 'footage used as it is (already cut)' : 'footage cut into lines'); } }
  // keepEnds: the draft leaves the two ends of the take as filmed (kit/reel.cjs --keep-ends): no trimmed intro or tail
  // noBroll: the person said no B-roll for this video: Studio does not pick or offer any after a draft
  if (p.noBroll !== undefined) { const v = !!p.noBroll; if (v !== !!s.noBroll) { s.noBroll = v; log.push(v ? 'no B-roll in this video: Studio will not pick or offer any' : 'B-roll back on for this video'); } }
  // wide: a 16:9 edit in a 1920x1080 frame (reel.cjs --canvas, kit/canvas.cjs), else 1080x1920; a change makes the draft old (each piece is framed again)
  if (p.wide !== undefined) { const v = !!p.wide; if (v !== !!s.wide) { if (v) s.wide = true; else delete s.wide; s.draftStale = true; log.push(v ? 'a wide video (16:9, 1920x1080): the next draft is framed for it' : 'a vertical video (9:16, 1080x1920): the next draft is framed for it'); } }
  if (p.keepEnds !== undefined) { const v = !!p.keepEnds; if (v !== !!s.keepEnds) { s.keepEnds = v; log.push(v ? 'the draft keeps the start and the end of the take as filmed' : 'the draft may trim the start and the end'); } }
  if (p.glossary !== undefined) {
    const G = require('../glossary.cjs'), e = typeof p.glossary === 'string' ? [] : G.validate(p.glossary);
    if (e.length) errs.push(...e);
    else { const g = G.parse(p.glossary); if (JSON.stringify(g) !== JSON.stringify(s.glossary || [])) { s.glossary = g; log.push(`glossary ${g.length} word${g.length === 1 ? '' : 's'}`); } }
  }
  if (p.brands !== undefined) {
    const list = Array.isArray(p.brands) ? p.brands : null;
    if (!list) errs.push('brands: a list of { word, logo }');
    else {
      const out = [];
      for (const b of list) {
        const logo = b && b.logo ? slash(b.logo) : '';
        const ok = KIT_BRANDS.includes(logo) || (!!logo && !logo.includes('..') && existsSync(join(brandsDir(), basename(logo))));
        if (!b || !b.word || !String(b.word).trim()) { errs.push('brands: each needs a word'); continue; }
        if (!ok) { errs.push(`brands: logo "${logo}" is not one you added in Studio (or ${KIT_BRANDS.join(', ')})`); continue; }
        const placement = {};
        if (b.markStyle != null) {
          if (['raised','extruded','glass','badge'].includes(b.markStyle)) placement.markStyle = b.markStyle;
          else errs.push('brands: unknown mark finish');
        }
        for (const [key,min,max] of [['x',0,1],['y',0,1],['size',1,1080],['angle',-360,360],['seconds',0.04,60]]) if (b[key] != null) {
          if (Number.isFinite(b[key]) && b[key] >= min && b[key] <= max) placement[key] = b[key];
          else errs.push('brands: '+key+' must be between '+min+' and '+max);
        }
        out.push({ ...placement, word: String(b.word).trim(), logo: KIT_BRANDS.includes(logo) ? logo : basename(logo) });
      }
      if (!errs.some(e => e.startsWith('brands')) && JSON.stringify(out) !== JSON.stringify(s.brands || [])) { s.brands = out; log.push(`brands ${out.map(b => b.word).join(', ') || 'none'}`); }
    }
  }
  const at = new Date().toISOString();
  // the Studio chat is its own channel: only lines typed in the page, answers to them, and short action notes
  const line = m => { m.id = s.chatSeq = (s.chatSeq || 0) + 1; m.channel = 'studio'; s.chat.push(m); return m; };
  if (gated() && p.say) TASTE.learn(p.say); // "I'm over lime": never offered again (kit/studio/color-taste.mjs)
  { const cuts = gated() && p.say && (!p.from || p.from === 'ui') && hearCuts(s, p.say); if (cuts) log.push(cuts); } // "plain cuts": the plain cut is the one transition (kit/studio/plan-use.mjs)
  if (p.say) line({ role: 'user', text: String(p.say).slice(0, CHAT_MAX + 400), at, from: p.from || 'ui', ...(p.toAgent ? { to: 'agent', status: 'queued' } : {}), ...(p.attach && typeof p.attach === 'object' ? { attach: p.attach } : {}) });
  const told = p.reply && p.kind === 'action' ? CN.note(s, p.reply) : p.reply; // a note is said once, in plain words (kit/studio/chat-notes.mjs)
  const under = told && p.kind !== 'action' && wordsCheck ? wordsCheck(s, p) : null; // the agent's words, whichever tool sends them: refused (throws), or a line from Studio under them
  if (told) line({ role: 'assistant', text: String(under ? `${told}\n\n${under.line}` : told).slice(0, 12000), at, from: p.from || 'assistant', ...(p.replyTo ? { replyTo: p.replyTo } : {}), ...(p.kind ? { kind: p.kind } : {}) });
  let off = [];
  if (gated() && touches) {
    const st = CF.settle(s, p, cat, { before, effectsReady: effectsReady() });
    errs.push(...st.errs); off = st.off;
    for (const o of st.off) log.push(`turned off ${o.ref} (${o.by})`);
    const text = [switched, st.text].filter(Boolean).join(' ');
    if (text) s.lastChange = { text, off: st.off, undo: before, at: Date.now() }; else delete s.lastChange;
  }
  const asked = Object.keys(p).some(k => !CHAT_KEYS.includes(k));
  return { errs, log, off, noop: asked && !errs.length && !log.length };
}


// ---------- session -> reel arguments ----------
const all = kind => kind === 'transition' ? L.transitionNames() : kind === 'entrance' ? R.ENTRANCES.slice() : kind === 'graphic' ? L.graphics().map(g => g.id) : kind === 'finish' ? Object.values(catalog().items).filter(i => i.kind === 'finish').map(i => i.id) : [];
const allowed = (s, kind) => { const p = s.picks[kind]; if (!p) return null; if (p.allow.length) return p.allow.filter(x => !p.deny.includes(x)); if (p.deny.length) return all(kind).filter(x => !p.deny.includes(x)); return null; };

// the app this video is posted on as reel.cjs flags (kit/safe-areas): only once it was picked, Instagram Reels is the kit's own default
export const safeArgs = s => SA.flags(s.safe);
// where blends go when the person has not said: a single take only at its hook and call to action, two or more where
// the topic or the take changes. Between two pieces of one take a blend shows what was cut out, so those cut hard. A copied reference keeps its own
export const whenOf = s => (copiesLook(s) ? 'every-cut' : (s.footage || []).length > 1 ? 'topic' : 'hook-cta');
// the serifs on a capital I (serifI on or off), for a draft and a render alike; never set, the build keeps what it has
export const serifArgs = s => (s.serifI ? ['--serif-i', s.serifI] : []);
export function compose(s, { refPack = null } = {}) {
  const args = [], notes = [], locks = {};
  // a pick another setting rules out is never sent to the reel (kit/studio/conflicts.mjs); the notes say which and why
  const conflicts = gated() ? CF.conflictsOf(s, catalog()) : [];
  if (conflicts.length) {
    const out = new Set(conflicts.map(c => c.ref));
    s = { ...s, picks: Object.fromEntries(Object.entries(s.picks || {}).map(([k, v]) => [k, { ...v, allow: ((v && v.allow) || []).filter(id => !out.has(`${k}:${id}`)) }])) };
    for (const c of conflicts) notes.push(`not used: ${c.label} (${c.reason})`);
  }
  const pack = refPack || s.pack;
  const fallback = !gated() && !pack && !copiesLook(s) && !s.picks.theme?.allow?.length && !s.picks.look?.allow?.length;
  if (pack) args.push('--pack', pack);
  if (fallback) args.push('--theme','neutral','--no-open-glitch','--no-vignette');
  const tr = allowed(s, 'transition'); if (tr && tr.length) locks.transitions = tr;
  // title entrances: only the ones you picked yourself are a lock. A reference's are a preference (its recipe, or the
  // reference pack's entranceOrder), so a rebuild can use any entrance.
  const ti = gated() && refEntrancesOnly(s) ? null : allowed(s, 'entrance'); if (ti && ti.length) locks.titles = ti;
  // graphics: the kit's in the lock; scenes (ref-..., made from a reference or by your agent) placed by --scenes
  const g0 = s.picks.graphic, isScene = id => /^ref-/.test(id), g = g0 && { allow: g0.allow.filter(id => !isScene(id)), deny: g0.deny.filter(id => !isScene(id)) };
  if (g && (g.allow.length || g.deny.length)) locks.graphics = { ...(g.allow.length ? { allow: g.allow.slice() } : {}), ...(g.deny.length ? { deny: g.deny.slice() } : {}) };
  const scn = g0 ? g0.allow.filter(id => isScene(id) && !g0.deny.includes(id) && SCN.get(id)) : [];
  if (scn.length) args.push('--scenes', scn.join(','));
  const scOff = g0 ? g0.deny.filter(isScene) : []; // a forbidden scene stays out, the recipe's own too (Recreate)
  if (scOff.length) args.push('--scenes-off', scOff.join(','));
  const fi = allowed(s, 'finish'); if (fi) locks.finishes = fi.length ? fi : ['none'];
  if (s.titles === 'off') locks.maxTitles = 0;
  const one = k => s.picks[k] && s.picks[k].allow[0];
  if (one('captionEntrance')) { locks.captionEntrance = one('captionEntrance'); args.push('--caption-entrance', one('captionEntrance')); }
  if (one('captionStyle')) args.push('--style', one('captionStyle'));
  if (one('look')) args.push('--look', one('look'));
  if (one('theme')) args.push('--theme', one('theme'));
  if (one('titleLayer') || fallback) args.push('--title-layer', one('titleLayer') || 'behind');
  { const c = titleColors(s.reference) || (fallback && require('../look.cjs').editorDefaults.colors); if (c) args.push('--title-colors', c); }
  { const r = FMT.rolesArg(s); if (r) args.push('--title-roles', r); }
  { const m = gated() && RFX.titleMix(s); if (m) args.push('--title-mix', m); notes.push(...RFX.warnings(s)); }
  if (one('titleEffect')) args.push('--title-effect', one('titleEffect'));
  if (one('titleExit')) args.push('--title-exit', one('titleExit'));
  if (!one('titleEffect') && s.picks.titleEffect?.deny?.length) args.push('--title-effect', 'none');
  if (s.picks.titleExit?.deny?.length) locks.noTitleExits = s.picks.titleExit.deny;
  if (s.keyWords && s.keyWords !== 'off') args.push('--key-words', s.keyWords);
  if (fontRolesArg(s) !== 'none') args.push('--font-roles', fontRolesArg(s));
  else if (fallback && !one('font')) args.push('--font-roles',require('../look.cjs').editorDefaults.fontRoles);
  const timing = s.transitionsWhen || (gated() ? whenOf(s) : null);
  if (timing && timing !== 'every-cut') args.push('--transitions-when',timing);
  if (s.finishWhen && s.finishWhen !== 'none') args.push('--finish-when', s.finishWhen, '--finish-ids', ((s.picks.finish && s.picks.finish.allow) || []).join(',') || 'none');
  // fonts: yours, unless a reference's style is being copied (Recreate, Copy the look, a saved look) and you have not
  // picked a font since. Then the font the teardown matched is used and an older pick is never sent.
  { const mine = (s.picks.font && s.picks.font.allow) || [], fonts = mine.filter(f => f !== 'theme'), copied = gated() && copiesLook(s);
    if (copied && !s.fontLock) { if (mine.length) notes.push('fonts: the reference sets them; pick a font on Text and graphics to use yours instead'); }
    else if (fonts.length) args.push('--fonts', fonts[fonts.length - 1]); // one pair: the newest pick (a video saved with several cycled them per title)
    else if (copied && mine.includes('theme')) args.push('--fonts', 'theme'); }
  if (one('beatSync') === 'no-beat-sync') args.push('--no-beat-sync');
  args.push(...boostArgs(s), ...serifArgs(s));
  const ed = s.picks.editing || { allow: [], deny: [] }, on = id => ed.allow.includes(id), off = id => ed.deny.includes(id);
  if (on('cards-auto') || on('colour-card') || on('chapter-card')) args.push('--cards', 'auto');
  if (off('cards-auto') || (off('colour-card') && off('chapter-card'))) { args.push('--cards', 'off'); locks.cards = false; }
  if (s.pace.punch === 'off' || off('punch')) { args.push('--no-punch'); locks.punch = false; }
  if (MOTIONS.includes(s.pace.motion)) args.push('--motion', s.pace.motion);
  // the point of the video (kit/studio/point.mjs): the engine leans its big caption word and a look's stickers on it
  if (s.point) args.push('--goal', s.point);
  args.push(...safeArgs(s));
  // the B-roll brain (kit/brain.cjs): on by default (settings.mjs brainOn), never in repo mode, which plans its own B-roll
  if (gated() && brainOn(s)) args.push('--brain');
  if (pickedType(s)) args.push('--content-type', pickedType(s)); // read by the brain; not set, it guesses
  if (s.pace.energy) args.push('--energy', s.pace.energy); // read by the brain; without it, it only marks the draft as changed
  // an ad with no pacing of your own stays Very tight (server.mjs pacingFor): a trim the energy filled is not your choice
  const adOurs = (s.output || {}).goal === 'ad' && s.brainSet && s.brainSet['pace.tighten'] === s.pace.tighten;
  if (s.pace.tighten === 'off' || off('tighten')) args.push('--no-tighten');
  else if (typeof s.pace.tighten === 'number' && !adOurs) args.push('--tighten', String(s.pace.tighten));
  else if (on('tighten')) args.push('--tighten', '0.3');
  if (s.sound.sfx === 'cuts') args.push('--sfx', 'cuts'); // whooshes on cuts, no clicks on phrases
  if (s.sound.sfx === 'off') { args.push('--no-sfx'); locks.sfx = false; }
  if (s.sound.cap === 'off' || off('sfx-cap')) args.push('--no-sfx-cap');
  args.push(...GA.args(s)); // the grade darker or stronger in their words (kit/studio/grade-ask.mjs), in every shot's own finish
  if (s.sound.sfx !== 'off' && on('sfx-map')) args.push('--sfx-map'); else if (off('sfx-map')) args.push('--no-sfx-map');
  // the bed: music.bed only (the music panel shows the one the draft uses). none = no bed, even when the pack has one.
  const bed = s.music.bed !== 'auto' && s.music.bed !== 'none' && s.music.bed !== 'upload' ? s.music.bed : null;
  if (s.music.bed === 'upload' && s.music.upload) args.push('--bed', s.music.upload);
  else if (bed) args.push('--bed', bed);
  else if (s.music.bed === 'none') args.push('--no-bed');
  else if (s.music.energy) args.push('--music-energy', s.music.energy);
  if (Array.isArray(s.pace.keepPauses) && s.pace.keepPauses.length) args.push('--keep-pauses', s.pace.keepPauses.join(','));
  if (s.asIs) args.push('--as-is');
  if (s.keepEnds) args.push('--keep-ends');
  if (s.wide) args.push('--canvas', '1920x1080');
  // your words and brand logos (kit/glossary.cjs, kit/brands.cjs), short enough for any command line
  if (Array.isArray(s.glossary) && s.glossary.length) args.push('--glossary', s.glossary.map(e => `${e.heard.join(' | ')} = ${e.say}${e.after && e.after.length ? ' after ' + e.after.join(', ') : ''}`).join('; '));
  if (Array.isArray(s.brands) && s.brands.length) args.push('--brands', JSON.stringify(brandFiles(s)));
  { const ex = SZ.exportArg(s); if (ex) args.push('--export', ex); }
  const fx = s.picks.effect ? s.picks.effect.allow.filter(x => !s.picks.effect.deny.includes(x)) : [];
  if (fx.length) notes.push(`effects for the effects pass: ${fx.join(', ')} (run after the reel; needs the effects pass set up)`);
  if ((s.picks.effect || {}).deny?.length) notes.push(`forbidden effects: ${s.picks.effect.deny.join(', ')}`);
  const errs = L.validate(locks);
  const lockString = lockStringOf(locks);
  if (lockString) args.push('--lock', lockString);
  return { args, locks, lockString, notes, conflicts, effects: fx, errs, bed: s.music.bed === 'upload' ? (s.music.upload ? basename(s.music.upload) : null) : s.music.bed };
}
const KEBAB = { noTitleExits: 'no-title-exits', maxTitles: 'max-titles', titleWords: 'title-words', captionEntrance: 'caption-entrance' };
export function lockStringOf(l) {
  const parts = [];
  for (const [k, v] of Object.entries(l || {})) {
    if (k === 'graphics') { if (v.allow) parts.push('graphics=' + v.allow.join(',')); if (v.deny) parts.push('no-graphics=' + v.deny.join(',')); continue; }
    parts.push(`${KEBAB[k] || k}=${Array.isArray(v) ? v.join(',') : v === false ? 'off' : v === true ? 'on' : v}`);
  }
  return parts.join('; ');
}

// ---------- reference ----------
// kit/studio/reference.mjs: extract, referenceLook, influencePack and the rest of what a reference gives Studio
export * from './reference.mjs';
// Motion strength, the one control on the Motion layer. It sizes the camera moves a reference or a saved look
// brings, so it is shown only when one is in use. Medium unless you pick another.
export const MOTIONS = ['subtle', 'medium', 'strong'], MOTION_DEFAULT = 'medium';
export function motionOf(s) {
  const ref = s.reference && s.reference.mode && s.reference.mode !== 'off' && (s.reference.extracted || s.reference.file || s.reference.url);
  return { value: MOTIONS.includes(s.pace && s.pace.motion) ? s.pace.motion : MOTION_DEFAULT, on: !!(ref || s.styleLook),
    options: [{ id: 'subtle', label: 'Subtle' }, { id: 'medium', label: 'Medium' }, { id: 'strong', label: 'Strong' }] };
}
import * as VP from './wizard/plan.mjs';
import { colorSig, titleColors, REF_PARTS, refParts, referencePicks, setReferenceLook, copiesStyle, clearFontPick, refEntrancesOnly, dropRefEntrances, useReferenceLook, styleKey, boostOf, boostArgs, ownLook } from './reference.mjs';

// is a reference's look being copied: Recreate, Copy the look, or a saved look with no reference in use
export const copiesLook = s => copiesStyle(s.reference) || (!!s.styleLook && !(s.reference && s.reference.mode !== 'off' && s.reference.extracted));
// a pack whose style must sit inside its locks (pack validate refuses a style transition outside them)
export function fitStyle(pack) {
  const l = pack.locks || {}, st = pack.style || (pack.style = {});
  let base = {}; try { base = require('../preset.cjs').load(pack.extends) || {}; } catch {}
  const tr = st.transition || base.transition;
  if (l.transitions && tr && !l.transitions.includes(tr)) st.transition = l.transitions[0];
  if (l.titles && !st.entranceOrder && base.entranceOrder) st.entranceOrder = base.entranceOrder.slice();
  if (l.finishes && !st.finishPool && base.finishPool) st.finishPool = base.finishPool.slice();
  if (l.titles && st.entranceOrder) { st.entranceOrder = st.entranceOrder.filter(e => l.titles.includes(e)); if (!st.entranceOrder.length) st.entranceOrder = l.titles.slice(); }
  if (l.finishes && st.finishPool) { st.finishPool = st.finishPool.filter(f => l.finishes.includes(f)); if (!st.finishPool.length) delete st.finishPool; }
  if (l.finishes && st.finish && typeof st.finish === 'string' && !l.finishes.includes(st.finish)) delete st.finish;
  if (pack.weights && pack.weights.transitions && l.transitions) { const w = {}; for (const t of l.transitions) w[t] = pack.weights.transitions[t] || 1; pack.weights.transitions = w; }
  return pack;
}

// ---------- effects pass plan ----------
// Picked effects that need no copy of their own, one per beat window after the hook, in the order picked.
// when (the builder's presenter timing, { <effect id>: 'whole' | 'hook' | 'key-moments' }) keeps an effect to the beats
// of those sections (choices.json beats carry the kit/sections.cjs tag): hook = the hook's beats, key moments = the
// hook, the call to action and the big punches. An effect with no beat left in its sections is left unplaced.
export function fxPlan(choices, effects, when = {}) {
  const cat = catalog(), fxcat = JSON.parse(readFileSync(join(ROOT, 'effects', 'catalog.json'), 'utf8'));
  const by = Object.fromEntries(fxcat.effects.map(e => [e.name, e]));
  const usable = effects.filter(id => by[id] && !(by[id].required || []).length && !by[id].needsCustomText);
  const skipped = effects.filter(id => !usable.includes(id));
  const beats = (choices && choices.beats || []).filter(b => b.end - b.start >= 1.2);
  const fits = (b, k, w) => (w === 'hook' ? b.section === 'hook' : w === 'cta' ? b.section === 'cta' : w === 'hook-cta' ? ['hook', 'cta'].includes(b.section)
    : w === 'key-moments' ? ['hook', 'cta'].includes(b.section) || !!b.bigPunch : k > 0);
  // the narrowest timings first, so an effect for the whole video never takes the only hook beat; all whole = as before
  const RANK = { hook: 0, cta: 1, 'hook-cta': 2, 'key-moments': 3 }, order = usable.map((id, i) => [id, i]).sort((a, b) => (RANK[when[a[0]]] ?? 9) - (RANK[when[b[0]]] ?? 9) || a[1] - b[1]).map(x => x[0]);
  const out = [], used = new Set(), unplaced = [];
  for (const id of order) {
    const w = when[id] || 'whole', k = beats.findIndex((b, j) => !used.has(j) && fits(b, j, w));
    if (k < 0) { unplaced.push(id); continue; }
    used.add(k); const b = beats[k], e = by[id], d = Math.min(Math.max(e.duration ? e.duration[0] : 2, 1), b.end - b.start - 0.2);
    out.push({ fx: id, start: +(b.start + 0.1).toFixed(2), end: +(b.start + 0.1 + d).toFixed(2), ...(w !== 'whole' ? { when: w } : {}) });
  }
  out.sort((a, b) => a.start - b.start);
  return { plan: { effects: out }, skipped, unplaced, cat: !!cat };
}

// ---------- vibes: plain words to picks, without a model ----------
// A small keyword table (kit/studio/vibes.json) plus exact names: "no glitch", "use whip", "typewriter titles".
export function vibes(text, s, cat = catalog()) {
  const V = JSON.parse(readFileSync(join(STUDIO, 'vibes.json'), 'utf8'));
  const t = ' ' + String(text).toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ') + ' ';
  const patch = { picks: {} }, said = [];
  // when several vibes name a pack, the one said last wins (and only it is reported)
  const at = v => Math.max(...v.words.map(w => t.lastIndexOf(' ' + w + ' ')));
  const packVibes = V.vibes.filter(v => v.pack && at(v) >= 0).sort((a, b) => at(a) - at(b));
  const lastPack = packVibes.length ? packVibes[packVibes.length - 1] : null;
  for (const v of V.vibes) if (v.words.some(w => t.includes(' ' + w + ' '))) {
    if (v.pack && v !== lastPack) { if (v.energy) patch.music = { ...(patch.music || {}), energy: v.energy }; said.push(v.say.replace(/^the [a-z-]+ pack( with)?/, '').trim() || 'energy ' + v.energy); continue; }
    if (v.pack) patch.pack = v.pack;
    if (v.energy) patch.music = { ...(patch.music || {}), energy: v.energy };
    if (v.pace) patch.pace = { ...(patch.pace || {}), ...v.pace };
    for (const [ref, how] of Object.entries(v.picks || {})) patch.picks[ref] = how;
    said.push(v.say);
  }
  const NEG = ['no', 'without', 'not', 'never', 'forbid', 'skip', 'avoid', 'lose', 'drop', 'ban'];
  // clauses, so "no glitch, typewriter titles" forbids glitch and picks typewriter
  const clauses = String(text).toLowerCase().split(/[,.;!?]|\band\b|\bbut\b|\bplus\b/).map(c => ' ' + c.replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ').trim() + ' ');
  const AMBIG = ['cut', 'film', 'pop', 'theme', 'warm', 'cool', 'blur', 'zoom', 'wipe', 'tap', 'drop', 'flash', 'push', 'slice', 'wind', 'clock', 'distance', 'modern', 'classic', 'front', 'behind', 'auto', 'swipe', 'noise', 'moody', 'orbit', 'timeline', 'messages', 'highlight', 'ticker', 'versus', 'lineup'];
  const vibePicks = new Set(Object.keys(patch.picks)), ORDER = ['transition', 'entrance', 'graphic', 'finish', 'effect', 'captionStyle', 'captionEntrance', 'look', 'font', 'theme', 'bed'];
  for (const c of clauses) { const hits = []; for (const it of Object.values(cat.items)) {
    if (it.mode === 'info' || it.id.length < 3) continue;
    const name = ' ' + it.id.replace(/-/g, ' ') + ' ', idx = c.indexOf(name) >= 0 ? c.indexOf(name) : c.indexOf(' ' + it.id + ' ');
    if (idx < 0) continue;
    const kindWord = { transition: 'transitions?|cuts?|seams?', finish: 'grade|finish|look', entrance: 'titles?|entrances?', captionEntrance: 'captions?|words?', captionStyle: 'captions?', effect: 'effects?', graphic: 'graphics?|cards?', look: 'look', theme: 'theme', font: 'fonts?', bed: 'music|bed|track' }[it.kind] || 'x^';
    if ((AMBIG.includes(it.id) || V.vibes.some(v => v.words.includes(it.id))) && !new RegExp(`${it.id}\\s+(${kindWord})\\b`).test(c)) continue;
    hits.push({ it, idx, typed: new RegExp(`${it.id.replace(/-/g, '[ -]')}\\s+(${kindWord})\\b`).test(c) });
  }
  for (const h of hits) {
    const same = hits.filter(x => x.it.id === h.it.id);
    if (same.length > 1) { const typed = same.filter(x => x.typed); const keep = typed.length ? typed : same.slice().sort((a, b) => ORDER.indexOf(a.it.kind) - ORDER.indexOf(b.it.kind)).slice(0, 1); if (!keep.includes(h)) continue; }
    const it = h.it, before = c.slice(0, h.idx).trim().split(' ');
    const how = before.some(w => NEG.includes(w)) ? 'deny' : 'allow';
    if (how === 'deny' && it.mode === 'one') continue;
    if (patch.picks[it.ref] === undefined || vibePicks.has(it.ref)) { if (vibePicks.has(it.ref)) { vibePicks.delete(it.ref); } patch.picks[it.ref] = how; said.push(`${how === 'deny' ? 'no' : 'use'} ${it.kind} ${it.id}`); }
  } }
  // "use the transitions from this reference but calmer": the reference's picks for the kinds named, under the vibe words
  const ex = s && s.reference && s.reference.extracted;
  if (ex && /\b(reference|ref|that video|this video|the link|that reel|this reel|that one)\b/.test(t)) {
    const KW = [['transition', /\b(transitions?|cuts?|seams?)\b/], ['entrance', /\b(titles?|entrances?|text)\b/], ['captionStyle', /\b(captions?|subtitles?)\b/], ['finish', /\b(grade|grading|finish(es)?|colou?rs?)\b/],
      ['graphic', /\b(graphics?|stickers?)\b/], ['effect', /\beffects?\b/], ['bed', /\b(music|song|track|bed)\b/], ['beatSync', /\b(beats?|rhythm)\b/]];
    const kinds = KW.filter(([, re]) => re.test(t)).map(([k]) => k);
    const all = /\b(everything|style|look|all of it|same)\b/.test(t) || !kinds.length;
    const rp = referencePicks(ex, all ? null : kinds, cat);
    let n = 0; for (const [ref, how] of Object.entries(rp)) if (patch.picks[ref] === undefined) { patch.picks[ref] = how; n++; }
    if (n) said.push(`from the reference: ${all ? 'its look' : kinds.join(', ')} (${n} pick${n > 1 ? 's' : ''})`);
  }
  if (!Object.keys(patch.picks).length) delete patch.picks;
  return { patch, said };
}

// ---------- jobs ----------
export function jobDir(s) { return s.job ? join(ROOT, 'jobs', s.job) : null; }
export function outputsOf(s) {
  const d = jobDir(s); if (!d || !existsSync(d)) return [];
  return SZ.sortFiles(readdirSync(d).filter(SZ.isReel)).map(f => `jobs/${s.job}/${f}`);
}

// ---------- videos: start fresh, open a past one ----------
// A "video" is a job. Starting fresh never deletes a file: the old job's footage (inbox/studio/<job>), renders and
// reel-vN.build snapshots stay where they are, and its session is saved to jobs/.studio/videos/<job>.json so opening
// it again puts you back where you were. What carries over: your words (glossary) and the counters; with
// keepLook, the look too (pack, picks, music, sound, pace, export, brand logos, the saved style look). Keys, settings and the agent
// connection live in other files and are never touched here.
export const LOOK_KEYS = ['pack', 'picks', 'music', 'sound', 'pace', 'export', 'sizes', 'brands', 'styleLook', 'boost', 'serifI', 'titles', 'keyWords', 'fontRoles', 'transitionsWhen', 'finishWhen', 'videoPlan'];
// prompter: the latest script sent to the recorder's teleprompter (POST /api/prompter); a new video keeps it
const KEEP_KEYS = ['format', 'version', 'rev', 'updated', 'chatSeq', 'refSeq', 'importSeq', 'commentSeq', 'videoSeq', 'glossary', 'prompter', 'effort'];
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|mkv)$/i;
export const videosDir = () => join(stateDir(), 'videos');
const videoPath = job => join(videosDir(), job + '.json');
export const jobName = raw => String(raw || '').trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 49).replace(/-+$/, '');
const clone = x => JSON.parse(JSON.stringify(x));
// the part of a session that belongs to its video (everything but your words and the counters)
export function videoSession(s) { const o = {}; for (const [k, v] of Object.entries(s)) if (!KEEP_KEYS.includes(k)) o[k] = clone(v); o.task = null; o.savedAt = new Date().toISOString(); return o; }
export function saveVideo(s) {
  if (!s.job || !JOB_RE.test(s.job)) return null;
  mkdirSync(videosDir(), { recursive: true });
  const f = videoPath(s.job); writeWhole(f, JSON.stringify(videoSession(s), null, 2)); // as save() does
  return f;
}
export function savedVideo(job) { try { return JOB_RE.test(job) ? JSON.parse(readFileSync(videoPath(job), 'utf8')) : null; } catch { return null; } }
// a clean board for a new job, built from s (s is changed in place and returned)
export function freshSession(s, { job = null, keepLook = true } = {}) {
  const d = defaultState(), keep = {};
  for (const k of KEEP_KEYS) if (s[k] !== undefined) keep[k] = s[k];
  const mine = keepLook ? ownLook(s) : null; // after a Recreate or Copy the look, your own look, not the reference's
  const look = {}; if (keepLook) for (const k of LOOK_KEYS) if (mine[k] !== undefined) look[k] = clone(mine[k]);
  // Keep my look keeps a Look you chose, No Look too. Our Cinematic, or a video that never chose one, starts on ours again.
  // noLook: the No Look you chose rides along (lookPicked does not, it is per video); picks of your own are a look too
  const picked = Object.entries(look.picks || {}).some(([k, v]) => k !== 'font' && v && ((v.allow || []).length || (v.deny || []).length));
  const ours = (s.lookAuto && s.pack === d.pack) || (!s.pack && !s.styleLook && !s.lookPicked && !s.noLook && !picked && !(mine && (mine.pack || mine.styleLook)));
  if (ours) delete look.pack;
  // what the energy filled (brain-defaults.mjs brainSet) is not your look: it goes back to Auto, so the next video's energy sets it
  dropFilled(look, s.brainSet);
  if (look.videoPlan) look.videoPlan = { ...look.videoPlan, notes: '', ...(look.videoPlan.content ? { content: { ...look.videoPlan.content, type: null } } : {}) }; // your notes and the kind of video were for that video
  for (const k of Object.keys(s)) delete s[k];
  Object.assign(s, d, keep, look, { job: job || null, keepLook: !!keepLook });
  if (keepLook && !ours) { delete s.lookAuto; if (!s.pack && !s.styleLook) s.noLook = true; }
  clearFontPick(s); // a font pick belongs to the video it was made for: it never rides into the next one
  // Clip-specific pause exceptions are edit decisions, not a reusable pace setting.
  if (s.pace.keepPauses) delete s.pace.keepPauses;
  return s;
}
// the footage identity a draft is tied to (order matters). Used to hide a leftover jobs/<job>/build
// when the user has started a new edit on the same job.
export const footageKey = s => JSON.stringify([s.footage || [], s.clips || null]);
export const takeNames = s => (s.footage || []).map(f => String(f).split(/[/\\]/).pop());
// the draft and footage identity to stamp on existing reels before the board's footage changes
export function draftStamp(s) {
  return { key: (s.drafted && s.drafted.key) || ('take:' + footageKey(s)), footage: footageKey(s), takes: takeNames(s), from: (s.drafted && s.drafted.from) || null };
}
function versionOfReel(f) { return +(String(f).match(/reel(?:-fx)?-v(\d+)/) || [0, 0])[1] || 0; }
// what reel-vN.settings.json and reel-vN.build/meta.json say this render was made from
export function outputIdentity(job, v) {
  const dir = join(ROOT, 'jobs', job);
  let settings = null, meta = null, mtime = 0;
  try { settings = JSON.parse(readFileSync(join(dir, `reel-v${v}.settings.json`), 'utf8')); } catch {}
  try { meta = JSON.parse(readFileSync(join(dir, `reel-v${v}.build`, 'meta.json'), 'utf8')); } catch {}
  try { mtime = statSync(join(dir, `reel-v${v}.mp4`)).mtimeMs; } catch {}
  return { v, settings, meta, key: (settings && settings.key) || (meta && meta.key) || null, footage: (settings && settings.footage) || (meta && meta.footage) || null, takes: (settings && settings.takes) || (meta && meta.takes) || [], from: (settings && settings.from) || (meta && meta.from) || null, mtime };
}
// write the draft key onto existing reels that do not have one yet, so Finish can hide them when the
// footage changes and the Outputs library can name the source take and draft. Never moves or deletes a file.
export function tagJobOutputs(s, stamp = draftStamp(s)) {
  if (!s || !s.job || !stamp) return 0;
  const dir = jobDir(s); if (!dir || !existsSync(dir)) return 0;
  let files = []; try { files = readdirSync(dir); } catch { return 0; }
  const vs = [...new Set(files.map(f => versionOfReel(f)).filter(Boolean))];
  let n = 0;
  for (const v of vs) {
    const id = outputIdentity(s.job, v);
    if (id.key) continue;
    const st = { ...(id.settings || { version: v, job: s.job }), key: stamp.key, footage: stamp.footage, takes: stamp.takes, from: stamp.from || (id.settings && id.settings.from) || null };
    if (!st.at) { try { st.at = statSync(join(dir, `reel-v${v}.mp4`)).mtime.toISOString(); } catch { st.at = new Date().toISOString(); } }
    try { writeFileSync(join(dir, `reel-v${v}.settings.json`), JSON.stringify(st, null, 1)); n++; } catch {}
    const metaDir = join(dir, `reel-v${v}.build`);
    if (existsSync(metaDir)) {
      try { writeFileSync(join(metaDir, 'meta.json'), JSON.stringify({ ...(id.meta || {}), key: stamp.key, footage: stamp.footage, takes: stamp.takes, ...(st.from ? { from: st.from } : {}) }, null, 1) + '\n'); } catch {}
    }
  }
  return n;
}
// true when this reel was rendered from the current draft. Match on the key saved in reel-vN.settings.json
// or reel-vN.build/meta.json. Untagged older reels only count when there is no current draft key, or the
// file was written at or after this draft.
export function outputMatchesDraft(s, ident, wantKey) {
  if (!s || !ident || !draftIsCurrent(s)) return false;
  if (ident.key) return ident.key === wantKey;
  if (ident.footage) return ident.footage === footageKey(s) && (!wantKey || wantKey === 'take:' + footageKey(s));
  if (!s.drafted || !s.drafted.key) return true;
  if (s.drafted.at && ident.mtime && ident.mtime >= s.drafted.at - 2000) return true;
  return false;
}
// false when the session says the on-disk draft is leftover (a new upload, or footage that no longer
// matches). When drafted was never set, a build folder still counts, so older tests and jobs stay valid.
export function draftIsCurrent(s) {
  if (!s || s.draftStale) return false;
  if (!s.drafted || !s.drafted.key) return true;
  const k = s.drafted.key;
  if (k.startsWith('take:') && k !== 'take:' + footageKey(s)) return false;
  return true;
}
// true when this board already has an edit, or leftover b-roll, so adding footage should start fresh.
export function hasEdit(s) {
  if ((s.footage || []).length) return true;
  if (s.cut || s.drafted || s.cleanup || s.lockedAtDraft || s.output) return true;
  if (s.asIs || (s.pieces && Object.keys(s.pieces).length) || (s.lines && Object.keys(s.lines).length)) return true;
  const b = s.job && (s.broll || {})[s.job];
  if (b && (Object.keys(b.slots || {}).length || Object.keys(b.ideas || {}).length || (b.marks || []).length || (b.cutins || []).length)) return true;
  // a reference on its own is not an edit: picking a reference, then adding your take, keeps the reference
  return false;
}
// hide leftover spots and the on-disk draft without deleting any file
export function clearBrollTimeline(s) {
  if (s.job && s.broll && s.broll[s.job]) {
    const b = s.broll[s.job];
    b.slots = {}; b.ideas = {}; b.marks = []; b.cutins = []; b.removed = []; // removed shots are kept by time: new footage has new times
    delete b.undo; delete b.pickTold; // and what was said about them (kit/studio/chat-notes.mjs picked)
  }
  s.drafted = null;
  s.draftStale = true;
  delete s.lockedAtDraft;
  return s;
}
// start a fresh edit on this job: cuts, pieces, b-roll spots, notes (reference), draft and render
// state go; the look stays only with keepLook. Footage, the job name, your words, chat, takes, transcripts and
// files on disk stay. The app only calls this with keepStart now; the tests still use the full reset.
// keepStart (new footage on the same video, 1.32.1): what you chose on Start stays too: the look as it is, the
// reference and its mode, and the point. Only the cuts, b-roll and the draft go.
export function resetEdit(s, { keepLook = s.keepLook === true, keepStart = false } = {}) {
  const d = defaultState();
  if (keepStart) keepLook = true;
  else if (keepLook) { const mine = ownLook(s); if (mine !== s) for (const k of LOOK_KEYS) { if (mine[k] !== undefined) s[k] = clone(mine[k]); else delete s[k]; } } // your look, not the reference's
  s.cut = null;
  s.lines = {};
  delete s.pieces;
  delete s.topics;
  clearBrollTimeline(s);
  delete s.cleanup;
  s.output = null;
  if (!keepStart) {
    s.point = ''; // the point belongs to the video that was on the board
    s.contentType = null; if (s.videoPlan && s.videoPlan.content) s.videoPlan.content.type = null; // and so does the kind of video
    s.reference = clone(d.reference);
    clearFontPick(s); // and so does the font picked for it
    delete s.undoRef;
  }
  delete s.lastChange; // its Undo belongs to the old video
  s.finish = clone(d.finish);
  delete s.asIs; delete s.keepEnds; delete s.noBroll;
  if (s.pace && s.pace.keepPauses) delete s.pace.keepPauses;
  if (!keepLook) {
    s.pack = d.pack;
    s.picks = {};
    s.music = clone(d.music);
    s.sound = clone(d.sound);
    s.pace = clone(d.pace);
    delete s.brainSet; // what the energy filled went with them (kit/studio/brain-defaults.mjs)
    s.export = d.export;
    s.sizes = [];
    delete s.brands;
    s.styleLook = null;
    s.boost = null;
  }
  return s;
}
export function footageResetNote() {
  return 'Started a fresh edit for this footage. Your look, your reference and your point are kept. Cuts, b-roll and the draft are cleared. Earlier reels stay in Outputs. Use New video if you want this as its own job.';
}
// stamp: the draft identity from before the footage list changed, so earlier reels keep their own key
export function onFootageAdded(s, { hadEdit, stamp } = {}) {
  if (stamp) tagJobOutputs(s, stamp);
  const had = hadEdit === undefined ? hasEdit(s) : hadEdit;
  if (had) { resetEdit(s, { keepStart: true }); return true; }
  clearBrollTimeline(s);
  return false;
}
// add a talking-head file to the current job. If the board already had an edit, starts a fresh one.
// Never deletes a file. Returns { added, reset, note }.
export function addFootage(s, relp) {
  const path = slash(relp);
  if ((s.footage || []).includes(path)) return { added: false, reset: false, note: null };
  const had = hasEdit(s);
  const stamp = draftStamp(s);
  s.footage = [...(s.footage || []), path];
  s.clips = null;
  const reset = onFootageAdded(s, { hadEdit: had, stamp });
  return { added: true, reset, note: reset ? footageResetNote() : null };
}
export function onFootageListChanged(s, { added = false, hadEdit = false, stamp } = {}) {
  if (stamp) tagJobOutputs(s, stamp);
  if (added && hadEdit) return onFootageAdded(s, { hadEdit: true });
  clearBrollTimeline(s);
  return false;
}
// what a past job has on disk when Studio never saved its session (an older install, or a job made with npm run reel)
export function videoFromDisk(job) {
  const inbox = join(ROOT, 'inbox', 'studio', job), footage = [];
  if (existsSync(inbox)) for (const f of readdirSync(inbox).sort()) if (VIDEO_EXT.test(f)) footage.push(`inbox/studio/${job}/${f}`);
  const takes = join(inbox, 'takes');
  if (existsSync(takes)) for (const f of readdirSync(takes).sort()) if (/^take-\d+\.mp4$/.test(f)) footage.push(`inbox/studio/${job}/takes/${f}`);
  const clips = !footage.length && existsSync(join(ROOT, 'jobs', job, 'clips', 'clips.json')) ? `jobs/${job}/clips` : null;
  return { footage, clips };
}
// open a past job: its saved session, or what is on disk. The look stays as it is when nothing was saved.
export function openSession(s, job) {
  const saved = savedVideo(job);
  if (saved) {
    const keep = {}; for (const k of KEEP_KEYS) if (s[k] !== undefined) keep[k] = s[k];
    for (const k of Object.keys(s)) delete s[k];
    const d = defaultState();
    Object.assign(s, d, saved, keep, { job, task: null, reference: { ...d.reference, ...(saved.reference || {}) } });
    if (!saved.lookAuto) delete s.lookAuto;
    delete s.savedAt;
    return { restored: true };
  }
  freshSession(s, { job, keepLook: true });
  Object.assign(s, videoFromDisk(job));
  return { restored: false };
}
const mtime = p => { try { return statSync(p).mtimeMs; } catch { return 0; } };
// every past video: jobs/<job>, inbox/studio/<job> and saved sessions, newest first, with how many reels each has
export function listVideos(current = null, { limit = Infinity } = {}) {
  const names = new Set();
  const add = (dir, strip) => { if (!existsSync(dir)) return; for (const e of readdirSync(dir, { withFileTypes: true })) { const n = strip ? e.name.replace(/\.json$/, '') : e.name; if ((strip ? e.isFile() && e.name.endsWith('.json') : e.isDirectory()) && JOB_RE.test(n)) names.add(n); } };
  add(join(ROOT, 'jobs'), false); add(join(ROOT, 'inbox', 'studio'), false); add(videosDir(), true);
  if (current) names.add(current);
  const out = [];
  for (const job of names) {
    const saved = savedVideo(job);
    const at = Math.max(mtime(join(ROOT, 'jobs', job)), mtime(join(ROOT, 'inbox', 'studio', job)), saved && saved.savedAt ? Date.parse(saved.savedAt) || 0 : 0);
    const outs = outputsOf({ job }), outputs = outs.length;
    const footage = saved ? (saved.footage || []).length : videoFromDisk(job).footage.length;
    // newest: the newest render (the list shows a frame of it)
    out.push({ job, at: at ? new Date(at).toISOString() : null, outputs, newest: outs[0] || null, footage, saved: !!saved, current: job === current });
  }
  out.sort((a, b) => (b.current - a.current) || (Date.parse(b.at || 0) || 0) - (Date.parse(a.at || 0) || 0) || a.job.localeCompare(b.job));
  return out.slice(0, limit);
}
// Persisted work which still owns this board. Used by the server and by MCP when Studio is closed.
// a reference link in the queue that is being read (kit/studio/server.mjs runs these in their own lane)
export const REF_READING = ['queued', 'downloading', 'tearing'], REF_BUSY = 'A reference link is still downloading';
const refRunning = s => ((s.reference && s.reference.queue) || []).filter(x => x.status === 'downloading' || x.status === 'tearing');
// refOk: a reference still reading does not count (the first video of a session carries the reference along)
export function videoBusy(s, { refOk = false } = {}) {
  if (s.task && s.task.status === 'running') return `A ${s.task.kind || 'task'} is running`;
  if (!refOk && refRunning(s).length) return REF_BUSY;
  if ((s.imports || []).some(x => x.status === 'downloading')) return 'A footage link is still downloading';
  if ((s.takes || []).some(t => t.status === 'recording' || t.status === 'converting')) return 'A take is still being saved';
  if (Object.values(s.tx || {}).some(x => x && x.status === 'running')) return 'A transcript is still running';
  if (Object.values(s.broll || {}).some(b => b && (b.gens || []).some(g => g.status === 'running'))) return 'A B-roll clip is still generating';
  return null;
}
// work Studio was doing when it last stopped can never finish: mark it, so it does not block switching videos forever
// a file teardown that failed, was cancelled or was cut off: the file is still here to break down again. Left as
// "running" it would refuse every Recreate draft (kit/studio/server.mjs refWait). True when it changed something.
export function settleReference(s) {
  const r = s.reference; if (!r || r.status !== 'running') return false;
  r.status = r.extracted ? 'ready' : r.file ? 'uploaded' : 'none'; if (r.stages) r.stages = failView(r.stages); return true;
}
export function settleStale(s) {
  let n = 0; const stop = (x, status, error) => { Object.assign(x, { status, ...(error ? { error } : {}) }); n++; };
  if (settleReference(s)) n++;
  if (s.task && s.task.status === 'running') stop(s.task, 'cancelled');
  for (const x of s.imports || []) if (x.status === 'downloading') stop(x, 'failed', 'Studio stopped during this download');
  for (const x of refRunning(s)) { stop(x, 'failed', 'Studio stopped while reading this reference'); if (x.stages) x.stages = failView(x.stages); }
  for (const x of Object.values(s.tx || {})) if (x && x.status === 'running') stop(x, 'failed', 'Studio stopped during this transcript');
  for (const b of Object.values(s.broll || {})) for (const g of (b && b.gens) || []) if (g.status === 'running') stop(g, 'failed', 'Studio stopped while this was generating');
  return n;
}
const taken = j => existsSync(join(ROOT, 'jobs', j)) || existsSync(join(ROOT, 'inbox', 'studio', j)) || !!savedVideo(j);
export function freeName(base) { if (!taken(base)) return base; for (let i = 2; i < 1000; i++) { const n = `${base.slice(0, 44)}-${i}`; if (!taken(n)) return n; } return base.slice(0, 40) + '-' + Date.now().toString(36); }
// A video we named by date (video-2026-11-28) takes its name from the repo it is about, or from the point line, once
// there is one. Only while the video is still new (never drafted or rendered, nothing running), so no build is left
// under the old name: the footage folder moves and every path in the session follows. Returns the new name or null.
const AUTO_RE = /^video-\d{4}-\d{2}-\d{2}(-\d+)?$/;
export function nameFrom(s) {
  const c = s.videoPlan && s.videoPlan.content, repo = c && c.repoFeature && (c.repos || [])[0];
  return jobName(repo ? String(repo).replace(/\/+$/, '').split('/').pop() : String(s.point || '').split(/\s+/).slice(0, 5).join(' ')).slice(0, 40).replace(/-+$/, '');
}
export function autoName(s) {
  if (!s.job || !AUTO_RE.test(s.job)) return null;
  const base = nameFrom(s), old = s.job;
  // shortcut: once the words of a take are read (the Cut step) the name stays, the transcript cache is kept by path; move the cache too if late renames matter
  if (!base || !JOB_RE.test(base) || s.drafted || s.cut || Object.keys(s.tx || {}).length || (s.outputs || []).length || NOTES.more(old) || videoBusy(s)) return null;
  if (s.reference && (s.reference.file || s.reference.out)) return null; // its breakdown folder carries the video's name (teardown/studio-<video>) and does not move
  const job = freeName(base), from = join(ROOT, 'inbox', 'studio', old);
  try { if (existsSync(from)) renameSync(from, join(ROOT, 'inbox', 'studio', job)); NOTES.follow(old, job); } catch { return null; }
  const next = JSON.parse(JSON.stringify(s).split(`inbox/studio/${old}/`).join(`inbox/studio/${job}/`));
  for (const k of Object.keys(s)) delete s[k];
  Object.assign(s, next, { job });
  try { rmSync(videoPath(old), { force: true }); } catch {}
  saveVideo(s);
  return job;
}
// the one switch the page, the server and the MCP tools share: checks the name, saves the current video's session,
// then starts fresh or opens. Changes s in place; returns { job, restored?, note }. Throws (with .code) when refused.
export function switchVideo(s, { name, keepLook = true, open } = {}, { checkBusy = true } = {}) {
  const fail = (msg, code) => { throw Object.assign(new Error(msg), { code }); };
  const first = !s.job && (open === undefined || open === null); // the first video of a session: a reference pasted before it belongs to it
  const busy = checkBusy && videoBusy(s, { refOk: first }); if (busy) fail(`${busy}. Cancel it or let it finish, then switch videos.`, 409);
  let job;
  if (open !== undefined && open !== null) {
    job = jobName(open);
    if (!job || !listVideos(s.job).some(v => v.job === job)) fail(`no video named "${open}"`, 404);
    if (job === s.job) return { job, restored: true, note: `${job} is already open` };
  } else {
    const raw = name === undefined || name === null ? '' : String(name);
    job = raw.trim() ? jobName(raw) : freeName('video-' + new Date().toISOString().slice(0, 10));
    if (!job || !JOB_RE.test(job)) fail('name: use letters, numbers and dashes', 400);
    if (job === s.job || taken(job)) fail(`"${job}" is already a video. Open it from the list, or pick another name.`, 409);
  }
  const from = s.job, point = !from && open == null ? s.point : '', kind = !from && open == null ? pickedType(s) : null; // typed or picked on Start before any video: it is this video's
  const talk = !from && open == null && Array.isArray(s.chat) && s.chat.length ? s.chat : null; // the chat before any video (a teardown, its script) is this video's too
  const refKeep = !from && open == null && s.reference && (s.reference.status !== 'none' || (s.reference.queue || []).length) ? s.reference : null;
  if (from) saveVideo(s);
  let note, restored;
  if (open !== undefined && open !== null) { restored = openSession(s, job).restored; note = `Opened ${job}${restored ? '' : ' (its footage and reels; it had no saved session)'}`; }
  else { freshSession(s, { job, keepLook: keepLook !== false }); if (talk) s.chat = talk; if (refKeep) s.reference = refKeep; if (kind) applyPatch(s, { contentType: kind }); if (point) { s.point = point; job = autoName(s) || job; } note = `Started a new video: ${job}${keepLook !== false ? ', kept the look' : ', with a clean look (no template, no reference)'}`; }
  if (from) note += `. ${from} is saved: More, Open a past video brings it back.`;
  s.videoSeq = (s.videoSeq || 0) + 1;
  applyPatch(s, { reply: note, kind: 'action', from: 'studio' });
  saveVideo(s); // reserve even an empty new video, and let the list find it before any upload
  return { job, restored, note };
}
