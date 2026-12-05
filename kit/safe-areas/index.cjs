// Safe areas: where each app draws its own bars, buttons and captions over a video, and the rule that follows from it.
// Words, captions, logos and cards stay out of those parts. A face stays out of the bars. Art that fills the frame may
// run edge to edge. It is a rule of the kit, not a setting of one video: every draft and render uses it, for Instagram
// Reels unless the job names another app (cut.json "safe": { preset, paid, disclaimer }).
// In:  an app's name (presets.json: instagram-reel, facebook-reel, instagram-story, instagram-post, tiktok,
//      youtube-shorts, or safe-everywhere), { paid, disclaimer }, and boxes { x0, x1, y0, y1 } in reel pixels (1080x1920)
// Out: get() an app's margins, rect() the rect a kind of thing must sit in, check() one box with a plain sentence,
//      gate() a list of placed things, frame() what the layout pass reads (captions.js "safeFrame"), board() the zones
//      the storyboard draws, choice() and flags() the app a job is made for, appOf() the app of a 9:16 export when the job
//      names none, intoBuild() and checkBuild() the same
//      over a job's own files (cut.json, captions.js, and what a render left), intoCaps() the frame on captions already read
// Geometry and the rule only: no colors, no fonts, nothing about how a thing looks, and nothing here draws.
// Where the numbers come from (presets.json "sources", checked 2026-12-04): Will's measured Instagram chart for the
// organic margins. The Meta Ads Guide for paid Reels and Stories: 14% top, 35% bottom, 6% sides, and 40% bottom with
// a disclaimer. TikTok's in-feed ad template: 240, 660, 120 and the button rail. For Shorts the careful end of what
// others measure, because YouTube publishes nothing. The 3:4 profile grid tile is measured by others, not published
// by Instagram. Apps move their buttons, so check the sources again before a campaign.
'use strict';
const DATA = require('./presets.json');
const W = 1080, H = 1920, EDGES = ['top', 'bottom', 'left', 'right'], SIDE = { top: 'y0', bottom: 'y1', left: 'x0', right: 'x1' };
const DEFAULT = DATA.default, EVERY = 'safe-everywhere';
// "like" copies another preset, so two apps with one set of numbers cannot drift apart
const PRESETS = Object.fromEntries(Object.entries(DATA.presets).map(([n, p]) => [n, p.like ? { ...DATA.presets[p.like], ...p } : p]));
const NAMES = [...Object.keys(PRESETS), EVERY], names = () => NAMES.slice();
const meet = (a, b) => ({ x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), y0: Math.max(a.y0, b.y0), y1: Math.min(a.y1, b.y1) });
// the larger of two button columns: the widest one, starting at the highest point
const wider = (a, b) => (!a ? b || null : !b ? a : { width: Math.max(a.width, b.width), fromY: Math.min(a.fromY, b.fromY) });

