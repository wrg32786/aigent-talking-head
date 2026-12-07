// Plan fidelity on the render itself (lap5c, 2026-12-05: the storyboard looked right and the render did not). After a render Studio reads its real output: the
// person's face on frames of every page on the split (kit/judge_frames.py, YuNet as kit/facezone.py picks the presenter), and every title as the render drew
// it (shown.json, kit/render.mjs) against the pages and B-roll shots, and says in plain words where the render left the plan:
//   page-face   a page on the split comes down over the face: the face rises into the panel, or is gone under it (the picture was pushed in after the page
//               was placed: the effects pass zoomed the take under a panel that stayed where it was)
//   title-edge  a title stands half on the page and half off it: across the panel's lower edge, or the top or foot of the page's own picture in it
//   title-ink   a title on the page reads under 3 to 1 against the page behind it, as the render's frames show it (gold on a white page)
//   linger      a title that came with a page or a B-roll shot is still up after that shot's cut, over the next one (the stars of a page's name title)
//   cut-swap    a cut planned plain, and the render drew a title's exit there instead (lap5d: the shrink-to-card of a reference took two plain cuts)
//   cut-moves   a cut planned plain, and on the render's own frames the whole picture moves round it (kit/judge_frames.py "moving")
// Studio puts right in the build what it can (fix), and the render is made again once before it is handed over (refix.mjs, a step of every render).
// In:  cut (cut.json: inserts as the render placed them), shown (shown.json), faces { frame: [x0, y0, x1, y1, eye line] | null } read on the render's frames,
//      fz (facezone.json: the face of the take, 8 a second, before a split moved it), note(file) the page card's note (kit/page-card.mjs) or null,
//      inks [[share, color, the color round it]] for shown.words (kit/judge_frames.py) or null, caps (captions.js) and cuts: the scene cuts as the render drew them
//      (kit/studio/board-preview.mjs cutsOf with caps: transition, planned, title) with what the frames show round each (kit/judge_frames.py)
// Out: asks(cut, fps) { faces: [frames] } to read; flags({ cut, shown, faces, fz, note }) [{ check: 'plan', drift, at, end, words, what, fix, ... }];
//      rows(flags) the judge's row; fix(build, flags) [plain lines] what was put right (captions.js, and fx.json beside the build)
'use strict';
const fs = require('fs'), path = require('path');
const SPL = require('../split.cjs'), clock = require('../shot-clock.cjs');
const TOL = 16, LEAD = 0.25, TIE = 0.3, AFTER = 0.15, EDGE = 6;
const r2 = x => +(+x).toFixed(2), json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const quote = t => `"${t.join(' ').replace(/\|/g, ' ')}"`, nameOf = x => (x.page && (x.page.name || x.page.url)) || '';

