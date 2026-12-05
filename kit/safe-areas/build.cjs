// A job's own files against the safe-area rule. Part of kit/safe-areas: others call it through index.cjs.
// In:  a build folder (jobs/<job>/build) with cut.json ("safe"), captions.js (flips, faceTrack, exportFrame) and, after
//      a render, layout.json and boxes.json
// Out: checkBuild() -> { ok, fails, notes, preset, label, measured, laidOut, plain }, where fails and notes carry the
//      plain sentence of index.cjs check(); intoBuild() writes the job's choice and its frame into those two files
'use strict';
const fs = require('fs'), path = require('path');
const SA = require('./index.cjs'), LK = require('../look.cjs');
const W = 1080, H = 1920;
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
// captions.js of a build through kit/look.cjs, which reads it with the kit's one reader: a file edited by hand (a comment, a trailing comma) is still read,
// so a new --platform reaches it. Null when there is none
const readCaps = build => { try { return fs.existsSync(path.join(build, 'captions.js')) ? LK.open(build).caps : null; } catch { return null; } };
const num = v => typeof v === 'number' && isFinite(v);
// the frame a build is laid out for. It is a setting of the words, so kit/look.cjs reads it (open) and writes it (setWords), as for every module
const laidFor = build => { try { return LK.open(build).look.words.safeFrame || null; } catch { return null; } };
// a logo plate is a logo; every other graphic is held to the same rect and called a graphic
const item = (e, box, more) => ({ kind: e.kind === 'caption' || e.kind === 'title' ? e.kind : e.mode === 5 ? 'logo' : 'card', ...(e.kind === 'graphic' && e.mode !== 5 ? { name: 'graphic' } : {}), text: e.text, start: e.start, end: e.end, box, ...more });
// what a render measured: where the layout pass left every element (layout.json), and where each one was at the
// moments npm run verify looked (boxes.json), settled ones only: an entrance may pass through a zone on its way in
const settled = (e, t) => t - e.start >= 0.6 && !(e.end < 90 && e.end - t < 0.45);
const measured = (lay, boxes) => [
  ...(lay.elements || []).filter(e => e.final).map(e => item(e, e.final, { fullBleed: !!e.takeover })),
  ...(boxes || []).flatMap(m => (m.boxes || []).filter(e => e.box && settled(e, m.t)).map(e => item(e, e.box, { fullBleed: !!e.takeover }))),
];
// Before a render only what the plan places by itself is known: a graphic with its own box (x, y, w, h as shares of
// the frame) and a caption or title put on a line of its own (y, in pixels). Where the rest lands needs a render.
function planned(caps) {
  const out = [];
  for (const f of (Array.isArray(caps.flips) ? caps.flips : []).filter(f => f && typeof f === 'object')) {
    const kind = f.mode === 0 || f.mode == null ? 'caption' : f.mode === 7 ? 'title' : 'graphic', e = { kind, mode: f.mode, text: f.text, start: +f.start, end: +f.end };
    if (kind !== 'graphic') { if (num(f.y)) out.push(item(e, { x0: W / 2, x1: W / 2, y0: f.y, y1: f.y })); }
    else if (['x', 'y', 'w', 'h'].every(k => num(f[k]))) out.push(item(e, { x0: f.x * W, x1: (f.x + f.w) * W, y0: f.y * H, y1: (f.y + f.h) * H }, { fullBleed: f.w >= 0.98 && f.h >= 0.98 }));
  }
  return out;
}
// your face once a second (captions.js faceTrack, kit/facezone.py: eyebrows to chin)
function faces(caps) {
  const ft = caps.faceTrack, out = [];
  if (!ft || !Array.isArray(ft.zones) || !(ft.fps > 0)) return out;
  for (let i = 0; i < ft.zones.length; i += Math.max(1, Math.round(ft.fps))) { const z = ft.zones[i]; if (Array.isArray(z)) out.push({ kind: 'face', start: +(i / ft.fps).toFixed(2), box: { x0: z[0], y0: z[1], x1: z[2], y1: z[3] } }); }
  return out;
}
// A title or caption the layout hid for most of its time to keep it off the face: between the app's bars and a face that
// fills the frame there was no room left for it. Said, not failed: it is not under a button, it is not there.
const shown = e => Math.min(e.end, e.start + 30) - e.start, hiddenFor = e => (e.hide || []).reduce((n, [a, b]) => n + Math.max(0, Math.min(b, e.start + shown(e)) - Math.max(a, e.start)), 0);
const squeezed = (lay, p) => (lay.elements || []).filter(e => /face-hide/.test(e.action || '') && shown(e) > 0 && hiddenFor(e) >= 0.5 * shown(e))
  .map(e => ({ what: `${e.kind} "${String(e.text || '').slice(0, 40)}"`, at: e.start, plain: `This ${e.kind} is hidden most of the time: between the bars of ${p.label} and your face there is no room for it. Make it shorter, or sit further from the camera.` }));