// one app's numbers. With paid, each edge is the larger of the organic margin and the one the app publishes for ads.
// A frame shorter than the reel (the 4:5 post) sits in the middle of it: y0 is where it starts.
function resolve(name, p, { paid = false, disclaimer = false } = {}) {
  const ad = paid ? p.paid : null, safe = { ...p.safe }, y0 = Math.round((H - p.h) / 2), g = p.gridCrop;
  if (ad) for (const e of EDGES) safe[e] = Math.max(safe[e], ad[e] || 0);
  if (ad && disclaimer && ad.disclaimerBottom) safe.bottom = Math.max(safe.bottom, ad.disclaimerBottom);
  return { name, label: p.label, why: p.why, w: p.w, h: p.h, y0, safe, column: wider(p.column, ad && ad.column), ui: p.ui,
    gridCrop: g ? { x0: (p.w - g.w) / 2, x1: (p.w + g.w) / 2, y0: y0 + (p.h - g.h) / 2, y1: y0 + (p.h + g.h) / 2 } : null,
    paid: !!paid, disclaimer: !!(paid && disclaimer), ...(paid && !p.paid && p.paidNote ? { paidNote: p.paidNote } : {}) };
}
// the part every 9:16 app leaves clear: the largest margin on each edge and the largest column (the 4:5 post is
// another frame, so it is left out)
function everywhere(opts = {}) {
  const all = Object.keys(PRESETS).filter(n => PRESETS[n].h === H).map(n => resolve(n, PRESETS[n], opts)), E = DATA.everywhere, grids = all.map(p => p.gridCrop).filter(Boolean);
  return { name: EVERY, label: E.label, why: E.why, w: W, h: H, y0: 0, safe: Object.fromEntries(EDGES.map(e => [e, Math.max(...all.map(p => p.safe[e]))])),
    column: all.reduce((c, p) => wider(c, p.column), null), ui: E.ui, gridCrop: grids.length ? grids.reduce(meet) : null, paid: !!opts.paid, disclaimer: !!(opts.paid && opts.disclaimer) };
}
function get(name, opts) { const n = String(name || DEFAULT).toLowerCase(); return n === EVERY ? everywhere(opts) : PRESETS[n] ? resolve(n, PRESETS[n], opts) : null; }
// a name, or a preset get() already made
function of(p, opts) { const r = p && typeof p === 'object' ? p : get(p, opts); if (!r) throw new Error(`no safe area called "${p}" (${NAMES.join(', ')})`); return r; }

// The rect a kind of thing must sit in, in reel pixels. text and logo: inside the margins and clear of the button
// column where the app has one (column is that keep-out box). face: the margins only, because a face is big and in
// the middle and the column is thin. title-open, the first title, which is the cover in the profile grid: also
// inside the grid crop.
function rect(preset, kind = 'text') {
  const p = of(preset); let r = { x0: p.safe.left, x1: W - p.safe.right, y0: p.y0 + p.safe.top, y1: p.y0 + p.h - p.safe.bottom };
  if (kind === 'title-open' && p.gridCrop) r = meet(r, p.gridCrop);
  const c = kind !== 'face' && p.column ? { x0: W - p.column.width, x1: W, y0: p.y0 + p.column.fromY, y1: r.y1 } : null;
  return { ...r, column: c && c.x0 < r.x1 && c.y0 < r.y1 ? c : null };
}
const gridCrop = preset => of(preset).gridCrop;