// the shots a title can come with: B-roll and pages as the render places them, the same file back to back as one shot
function shots(cut) {
  const xs = ((cut && cut.inserts) || []).filter(x => x && !x.skip && +x.dur > 0).map(x => ({ x, at: +x.at, end: +x.at + +x.dur })).sort((a, b) => a.at - b.at), out = [];
  for (const s of xs) { const l = out[out.length - 1]; if (l && l.x.file === s.x.file && s.at - l.end < 0.1) l.end = Math.max(l.end, s.end); else out.push({ ...s }); }
  return out;
}
// a page on the split: its panel, the panel's lower edge, and the page's own picture in it (where the card's note says, else the whole panel)
function pageOf(s, cut, note) {
  const g = SPL.layout(s.x, null, { mask: !!cut.mask, frame: cut.frame || null }), p = g.panel, n = (note && note(s.x.file)) || {};
  const q = n.picture || (n.card === 'page' && Array.isArray(n.content) && s.x.place === 'top' ? [0, n.content[1], p.w, p.h] : null); // a note from before it kept the picture: the page starts where its content does
  const titleBox = n.titleBox && n.size && n.titleBox.map((v, i) => i % 2 ? p.y + v * p.h / n.size[1] : p.x + v * p.w / n.size[0]);
  return { ...s, capture: !!s.x.page && n.card !== 'name', card: n.panelFile || (s.x.card && path.isAbsolute(s.x.file || '') ? s.x.file : null), titleBox, name: nameOf(s.x), edge: p.y + p.h, panel: [p.x, p.y, p.x + p.w, p.y + p.h], pic: Array.isArray(q) ? [p.x + q[0], p.y + q[1], p.x + q[2], p.y + q[3]] : [p.x, p.y, p.x + p.w, p.y + p.h] };
}
const pages = (cut, note) => shots(cut).filter(s => SPL.SPLIT.includes(s.x.place) && (s.x.page || s.x.card)).map(s => pageOf(s, cut, note));
// the note of a page card (kit/page-card.mjs) beside its picture, or in a build's pages folder for a render's copy of it (name-<size>-<time>.jpg)
const noteIn = (...dirs) => f => { for (const d of dirs) for (const c of [path.resolve(d, String(f)), path.join(d, 'pages', path.basename(String(f)).replace(/-\d+-\d+(\.\w+)$/, '$1'))]) { const n = json(c.replace(/\.\w+$/, '.json')); if (n && n.card) return { ...n, panelFile: c }; } return null; };
// the frames of each page on the split whose face is read: a few across its span, past its first and before its last moment
const framesOf = (s, fps) => {
  const first = Math.ceil(s.at * fps), last = Math.max(first, Math.ceil(s.end * fps) - 1);
  const n = Math.max(1, Math.min(8, Math.ceil((s.end - s.at) / 0.5)));
  return [...new Set(Array.from({ length: n }, (_, i) => Math.round(first + (last - first) * (i + 0.5) / n)))];
};
function asks(cut, fps = 24, note) {
  const panels = {}, faces = new Set();
  for (const s of pages(cut, note)) for (const f of framesOf(s, fps)) {
    faces.add(f);
    if (s.capture) panels[f] = { panel: s.panel, title: s.titleBox, card: s.card };
  }
  return { faces: [...faces].sort((a, b) => a - b), panels };
}

// the titles as the render drew them: one for each title of captions.js (its start), the frames it is up and the box of all its words, in pixels
function titles(shown) {
  const by = new Map();
  for (const [i, w] of ((shown && shown.words) || []).entries()) {
    if (w.kind === 'caption' || !Array.isArray(w.box)) continue;
    const k = `${w.mode}@${w.at}`, b = [w.box[0] * 1080, w.box[1] * 1920, (w.box[0] + w.box[2]) * 1080, (w.box[1] + w.box[3]) * 1920], t = by.get(k);
    if (!t) by.set(k, { at: +w.at, a: w.a, b: w.b, box: b, words: [String(w.w)], behind: !!w.behind, idx: [i] });
    else { t.a = Math.min(t.a, w.a); t.b = Math.max(t.b, w.b); t.box = [Math.min(t.box[0], b[0]), Math.min(t.box[1], b[1]), Math.max(t.box[2], b[2]), Math.max(t.box[3], b[3])]; t.words.push(String(w.w)); t.behind = t.behind && !!w.behind; t.idx.push(i); }
  }
  return [...by.values()];
}
const across = (b, y) => b[1] < y - EDGE && b[3] > y + EDGE, side = (b, p) => Math.min(b[2], p[2]) - Math.max(b[0], p[0]) > 0.3 * (b[2] - b[0]);
// how two colors read against each other (WCAG): 3 to 1 is the least for a big word
const lum = h => { const v = [1, 3, 5].map(k => parseInt(String(h).slice(k, k + 2), 16) / 255).map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }, INK = 3, hex = /^#[0-9a-f]{6}$/i;

