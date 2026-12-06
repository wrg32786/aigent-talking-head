// The camera plan (Higgsfield section 7: "the framing follows the layout"). Its first rule: a shot under a planned big word above the head leaves that word its
// room (lap3b: the first shot was pushed in to match the reference's framing, the head rose to a thin strip under the app's top bar, and the planned titles
// shrank to fit it). So the push-in of such a shot is held back until the top of the head is ROOM of the frame under the app's top bar (SAFE_TOP); the take is
// never zoomed out past itself (zoom 1). A shot that carries no title above the head keeps its framing.
// What comes in a later run: a framing for every sentence, the cut inside the pause before it, the ways into a shot, the drift and the focus zoom.
// In:  cut (cut.json: segs with zoom, punchY and head [top, bottom] as shares of the take, as kit/reframe.cjs sets them), lines (kit/plan-fidelity linesFor:
//      { n, a, b, said, titled, where }); a build folder for into()
// Out: room(cut, lines) { cut, log } with the push-ins held back, and plain lines; into(build, cut) does it on a draft's cut (in place, and on disk) and returns the lines;
//      offSplits(effects, inserts) and effectsFor(build, effects) { effects, log }: no camera effect while a page is on the split
'use strict';
const fs = require('fs'), path = require('path');
const SAFE_TOP = 0.13, ROOM = 0.22, r3 = x => +(+x).toFixed(3);
// where a point at share p ends after a zoom z centred at c (kit/reframe.cjs move)
const move = (p, z, c) => p * z - (z - 1) * c;
function room(cut, lines) {
  const log = [], need = SAFE_TOP + ROOM; let t = 0;
  for (const s of (cut && cut.segs) || []) {
    const a = t; t += (+s.out - (+s.in || 0)) + (+s.pad || 0);
    const z = +s.zoom || 1, top = Array.isArray(s.head) ? +s.head[0] : null, py = s.punchY ?? 0.5;
    if (!(z > 1.001) || top == null || !(top < py)) continue;
    const L = (lines || []).find(l => l.titled && l.where === 'above' && l.b > a && l.a < t); if (!L || move(top, z, py) >= need) continue;
    const zMax = Math.max(1, (py - need) / (py - top)); if (zMax >= z) continue;
    s.zoom = r3(zMax); log.push(`camera: less push-in from ${a.toFixed(1)} s (${Math.round(z * 100)}% to ${Math.round(zMax * 100)}%), so the big word of "${String(L.said).split(/\s+/).slice(0, 6).join(' ')}" has its room above the head`);
  }
  return { cut, log };
}
// cut: the cut a caller holds (kit/reel.cjs writes it again later, so it is changed in place), else the one on disk
function into(build, held = null) {
  const f = path.join(build, 'cut.json'); let cut = held; if (!cut) try { cut = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; }
  const lines = require('../plan-fidelity/index.cjs').linesFor(build); if (!lines.length) return [];
  const { log } = room(cut, lines); if (log.length) fs.writeFileSync(f, JSON.stringify(cut, null, 1)); return log;
}
// No camera move while a page is on the split (lap5c: the effects pass pushed the take in under a page that stayed where it was placed, and the panel came down
// over the eyes). A camera effect of the catalog (effects/catalog.json "camera") keeps the longer part of its window off every split span, or goes when what is
// left is too short to be a move. effects: [{ fx, start, end }] on the reel's clock; inserts: cut.json inserts. -> { effects, log }
const MIN = 0.8; let CAMS = null;
const camera = id => { if (!CAMS) try { CAMS = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'effects', 'catalog.json'), 'utf8')).effects.filter(e => e.camera).map(e => e.name)); } catch { CAMS = new Set(); } return CAMS.has(id); };
function offSplits(effects, inserts) {
  const S = (inserts || []).filter(x => x && !x.skip && ['top', 'frame'].includes(x.place) && +x.dur > 0).map(x => [+x.at, +x.at + +x.dur]), log = [], out = [];
  for (const e of effects || []) {
    const on = S.filter(([a, b]) => +e.start < b && +e.end > a);
    if (!camera(e.fx) || !on.length) { out.push(e); continue; }
    const parts = on.reduce((ps, [a, b]) => ps.flatMap(([p, q]) => [[p, Math.min(q, a)], [Math.max(p, b), q]].filter(([u, v]) => v - u > 1e-3)), [[+e.start, +e.end]]).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
    const k = parts[0]; if (k && k[1] - k[0] >= MIN) out.push({ ...e, start: r3(k[0]), end: r3(k[1]) });
    log.push(`camera: the ${e.fx} at ${(+e.start).toFixed(1)} s ${k && k[1] - k[0] >= MIN ? `keeps off the page on the split (now ${k[0].toFixed(1)} to ${k[1].toFixed(1)} s)` : 'is left out: a page on the split is up for most of it'}, so the face stays under the page as it was placed`);
  }
  return { effects: out, log };
}
// the same on the effects of a build, against its own cut (kit/fx.cjs, the render's effects pass)
const effectsFor = (build, effects) => { let ins = []; try { ins = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8')).inserts || []; } catch { /* no cut: no page */ } return offSplits(effects, ins); };
module.exports = { room, into, move, offSplits, effectsFor, SAFE_TOP, ROOM };