// the smallest change that puts a box inside r: smaller when it is too big, then moved
function fit(b, r) {
  const w = b.x1 - b.x0, h = b.y1 - b.y0, s = Math.min(1, w ? (r.x1 - r.x0) / w : 1, h ? (r.y1 - r.y0) / h : 1), cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const B = { x0: cx - w * s / 2, x1: cx + w * s / 2, y0: cy - h * s / 2, y1: cy + h * s / 2 };
  const dx = Math.round(B.x0 < r.x0 ? r.x0 - B.x0 : B.x1 > r.x1 ? r.x1 - B.x1 : 0), dy = Math.round(B.y0 < r.y0 ? r.y0 - B.y0 : B.y1 > r.y1 ? r.y1 - B.y1 : 0);
  return { dx, dy, scale: +s.toFixed(3), box: { x0: Math.round(B.x0 + dx), x1: Math.round(B.x1 + dx), y0: Math.round(B.y0 + dy), y1: Math.round(B.y1 + dy) } };
}
const NOUN = { text: 'text', logo: 'logo', 'title-open': 'opening title', title: 'title', caption: 'caption', card: 'card', face: 'face' };
const FACE_TO = { top: 'lower', bottom: 'higher', left: 'further right', right: 'further left' };
// One box against the rule: { ok, edges: [{ edge, overBy }], plain, fix }. plain is one sentence a person can act on;
// fix is where the box would fit ({ dx, dy, scale, box }). tol lets a box measured from pixels be a few px out.
function check(box, { preset = DEFAULT, kind = 'text', paid, disclaimer, tol = 0, what } = {}) {
  const p = of(preset, { paid, disclaimer }), r = rect(p, kind), c = r.column, edges = [];
  const over = (edge, n) => { if (n > Math.max(tol, 0.5)) edges.push({ edge, overBy: Math.round(n) }); };
  over('top', r.y0 - box.y0); over('bottom', box.y1 - r.y1); over('left', r.x0 - box.x0); over('right', box.x1 - r.x1);
  if (c && box.y1 > c.y0 + tol && box.y0 < c.y1) over('column', box.x1 - c.x0);
  if (!edges.length) return { ok: true, edges, plain: '', fix: null };
  let fx = fit(box, r);
  // out of the column the shorter way: left of it, or above it
  if (c && fx.box.y1 > c.y0 && fx.box.x1 > c.x0) fx = [fit(box, { ...r, x1: c.x0 }), fit(box, { ...r, y1: c.y0 })].sort((a, b) => (a.scale < 1) - (b.scale < 1) || Math.abs(a.dx) + Math.abs(a.dy) - Math.abs(b.dx) - Math.abs(b.dy))[0];
  const worst = edges.reduce((a, b) => (b.overBy > a.overBy ? b : a)), e = worst.edge;
  // the opening title held by the grid crop, not by a margin: say so
  const grid = kind === 'title-open' && e !== 'column' && r[SIDE[e]] !== rect(p, 'text')[SIDE[e]];
  const where = `${grid ? DATA.grid : p.ui[e] || p.ui.right} on ${p.label}`;
  if (kind === 'face') return { ok: false, edges, fix: fx, plain: `Your face reaches ${worst.overBy} px into ${where}. Frame the shot so your face sits ${FACE_TO[e]}.` };
  const dirs = [fx.dy > 0 ? 'down' : fx.dy < 0 ? 'up' : '', fx.dx > 0 ? 'right' : fx.dx < 0 ? 'left' : ''].filter(Boolean).join(' and ');
  const move = fx.scale < 1 ? `Make it smaller${dirs ? ' and move it ' + dirs : ''}` : edges.length === 1 && e === 'column' ? 'Move it left or up' : `Move it ${dirs}`;
  return { ok: false, edges, fix: fx, plain: `This ${what || NOUN[kind] || 'text'} runs ${worst.overBy} px into ${where}. ${move}.` };
}
// The rule over a list of placed things: [{ kind: title | caption | logo | card | face | background, text, start, end,
// box, fullBleed }] -> { ok, fails: [{ what, at, plain }], notes }. Art that fills the frame (background, fullBleed)
// may bleed and never fails. Titles, captions, logos and cards must be inside, and the first title (it starts before
// 1.5 s) also inside the grid crop. A face outside is a note, not a fail: no layout can move a face.
function gate(items, { preset = DEFAULT, paid, disclaimer, tol = 0 } = {}) {
  const p = of(preset, { paid, disclaimer }), list = (items || []).filter(x => x && x.box && !x.fullBleed && x.kind !== 'background'), fails = [], notes = [];
  // the opening title: the earliest one that starts before 1.5 s (measured twice, it is still the one title)
  const openAt = Math.min(...list.filter(x => x.kind === 'title' && +x.start < 1.5).map(x => +x.start));
  for (const x of list) {
    const open = x.kind === 'title' && +x.start === openAt, kind = x.kind === 'face' ? 'face' : x.kind === 'logo' ? 'logo' : open ? 'title-open' : 'text', noun = open ? NOUN['title-open'] : x.name || NOUN[x.kind] || 'text';
    const c = check(x.box, { preset: p, kind, tol, what: noun });
    if (!c.ok) (kind === 'face' ? notes : fails).push({ what: x.text ? `${noun} "${String(x.text).slice(0, 40)}"` : noun, at: x.start == null ? null : +x.start, plain: c.plain, edges: c.edges, fix: c.fix });
  }
  return { ok: !fails.length, fails, notes, preset: p.name, label: p.label };
}