// a cut that is planned plain, the frames round it that may move before it is no plain cut, and what a title's exit does to the picture, in plain words
const HARD = ['cut', 'match-cut'], MOVING = 4, EXITS = { polaroid: 'the picture shrinks into a tilted card and slides off', 'glitch-slice': 'the picture tears apart in bands', 'dip-black': 'the picture dips to black', 'blow-up': 'the word blows up into a white flash' };
function flags({ cut, shown, faces = {}, panels = {}, fz = null, note = () => null, inks = null, caps = null, cuts = [], build = '.' }) {
  const fps = (shown && shown.fps) || 24, out = [], T = titles(shown), face = f => (faces[f] !== undefined ? faces[f] : faces[String(f)]);
  const flag = (drift, at, end, words, what, fix, more) => out.push({ check: 'plan', drift, at: r2(at), end: r2(end), words, what, fix, start: r2(at), ...more });
  const there = t => !fz || !Array.isArray(fz.zones) || !fz.fps || !!fz.zones[Math.min(fz.zones.length - 1, Math.round(t * fz.fps))]; // the take has a face then
  for (const s of pages(cut, note)) {
    const samples = framesOf(s, fps).map(f => panels[f]).filter(Boolean);
    const median = xs => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const empty = median(samples.map(m => m.empty).filter(Number.isFinite));
    const cap = median(samples.map(m => m.cap).filter(Number.isFinite));
    if (empty > 0.32) flag('page-empty', s.at, s.end, [s.name], `the page panel has an empty band spanning ${Math.round(empty * 100)} percent of its width or height`, 'Crop the captured page to the requested region and fill the whole panel with it.');
    if (samples.some(m => m.smear)) flag('page-smear', s.at, s.end, [s.name], 'a visible blurred box covers part of the page background on the render', 'Check the page crop and keep the caption and its backing on the presenter’s side of the split.');
    if (cap < 40) flag('page-small', s.at, s.end, [s.name], `the page heading measures about ${cap} px high on the render; it needs about 40 px to read on a phone`, 'Crop closer to the page name, keeping the whole name in the panel.');
    // the face on the render's own frames: it stays under the panel's lower edge, as Studio placed it
    const F = framesOf(s, fps).filter(f => there(f / fps)), hit = F.filter(f => { const z = face(f); return !z || z[1] < s.edge - TOL; });
    if (F.length && hit.length >= Math.max(2, Math.ceil(0.3 * F.length))) {
      const eyes = hit.some(f => !face(f) || face(f)[4] < s.edge), t = hit[0] / fps;
      flag('page-face', t, s.end, [s.name || 'page'], `the page${s.name ? ` "${s.name}"` : ''} comes down over the face at ${t.toFixed(1)} s on the render: ${eyes ? 'the eyes are under the panel' : 'the panel cuts across the top of the face'} on ${hit.length} of the ${F.length} frames read`,
        'Studio takes every camera move off the page\'s span (a push-in there moves the face up under the page, which stays where it was placed) and makes the render again.', { shot: { at: r2(s.at), end: r2(s.end) } });
    }
    // a title on the page or off it, never across its edge
    for (const x of T.filter(x => !x.behind && x.b / fps > s.at && x.a / fps < s.end && side(x.box, s.panel))) {
      const e = across(x.box, s.edge) ? 'lower edge of the panel' : side(x.box, s.pic) && across(x.box, s.pic[1]) ? 'top edge of the page' : side(x.box, s.pic) && across(x.box, s.pic[3]) ? 'foot of the page' : null;
      if (e) flag('title-edge', Math.max(s.at, x.a / fps), Math.min(s.end, x.b / fps), x.words, `the title ${quote(x.words)} stands half on the page and half off it at ${Math.max(s.at, x.a / fps).toFixed(1)} s, across the ${e}`,
        'Put it wholly on the page or wholly off it, where it reads on what is behind it.', { title: x.at });
      // on the page, it is read against the page as the render's frames show it (kit/judge_frames.py: the color round each word)
      const rs = !e && inks && x.box[1] >= s.pic[1] - EDGE && x.box[3] <= s.pic[3] + EDGE ? x.idx.map(i => (shown.words[i] && inks[i] && hex.test(shown.words[i].color || '') && hex.test(inks[i][2] || '') ? contrast(shown.words[i].color, inks[i][2]) : null)).filter(v => v != null).sort((p, q) => p - q) : [];
      const r = rs.length ? rs[Math.floor(rs.length / 2)] : null;
      if (r != null && r < INK) flag('title-ink', Math.max(s.at, x.a / fps), Math.min(s.end, x.b / fps), x.words, `the title ${quote(x.words)} reads at ${r.toFixed(1)} to 1 on the page at ${Math.max(s.at, x.a / fps).toFixed(1)} s: under ${INK} to 1, the least a big word needs`,
        'Take it off the page (the strip shows the page\'s own name and rating), or set it where it reads: off the page, or on a plate of its own.', { title: x.at });
    }
  }
  const planned = (caps?.flips || []).filter(f => f.mode === 7);
  const sourceCuts = clock.starts(cut || {}, build);
  for (const title of planned) {
    const edge = clock.endOfTitle(title, sourceCuts);
    if (edge == null) continue;
    // shown.b is exclusive. Even one visible frame on the next shot counts.
    const ink = (shown?.words || []).filter(w => w.mode === 7 && Math.abs(w.at - title.start) < .001);
    const endFrame = Math.max(-1, ...ink.map(w => w.b));
    if (endFrame > Math.round(edge * fps)) flag('linger', edge, endFrame / fps, [title.text],
      `The title "${title.text}" stays on the next shot after the cut at ${edge} s.`,
      'End the title on its shot boundary.', {title: title.start, shot: {end: edge}});
  }
  // a title that came with a shot ends at that shot's cut
  for (const s of shots(cut)) for (const x of T.filter(x => !planned.some(f => f.carryOver && Math.abs(f.start - x.at) < .001) && x.a / fps >= s.at - LEAD && x.a / fps < s.end - TIE && x.b / fps > s.end + AFTER)) {
    const what = s.x.page ? `the page${nameOf(s.x) ? ` "${nameOf(s.x)}"` : ''}` : 'the B-roll shot';
    flag('linger', s.end, x.b / fps, x.words, `the title ${quote(x.words)} came with ${what} and stays on after its cut at ${r2(s.end)} s, into the next shot, until ${(x.b / fps).toFixed(1)} s`,
      'Studio ends it at the cut of its shot and makes the render again.', { title: x.at, shot: { at: r2(s.at), end: r2(s.end) } });
  }
  // every cut planned plain, as the render drew it: a title's exit of the whole reel in its place, or the picture moving round it on the frames. A title's own exit is planned
  const T7 = ((caps && caps.flips) || []).filter(f => f.mode === 7);
  for (const c of (cuts || []).filter(c => c.kind === 'scene' && HARD.includes(c.planned || c.transition))) {
    const t = c.planned && c.transition !== c.planned ? T7.find(f => Math.abs(+f.end - c.at) <= 0.2 && String(f.text || '').replace(/\|/g, ' ') === c.title) : null;
    if (t && t.exit == null) flag('cut-swap', c.at - (c.lead || 0), c.at, [c.title], `the cut at ${r2(c.at)} s was planned as a plain cut, and the render drew the title ${quote([c.title])} leaving by ${c.transition} there instead: ${EXITS[c.transition] || 'the picture moves'}`,
      'Studio takes that title\'s exit off, so the cut is plain as planned, and makes the render again.', { title: r2(t.start), cut: r2(c.at), exit: c.transition });
    else if (!t && c.moving >= MOVING) flag('cut-moves', c.at - 0.5, c.at + 0.35, ['cut'], `the cut at ${r2(c.at)} s was planned as a plain cut, and on the render the whole picture moves on ${c.moving} frames round it`,
      'Look at the frames round it and take off what moves the picture there (a title\'s exit, a transition, an effect), then render again.', { cut: r2(c.at) });
  }
  return out.sort((a, b) => a.at - b.at);
}
// item 5, before anything is drawn: a title that came with a page or a B-roll shot ends at that shot's cut (kit/plan-fidelity fix after every draft and before
// every render, and the storyboard's picture of the draft, kit/studio/as-rendered.mjs). caps: captions.js (changed in place); cut: with its inserts. -> plain lines
function endAtCut(caps, cut, build = '.') {
  const log = [], sourceCuts = clock.starts(cut || {}, build);
  const live=require('../live-groups.cjs'),pick=require('../word-clusters.cjs').setting(build);
  const before=JSON.stringify(caps?.flips);
  if(caps?.flips)caps.flips=live.clean(caps.flips);
  for (const f of (caps?.flips || []).filter(f => f.mode === 7)) {
    const end = clock.endOfTitle(f, sourceCuts);
    if (end != null && f.end > end) {
      f.end = end;
      log.push(`titles: "${f.text}" ends at its shot cut at ${end} s`);
    }
  }
  for (const s of shots(cut)) for (const f of ((caps && caps.flips) || []).filter(f => f.mode === 7 && !f.carryOver && +f.start >= s.at - LEAD && +f.start < s.end - TIE && +f.end > s.end + AFTER && !(f.words || []).some(w => +w[0] >= s.end - 0.1))) {
    f.end = r2(s.end); log.push(`titles: "${String(f.text || '').replace(/\|/g, ' ')}" ends at the cut of its ${s.x.page ? 'page' : 'B-roll shot'} at ${f.end} s, not on into the next shot`);
  }
  const phrases = require('../shot-phrases.cjs');
  log.push(...phrases.arrange(caps, cut, build));
  if (caps?.flips?.some(f => f?.phrase && f.words?.length)) {
    const spoken = require('../spoken.cjs').timeline(cut?.segs || [], build);
    const cuts=phrases.picture(cut,build).cuts;
    log.push(...require('../title-handoff.cjs').apply(caps.flips,cuts,spoken));
    if(pick && cut?.locks?.maxTitles==null)live.arrange(caps.flips,live.cutsOf(cut,build,cuts),spoken,pick);
  }
  log.push(...require('../opening-headline.cjs').plan(caps?.flips || [],caps?.hookWord!==false));
  if(before===JSON.stringify(caps?.flips))return [];
  return log.length?log:['Updated speech groups through their sentence and picture cuts.'];
}
// the judge's row (kit/studio/judge.mjs)
const rows = fl => [{ id: 'plan on the render', ok: !fl.length, ours: fl.length ? `${fl.length} place${fl.length === 1 ? '' : 's'} where the render left the plan` : 'the render follows the plan on its own frames', at: fl.map(f => ({ at: f.at, end: f.end, what: f.what, fix: f.fix })), fix: 'Studio puts right what it can and renders again; what is left, fix in the next draft as each "fix" says.', flags: fl }];

