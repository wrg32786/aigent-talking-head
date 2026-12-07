// The camera plan (Higgsfield section 7: "the framing follows the layout"). Its first rule: a shot under a planned big word above the head leaves that word its
// room (lap3b: the first shot was pushed in to match the reference's framing, the head rose to a thin strip under the app's top bar, and the planned titles
// shrank to fit it). So the push-in of such a shot is held back until the top of the head is ROOM of the frame under the app's top bar (SAFE_TOP); the take is
// never zoomed out past itself (zoom 1). A shot that carries no title above the head keeps its framing.
// What comes in a later run: a framing for every sentence, the cut inside the pause before it, the ways into a shot, the drift and the focus zoom.
// In:  cut (cut.json: segs with zoom, punchY and head [top, bottom] as shares of the take, as kit/reframe.cjs sets them), lines (kit/plan-fidelity linesFor:
//      { n, a, b, said, titled, where }); a build folder for into()
// Out: room(cut, lines) { cut, log } with the push-ins held back, and plain lines; into(build, cut) does it on a draft's cut (in place, and on disk) and returns the lines;
//      keepOff(effects, { inserts, lines }), offSplits(effects, inserts) and effectsFor(build, effects, inserts) { effects, log }: no camera effect while a page
//      is on the split or on a line whose planned big word stands above the head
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
    if (top == null || top >= py) continue;
    const spans = (lines || []).filter(l => l.titled && l.where === 'above' && l.b > a && l.a < t);
    if (!spans.length) continue;
    const limit = Math.max(1, (py - need) / (py - top));
    const framing = Math.min(z, limit), dur = Math.max(1/24, s.out - s.in);
    const clamp = x => Math.max(0, Math.min(1,x));
    const from = Math.min(...spans.map(l=>clamp((l.a-a)/dur))), to = Math.max(...spans.map(l=>clamp((l.b-a)/dur)));
    if (z > limit) s.zoom = Math.floor(framing*1000)/1000;
    const shortened = require('../reframe.cjs').limitMove(s,limit,require('../rules.cjs').PUNCH.big,from,to);
    if (z <= limit && !shortened) continue;
    log.push(`camera: less push-in from ${a.toFixed(1)} s (${Math.round(z*100)}% to ${Math.round(limit*100)}%), so the big word of "${String(spans[0].said || '').split(/\s+/).slice(0,6).join(' ')}" has its room above the head`);
  }
  return { cut, log };
}
// cut: the cut a caller holds (kit/reel.cjs writes it again later, so it is changed in place), else the one on disk
function into(build, held = null) {
  const f = path.join(build, 'cut.json'); let cut = held; if (!cut) try { cut = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return []; }
  const lines = require('../plan-fidelity/index.cjs').linesFor(build);
  const closer = require('./turns.cjs').apply(build,cut,lines);
  const cadence = !cut.turnFraming && require('./cadence.cjs').apply(build,cut,lines);
  const { log } = room(cut, lines);
  const lk=require('../look.cjs').open(build), safe=lk.look.words.safeFrame?.safe?.top ?? SAFE_TOP*1920;
  let shown;try{shown=JSON.parse(fs.readFileSync(path.join(build,'shown.json'),'utf8'));}catch{}
  log.push(...require('../opening-headline.cjs').headroom(cut,lk.caps.flips,safe/1920,shown,lk.caps.hookWord!==false));
  if(closer!=null)log.push(`camera: ${closer} closer views on speech turns`);
  if(cadence) log.push(`camera: ${cadence.added.length} phrase cuts for a ${cadence.average.toFixed(2)} s reference average; ${cadence.holds.length} long holds remain`);
  if (log.length) fs.writeFileSync(f, JSON.stringify(cut, null, 1)); return log;
}
// No camera move while a page is on the split, nor on a line whose planned big word stands above the head. An effect moves the picture after the words and the
// page were placed for the head as it was: lap5c, the effects pass pushed the take in under a page that stayed where it was placed (the panel came down over
// the eyes), and in d8 the plan's slow-push ran on into "Mike and I just set the direction" and the head rose into DIRECTION (draft 9 was right only because
// the agent cut the push short by hand). A camera effect of the catalog (effects/catalog.json "camera") keeps the longer part of its window off every such
// span, or goes when what is left is too short to be a move. effects: [{ fx, start, end }] on the reel's clock; inserts: cut.json inserts; lines: the plan's
// lines (kit/plan-fidelity linesFor). -> { effects, log }
const MIN = 0.8; let CAMS = null;
const camera = id => { if (!CAMS) try { CAMS = new Set(JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'effects', 'catalog.json'), 'utf8')).effects.filter(e => e.camera).map(e => e.name)); } catch { CAMS = new Set(); } return CAMS.has(id); };
function keepOff(effects, { inserts = [], lines = [] } = {}) {
  const S = [...(inserts || []).filter(x => x && !x.skip && ['top', 'frame'].includes(x.place) && +x.dur > 0).map(x => ({ a: +x.at, b: +x.at + +x.dur, why: 'a page on the split is up', where: 'the page on the split', so: 'the face stays under the page as it was placed' })),
    ...(lines || []).filter(l => l && l.titled && l.where === 'above' && +l.b > +l.a).map(l => ({ a: +l.a, b: +l.b, why: `"${String(l.said).split(/\s+/).slice(0, 6).join(' ')}" is said, whose big word stands above the head`, where: 'the lines with a big word above the head', so: 'no head rises into a title placed for it as it was' }))], log = [], out = [];
  for (const e of effects || []) {
    const on = S.filter(x => +e.start < x.b && +e.end > x.a);
    if (!camera(e.fx) || !on.length) { out.push(e); continue; }
    const parts = on.reduce((ps, x) => ps.flatMap(([p, q]) => [[p, Math.min(q, x.a)], [Math.max(p, x.b), q]].filter(([u, v]) => v - u > 1e-3)), [[+e.start, +e.end]]).sort((p, q) => (q[1] - q[0]) - (p[1] - p[0]));
    const k = parts[0], first = on.sort((p, q) => p.a - q.a)[0], all = new Set(on.map(x => x.where));
    if (k && k[1] - k[0] >= MIN) out.push({ ...e, start: r3(k[0]), end: r3(k[1]) });
    log.push(`camera: the ${e.fx} at ${(+e.start).toFixed(1)} s ${k && k[1] - k[0] >= MIN ? `keeps off ${[...all].join(' and ')} (now ${k[0].toFixed(1)} to ${k[1].toFixed(1)} s)` : `is left out: ${first.why} for most of it`}, so ${first.so}`);
  }
  return { effects: out, log };
}
const offSplits = (effects, inserts) => keepOff(effects, { inserts });
// the same on the effects of a build (kit/fx.cjs, the render's effects pass; kit/studio/quick-render.mjs with the inserts it shows): its cut and its plan's lines
const effectsFor = (build, effects, inserts = null) => {
  let ins = inserts; if (!ins) try { ins = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8')).inserts || []; } catch { ins = []; /* no cut: no page */ }
  let lines = []; try { lines = require('../plan-fidelity/index.cjs').linesFor(build); } catch { /* no plan: no planned big word */ }
  return keepOff(effects, { inserts: ins, lines });
};
module.exports = { cadence: require('./cadence.cjs'), project: require('./track.cjs').project, room, into, move, keepOff, offSplits, effectsFor, SAFE_TOP, ROOM };