// asked: another choice than the one saved (Studio's pick before the next draft). fresh(name): is that file of the
// render still about these captions (kit/plan-check.mjs has a stricter rule); by default a file older than captions.js
// is from an earlier render and does not count. plain is the whole result as one line for whoever shows it.
function checkBuild(build, { asked, fresh, tol = 6 } = {}) {
  const at = n => { try { return fs.statSync(path.join(build, n)).mtimeMs; } catch { return 0; } }, isFresh = fresh || (n => at(n) >= at('captions.js') - 2000);
  const cut = readJson(path.join(build, 'cut.json')) || {}, caps = readCaps(build) || {};
  const c = SA.choice(savedOf(cut), asked), p = SA.get(c.preset, c), laid = laidFor(build), base = { preset: p.name, label: p.label, choice: c, laidOut: !!laid };
  // a 4:5 or 1:1 export is a frame of its own, with its own margins (kit/exports.json), and so is an export from before the rule. A 9:16 export
  // is laid out for the app too (kit/safe-fit.cjs frame), so it is judged like any other: Studio lays every video out for one
  if (caps.exportFrame && caps.exportFrame.name && (caps.exportFrame.reframed || !laid)) return { ...base, ok: true, fails: [], notes: [], measured: false, export: caps.exportFrame.name, plain: `Laid out for the ${caps.exportFrame.name} export, which keeps its own margins.` };
  const lay = isFresh('layout.json') ? readJson(path.join(build, 'layout.json')) : null;
  const g = SA.gate([...(lay ? measured(lay, isFresh('boxes.json') ? readJson(path.join(build, 'boxes.json')) : null) : planned(caps)), ...faces(caps)], { preset: p, tol: lay ? tol : 0 });
  const once = l => l.filter((x, i) => l.findIndex(o => o.what === x.what && o.at === x.at) === i), fails = once(g.fails), f = fails[0];
  const notes = [...(lay ? squeezed(lay, p) : []), ...g.notes.slice(0, 1)], n = notes[0]; // what was hidden for lack of room, then your face under a bar (once)
  const when = x => (x.at == null ? '' : ` (at ${(+x.at).toFixed(1)} s)`);
  const plain = f ? f.plain + when(f) + (fails.length > 1 ? ` ${fails.length - 1} more like it.` : '')
    : (lay ? `Every title, caption, logo and card is clear of the bars and buttons of ${p.label}.` : `Nothing the plan places by itself is in the way on ${p.label}. Where the captions and titles land is checked after a render.`) + (n ? ' ' + n.plain + when(n) : '');
  return { ...base, ok: g.ok, fails, notes, faceMoments: g.notes.length, measured: !!lay, plain };
}
// reel.cjs calls this on every draft and render. A choice asked for by name is kept in cut.json "safe", so a later
// --rebuild keeps it, and its frame goes into captions.js as "safeFrame" for the layout pass (kit/overlay.html).
// Nothing is written when nothing changed. A platform named now is the whole choice: it is organic unless paid is asked too. exported: the --export of
// this run. A job that names no app is made for the app of its 9:16 export (TikTok for --export tiktok), else for Instagram Reels
const savedOf = (cut, exported) => (cut && cut.safe) || SA.appOf(exported || (cut && cut.export));
const pickOf = (cut, { preset, paid, disclaimer, exported } = {}) => SA.choice(preset ? null : savedOf(cut, exported), { preset, paid: paid || undefined, disclaimer: disclaimer || undefined });
// The same frame on captions somebody has read already (changed in place): Studio shows a draft as its next render lays it out, with the app picked
// since the draft (kit/studio/as-rendered.mjs). Without it a draft from before the rule had other margins on the storyboard than in the render.
const intoCaps = (caps, cut, asked) => { const pick = pickOf(cut, typeof asked === 'string' ? { preset: asked } : asked || {}); return Object.assign(caps, { safeFrame: SA.frame(pick.preset, pick) }); };
function intoBuild(build, { preset, paid, disclaimer, exported } = {}) {
  const cf = path.join(build, 'cut.json'), cut = readJson(cf), caps = readCaps(build);
  const pick = pickOf(cut, { preset, paid, disclaimer, exported }), p = SA.get(pick.preset, pick), fr = SA.frame(p);
  if (cut && (preset || paid || disclaimer) && JSON.stringify(cut.safe || null) !== JSON.stringify(pick)) fs.writeFileSync(cf, JSON.stringify({ ...cut, safe: pick }, null, 1));
  if (caps && JSON.stringify(laidFor(build)) !== JSON.stringify(fr)) LK.setWords(build, { safeFrame: fr });
  return { pick, label: p.label, line: `safe area: ${p.label}${pick.paid ? ', paid ad' : ''}. Titles, captions, logos and cards stay clear of its bars and buttons (--platform names another app)` };
}
module.exports = { checkBuild, intoBuild, intoCaps };