// what Studio puts right in the build after a render: a title of a shot ends at its cut, no camera move on a page's span
function fix(build, fl) {
  const log = [], capf = path.join(build, 'captions.js'), cap = (() => { try { return require('../rules.cjs').readCaptions(capf); } catch { return null; } })();
  if (cap) { let n = 0;
    for (const f of fl.filter(x => x.drift === 'linger')) for (const t of (cap.flips || []).filter(t => t.mode === 7 && Math.abs(+t.start - f.title) < 0.02 && !t.carryOver && +t.end > f.shot.end)) { t.end = f.shot.end; n++; log.push(`titles: "${String(t.text || '').replace(/\|/g, ' ')}" ends at the cut of its shot at ${f.shot.end} s`); }
    for (const f of fl.filter(x => x.drift === 'cut-swap')) for (const t of (cap.flips || []).filter(t => t.mode === 7 && Math.abs(+t.start - f.title) < 0.02 && t.exit == null)) { t.exit = false; n++; log.push(`titles: "${String(t.text || '').replace(/\|/g, ' ')}" leaves without its ${f.exit}, so the cut at ${f.cut} s is plain as planned`); }
    if (n) fs.writeFileSync(capf, 'window.CAPTIONS=' + JSON.stringify(cap, null, 1) + ';\n'); }
  const fxf = path.join(path.dirname(build), 'fx.json'), fx = json(fxf), spans = fl.filter(x => x.drift === 'page-face').map(x => ({ at: x.shot.at, dur: x.shot.end - x.shot.at, place: 'top' }));
  if (fx && spans.length) { const list = Array.isArray(fx) ? fx : fx.effects || [], r = require('../camera-plan/index.cjs').offSplits(list, spans);
    if (r.log.length) { fs.writeFileSync(fxf, JSON.stringify(Array.isArray(fx) ? r.effects : { ...fx, effects: r.effects }, null, 2)); log.push(...r.log); } }
  return log;
}
module.exports = { asks, flags, rows, fix, endAtCut, noteIn, titles, shots, contrast, LIMITS: { TOL, LEAD, TIE, AFTER, INK, MOVING } };
