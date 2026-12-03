// The animation step's MCP tools (kit/mcp.mjs spreads them into its list): the chat agent authors motion tracks
// (kit/motion/engine.cjs) from a teardown, previews scenes as still sheets it reads, and renders the panel.
import { spawn } from 'child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, openSync } from 'fs';
import { join, dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { stills, SOUNDS } from './render.mjs';
import { findBlender, render3d, KINDS3D } from './blender.mjs';
import { mfStatus, renderMf } from './motionforge.mjs';
const require = createRequire(import.meta.url);
const E = require('./engine.cjs'), LIB = require('./library.cjs'), PINS = require('../card-pins.cjs');
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..', '..');
const r2 = x => +(+x).toFixed(2);
// the open video's folder, or null: the person's locks live there (kit/card-pins.cjs)
function lockDir() { try { const j = JSON.parse(readFileSync(join(process.env.STUDIO_DIR || join(ROOT, 'jobs', '.studio'), 'state.json'), 'utf8')).job; return j && /^[a-z0-9][a-z0-9-]{0,80}$/.test(j) ? join(ROOT, 'jobs', j) : null; } catch { return null; } }
function guardTrack(track, what) { const d = lockDir(); if (d) PINS.guardMotion(d, track, what); }

function need(name) { const t = E.load(name); if (!t) throw new Error(`no track ${name} (motion_new_track makes one)`); return t; }
function brief(t) {
  let res = null, err = null; try { res = E.resolve(t); } catch (e) { err = e.message; }
  return { name: t.name, w: t.w, h: t.h, fps: t.fps, duration: t.duration, from: t.from, words: (t.words || []).length, music: t.music, dir: E.trackDir(t.name),
    scenes: (t.scenes || []).map(s => { const r = res && res.scenes.find(x => x.id === s.id); return { id: s.id, template: s.template || (s.full ? 'full frame (no panel)' : 'custom html'), start: s.start, end: s.end, at: r ? [r.start, r.end] : null }; }),
    warnings: res ? res.warnings : [err] };
}
// moments to look at in one scene: its start, its key times and its end
function momentsOf(t, id) {
  const res = E.resolve(t), s = res.scenes.find(x => x.id === id); if (!s) throw new Error(`no scene ${id} in ${t.name}`);
  if (s.full) return [];
  const ats = [...new Set(s.anim.map(a => +a.at + (+a.dur || 0.3)).filter(x => x > 0.05 && x < s.end - s.start))].sort((a, b) => a - b);
  const pick = [0.15, ...ats.filter((_, i) => i % Math.max(1, Math.ceil(ats.length / 6)) === 0), s.end - s.start - 0.05].map(x => r2(s.start + Math.min(x, s.end - s.start - 0.04)));
  return [...new Set(pick)].slice(0, 8);
}

export const TOOLS = [
  { name: 'motion_library', description: 'The animation step: what Studio can animate. templates (ready-made motion-design scenes with their params and the times you can set: hook titles, numbered cards with a meter, AI-text highlights, ads labelled, chat prompt to tagged results, leak scans with stamps, photo to map pin, paid app to free clone, recap grid with comment-word tiles, kinetic words, stamps), kept (scenes you saved with build_scene keep: true), fx (ready-made moves for your own scenes), sounds, and the 3D (Blender) and MotionForge engines with whether each is installed. Read this before building a track. A reference with designed graphics in a split panel or over the speaker is recreated as a motion track: motion_new_track, then build_scene per shot, preview_scene, render_motion.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    direct: () => ({ layout: { rule: 'every scene body (not its header) is measured once settled and placed in the top half\'s safe area: centred between safeTop and safeBottom (a little below the middle, like the reference reels), and with fit: fill scaled up to maxScale to fill it. Header: give the scene html a .hdr or .prog element (templates do) and it stays put above the body. Mark text data-fit="<px>" to shrink it under a width.', defaults: E.LAYOUT.DEFAULTS, perScene: 'scene.layout = { fit, center, scale, dx, dy }; per track: track.layout' }, templates: LIB.list(), kept: E.keptScenes().map(s => ({ id: s.id, name: s.name, note: s.note })), icons: E.iconIds(), fx: E.FX, props: E.PROPS, eases: E.EASES, sounds: Object.keys(SOUNDS),
      engines: { html: 'always (headless Chrome, frame exact)', blender: findBlender() ? { installed: true, kinds: KINDS3D } : { installed: false, fix: 'install Blender and set BLENDER_PATH' }, motionforge: mfStatus() },
      tracks: E.list(), times: 'seconds, or word cues: "word:illegal", "word:illegal#2", "word:leaked.end", "w:12", each with +/- seconds ("word:copy-0.2"). Cues re-time the scenes to another take.' }) },
  { name: 'motion_new_track', description: 'Start a motion track (the animated top panel of a split-screen reel, 1080 x 960 by default; h 1920 for a full-frame overlay). from_teardown: a teardown bank slug, so the track gets the reference\'s words (for word cues) and length, and render_motion can put it side by side with the reference. duration with from_teardown shortens or lengthens the track (to recreate part of a reel). Otherwise give duration. music: a kit/music bed id under the panel (motion_library has none listed; Studio\'s Music step lists beds) or none.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, from_teardown: { type: 'string' }, duration: { type: 'number' }, h: { type: 'number' }, music: { type: 'string' }, music_gain: { type: 'number' }, theme: { type: 'object', description: 'colours and fonts: base, accent, good, bad, warn, font, meter: [6 colours], backdrop: warm-room or any CSS background' } }, required: ['name'], additionalProperties: false },
    direct: a => {
      if (E.load(a.name)) throw new Error(`track ${a.name} exists (motion_get_track shows it; build_scene adds to it)`);
      const music = a.music ? { bed: a.music, gain: a.music_gain == null ? 0.2 : +a.music_gain } : null;
      if (a.from_teardown) { const r = E.fromBank(a.from_teardown, a.name, { h: a.h || 960, music, theme: a.theme || {}, ...(+a.duration > 0 ? { duration: +a.duration } : {}) }); return { track: brief(r.track), reference: r.reference, frameSheets: r.frames, next: 'Read the frame sheets, then build_scene for each shot of the panel, using word cues for times' }; }
      if (!(+a.duration > 0)) throw new Error('give from_teardown or duration');
      return { track: brief(E.create({ name: a.name, duration: +a.duration, h: a.h || 960, music, theme: a.theme || {} })) };
    } },
  { name: 'motion_get_track', description: 'A motion track: its scenes in order with each one\'s resolved start and end in seconds, the music, and warnings (a cue that matched an earlier word, scenes that overlap). With scene: that scene in full (template params or html, css, anim).',
    inputSchema: { type: 'object', properties: { name: { type: 'string' }, scene: { type: 'string' } }, required: ['name'], additionalProperties: false },
    direct: a => { const t = need(a.name); if (a.scene) { const s = (t.scenes || []).find(x => x.id === a.scene); if (!s) throw new Error('no scene ' + a.scene); return { scene: s }; } return brief(t); } },
  { name: 'build_scene', description: 'Add or replace one scene of a motion track (same id replaces). A scene shows from start to end (seconds or word cues; one scene at a time). Either template + params (motion_library lists them; params.at sets when things happen, in seconds from the scene start or word cues), or your own html + css + anim for a look the library lacks: plain HTML and CSS (no scripts; pictures as data: URLs or asset:<file> from the track\'s assets/ folder; {{icon:<id>}} for an icon), positioned in a w x h panel, with anim steps: { sel, at, dur, from: {opacity, x, y, scale, sx, sy, rotate, blur, clip, clipY}, to: {...}, ease, stagger } or { sel, at, fx: pop | stamp | slide-up | drop | flip | wipe | ... } or { sel, at, text: "typed" , dur } or { sel, at, count: [a, b] } or { sel, at, add: "class" }. sfx: [{ at, sound }] adds sounds (stamp and pop moves add their own). layers: [{ kind: "frames", name, x, y, w, h, at }] shows a Blender or MotionForge render (build_3d, build_mf_scene). full: true makes a gap with no panel (the reel goes full frame on the speaker). keep: true also saves a custom scene to the library for later reels. Then preview_scene and look at it.',
    inputSchema: { type: 'object', properties: { track: { type: 'string' }, scene: { type: 'object', properties: { id: { type: 'string' }, start: {}, end: {}, template: { type: 'string' }, params: { type: 'object' }, html: { type: 'string' }, css: { type: 'string' }, anim: { type: 'array', items: { type: 'object' } }, sfx: { type: 'array', items: { type: 'object' } }, layers: { type: 'array', items: { type: 'object' } }, layout: { type: 'object', description: 'where the scene sits in the panel: { fit: fill | center | none, center (0 to 1 of the height), scale, dx, dy, maxScale, minScale, safeTop, safeBottom }. Templates carry their own; your own html defaults to fit: fill (centred in the safe area, scaled to fill it)' }, full: { type: 'boolean' }, name: { type: 'string' } }, required: ['id', 'start', 'end'] }, keep: { type: 'boolean' }, note: { type: 'string' } }, required: ['track', 'scene'], additionalProperties: false },
    direct: a => { guardTrack(a.track, 'add or replace its scenes'); const r = E.upsertScene(a.track, a.scene); let kept = null; if (a.keep && a.scene.html) kept = E.keepScene(a.scene, a.note).id; const b = brief(r.track); return { scene: a.scene.id, replaced: r.replaced, at: (b.scenes.find(x => x.id === a.scene.id) || {}).at, kept, warnings: b.warnings, next: 'preview_scene to look at it' }; } },
  { name: 'remove_scene', description: 'Take one scene out of a motion track.', inputSchema: { type: 'object', properties: { track: { type: 'string' }, id: { type: 'string' } }, required: ['track', 'id'], additionalProperties: false },
    direct: a => { guardTrack(a.track, 'remove its scenes'); return { removed: E.removeScene(a.track, a.id) }; } },
  { name: 'preview_scene', description: 'A contact sheet of a motion track at chosen moments, each stamped with its time, as a jpg: Read it to see the scene as it will render (compare with the reference\'s frame sheets at the same times). scene: its start, key moves and end (up to 8 moments); or times: any seconds on the track (up to 16). Takes a few seconds.',
    inputSchema: { type: 'object', properties: { track: { type: 'string' }, scene: { type: 'string' }, times: { type: 'array', items: { type: 'number' } } }, required: ['track'], additionalProperties: false },
    direct: async a => { const t = need(a.track); const times = (a.times && a.times.length ? a.times : a.scene ? momentsOf(t, a.scene) : E.resolve(t).scenes.filter(s => !s.full).map(s => r2(s.start + (s.end - s.start) * 0.7))).slice(0, 16);
      if (!times.length) throw new Error('nothing to show (a full-frame gap has no panel)');
      const tag = a.scene || 'at-' + times.slice(0, 2).map(x => String(x).replace('.', '_')).join('-') + (times.length > 2 ? `-${times.length}` : '');
      const r = await stills(t, times, { out: join(E.trackDir(t.name), `preview-${tag}.jpg`) }); return { sheet: r.file, times, warnings: r.warnings, next: 'Read the sheet' }; } },
  { name: 'render_motion', description: 'Render a whole motion track to video (panel.mp4: the animation with its sounds and music) in the background, about 5 frames a second (a 48 s reel is about 5 minutes). compare: true also makes compare.mp4, the reference on the left and the panel over the reference\'s own bottom half on the right (tracks made from a teardown). Poll motion_status. To put it in the user\'s video use use_motion_in_video.',
    inputSchema: { type: 'object', properties: { track: { type: 'string' }, compare: { type: 'boolean' } }, required: ['track'], additionalProperties: false },
    direct: a => { const t = need(a.track); const sf = join(E.trackDir(t.name), 'status.json');
      try { const s = JSON.parse(readFileSync(sf, 'utf8')); if (s.state === 'running') { try { process.kill(s.pid, 0); return { already: true, status: s }; } catch {} } } catch {}
      mkdirSync(E.trackDir(t.name), { recursive: true }); const log = openSync(join(E.trackDir(t.name), 'render.log'), 'w');
      const p = spawn(process.execPath, [join(HERE, 'job.mjs'), t.name, ...(a.compare ? ['--compare'] : [])], { cwd: ROOT, detached: true, stdio: ['ignore', log, log], env: process.env }); p.unref();
      writeFileSync(sf, JSON.stringify({ track: t.name, pid: p.pid, state: 'running', frame: 0, at: new Date().toISOString() }));
      return { started: true, pid: p.pid, next: 'motion_status every minute or so' }; } },
  { name: 'motion_status', description: 'Where a render_motion run is: running (frame of frames), done (file, compare, sheet: a still of every scene to Read, inserts: the panel\'s spans as split-screen inserts) or failed (error).',
    inputSchema: { type: 'object', properties: { track: { type: 'string' } }, required: ['track'], additionalProperties: false },
    direct: a => { try { return JSON.parse(readFileSync(join(E.trackDir(a.track), 'status.json'), 'utf8')); } catch { return { state: 'none' }; } } },
  { name: 'build_3d', description: 'A short 3D moment rendered by Blender on this computer (headless, CPU; about 1 to 2 s per frame, so keep it to 0.5 to 2 s): kind stamp (a word as a thick 3D stamp that flies in tilted and slams flat) or spin (a word turning a full circle). It lands in the track\'s frames/<name>/ with a clear background; show it in a scene with layers: [the returned layer] (move it with x, y, w, h; at = when it starts in the scene).',
    inputSchema: { type: 'object', properties: { track: { type: 'string' }, name: { type: 'string' }, kind: { type: 'string', enum: KINDS3D }, text: { type: 'string' }, color: { type: 'string' }, seconds: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' }, samples: { type: 'number' } }, required: ['track', 'name'], additionalProperties: false },
    direct: a => { guardTrack(a.track, 'add or replace its scenes'); return render3d(a.track, a.name, a); } },
  { name: 'build_mf_scene', description: 'A MotionForge scene (React + MotionForge components and spring/interpolate, driven by useCurrentFrame) rendered to frames with a clear background, for motion the HTML scenes do not do well (springy kinetic type, particles, 3D CSS cubes, glitches). source: JSX with export default a component; import only from motionforge and react. Lands in frames/<name>/; show it with layers: [the returned layer]. Needs npm run motion:mf-setup once (motion_library says whether it is installed).',
    inputSchema: { type: 'object', properties: { track: { type: 'string' }, name: { type: 'string' }, source: { type: 'string' }, seconds: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' } }, required: ['track', 'name', 'source'], additionalProperties: false },
    direct: a => { guardTrack(a.track, 'add or replace its scenes'); return renderMf(a.track, a.name, a.source, a); } },
  { name: 'use_motion_in_video', description: 'Put a motion track in a Studio video: the next draft or render re-times the track to the take\'s own words (word cues), renders it, and shows it as the split-screen top panel (full-frame gaps stay full frame). off: true takes it out. job defaults to the Studio session job.',
    inputSchema: { type: 'object', properties: { track: { type: 'string' }, job: { type: 'string' }, off: { type: 'boolean' } }, required: ['track'], additionalProperties: false },
    direct: async a => { need(a.track); const Studio = await import('../studio/core.mjs'); const job = a.job || Studio.load().job; if (!job || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(job)) throw new Error('name the job first');
      const f = join(ROOT, 'jobs', job, 'motion.json'); mkdirSync(dirname(f), { recursive: true });
      { const cur = (() => { try { return JSON.parse(readFileSync(f, 'utf8')).track; } catch { return null; } })(), d = join(ROOT, 'jobs', job);
        if (cur && (a.off || cur !== a.track)) PINS.guardMotion(d, cur, a.off ? 'take it out of the video' : 'swap it for another track'); if (!a.off && cur !== a.track) PINS.guardMotion(d, a.track, 'put it in the video'); }
      if (a.off) { writeFileSync(f, JSON.stringify({ track: null }, null, 1)); return { job, motion: null }; }
      writeFileSync(f, JSON.stringify({ track: a.track, motionDir: E.motionDir(), set: new Date().toISOString() }, null, 1)); return { job, motion: a.track, file: f, next: 'draft or render as usual; the panel is rendered then (about 5 frames a second)' }; } },
];