// what the layout pass reads (kit/overlay.html, captions.js "safeFrame"): the margins as in an export frame, the
// button column and the grid crop
function frame(preset, opts) {
  const p = of(preset, opts);
  return { name: p.name, w: p.w, h: p.h, y0: p.y0, safe: { ...p.safe }, column: p.column ? { ...p.column } : null, gridCrop: p.gridCrop ? { ...p.gridCrop } : null, ...(p.paid ? { paid: true } : {}), ...(p.disclaimer ? { disclaimer: true } : {}) };
}
// what the storyboard draws: each zone as a share of the reel picture in percent (x, y, w, h), with plain labels
function board(preset, opts) {
  const p = of(preset, opts), r = rect(p, 'text'), pc = (v, all) => +(v / all * 100).toFixed(2);
  const z = (kind, label, b) => ({ kind, label, x: pc(b.x0, W), y: pc(b.y0, H), w: pc(b.x1 - b.x0, W), h: pc(b.y1 - b.y0, H) });
  const zones = [z('margin', p.ui.top, { x0: 0, x1: W, y0: 0, y1: r.y0 }), z('margin', p.ui.bottom, { x0: 0, x1: W, y0: r.y1, y1: H }), z('margin', p.ui.left, { x0: 0, x1: r.x0, y0: r.y0, y1: r.y1 }), z('margin', p.ui.right, { x0: r.x1, x1: W, y0: r.y0, y1: r.y1 })];
  if (r.column) zones.push(z('column', p.ui.column, { ...r.column, x1: r.x1 })); // the part the right margin does not already cover
  if (p.gridCrop) zones.push(z('grid', 'what your profile grid shows', p.gridCrop));
  return { preset: p.name, label: p.label + (p.paid ? ', paid ad' : ''), why: p.why, paid: p.paid, disclaimer: p.disclaimer, zones, gridCrop: p.gridCrop,
    note: `Keep words and logos out of the shaded parts: ${p.label} puts its own buttons and text there.${p.gridCrop ? ' The dashed box is what your profile grid shows.' : ''}${p.paidNote ? ' ' + p.paidNote : ''}`,
    presets: NAMES.map(n => ({ name: n, label: n === EVERY ? DATA.everywhere.label : PRESETS[n].label })) };
}

// The app a job is made for: what was saved (cut.json "safe"), then what is asked now. A name we do not have is an
// error in plain words. flags() is the same choice as reel.cjs flags, for whoever starts it.
function choice(saved, asked = {}) {
  const s = { ...(saved && typeof saved === 'object' ? saved : {}) }; if (typeof asked === 'string') asked = { preset: asked };
  for (const k of ['preset', 'paid', 'disclaimer']) if (asked && asked[k] !== undefined && asked[k] !== null) s[k] = asked[k];
  const preset = String(s.preset || DEFAULT).toLowerCase();
  if (!NAMES.includes(preset)) throw new Error(`the platform must be one of ${NAMES.join(', ')}`);
  return { preset, paid: !!(s.paid || s.disclaimer), disclaimer: !!s.disclaimer };
}
function flags(c) { if (!c || typeof c !== 'object') return []; const k = choice(c); return ['--platform', k.preset, ...(k.paid ? ['--paid-ad'] : []), ...(k.disclaimer ? ['--ad-disclaimer'] : [])]; }
// the app a 9:16 export is made for (presets.json "export"), for a job that names no app: --export tiktok is a reel for TikTok. exported: the export
// of a run ("tiktok", or a list: "shorts,feed45"). { preset } of the first one that has an app, or null. A 4:5 or 1:1 size is a frame of its own and names none
const APPS = Object.fromEntries(Object.entries(DATA.presets).filter(([, p]) => p.export && p.h === H).map(([n, p]) => [p.export, n]));
function appOf(exported) { const n = String(exported || '').toLowerCase().split(',').map(x => x.trim()).find(x => APPS[x]); return n ? { preset: APPS[n] } : null; }

// a job's own files (build.cjs, which needs this file, so it is loaded when first called)
const checkBuild = (build, opts) => require('./build.cjs').checkBuild(build, opts), intoBuild = (build, asked) => require('./build.cjs').intoBuild(build, asked), intoCaps = (caps, cut, asked) => require('./build.cjs').intoCaps(caps, cut, asked);

module.exports = { PRESETS, NAMES, DEFAULT, EVERY, names, get, everywhere, rect, gridCrop, check, gate, frame, board, choice, flags, appOf, checkBuild, intoBuild, intoCaps };
