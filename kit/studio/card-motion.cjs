// How a drawn card moves: the numbers of kit/brain.json "motion" turned into CSS, and the page every card kind sits in.
// Pure (no browser, no clock, no random), and CommonJS so the planner (kit/brain.cjs) and the card maker
// (kit/studio/broll-make.mjs) read the same step times.
//   timing(energy, secs)      entrance lengths for a card, scaled by the energy's unit, never over 40 percent of it
//   springStops(name)         a spring as about 12 keyframe stops [[percent, value]] (cards run with JavaScript off)
//   springCss(name, energy, at)   those stops as @keyframes on a transform
//   stepsOf(spec, n)          when each part of a card arrives, in card seconds: spec.at where given, else the kind's own
//   eventsOf(spec, n)         [{ at, kind }] (step, count, land, reveal) from the same times, for the sound map
//   swap(t)                   a content swap: the old leaves, a short gap, the new arrives
//   shell({ body, css, ... }) the whole page: curves, spring, plate, then the kind's own CSS
//   holdFilter(secs, n)       the living hold: an ffmpeg filter that pushes a card over 1.5 s slowly to 1.007, or null
//   keyOf(spec)               a stable key for a card: same key, same frames
// Ideas only, no code copied: the motion numbers and the spring written as stops from the open video skills read in
// THIRD_PARTY.md, "the old leaves before the new arrives" from the awesome-ai-motion notes, sound events declared
// with the picture change from vibe-knowledge-film. The stable key per card is a general technique (idea only, no
// hypit code).
'use strict';
const { createHash } = require('crypto');
const M = require('../brain.json').motion, VERSION = require('../../package.json').version;

const ENERGIES = Object.keys(M.unit), PLATES = ['drift', 'dots', 'flat'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), r3 = x => +(+x).toFixed(3);
const secsOf = s => clamp(Number.isFinite(+(s || {}).seconds) && (s || {}).seconds != null ? +s.seconds : 3, 1, 8);
const energyOf = s => (ENERGIES.includes((s || {}).energy) ? s.energy : 'standard');
const bez = name => `cubic-bezier(${M.curves[name].join(',')})`;

function timing(energy, secs) {
  const k = M.unit[energy] / M.unit.standard, cap = secs * M.enterShareMax, t = x => r3(Math.min(x * k, cap));
  return { accent: t(M.enter.accent), item: t(M.enter.item), hero: t(M.enter.hero), count: r3(clamp(secs * 0.6, M.enter.count[0], Math.max(M.enter.count[0], M.enter.count[1] * k))) };
}

// the step response of a damped spring at t seconds (0 at rest, 1 settled)
function springAt(p, t) {
  const w = 2 * Math.PI * p.hz, z = p.ratio;
  if (z >= 1) return 1 - Math.exp(-w * t) * (1 + w * t);
  const wd = w * Math.sqrt(1 - z * z);
  return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + (z * w / wd) * Math.sin(wd * t));
}
// seconds until it stays within half a percent of settled
function springSecs(name) { const p = M.spring[name]; let T = 0.2; for (let t = 0.2; t <= 1.5; t += 0.01) if (Math.abs(1 - springAt(p, t)) > 0.005) T = t + 0.01; return r3(T); }
function springStops(name, n = 12) { const p = M.spring[name], T = springSecs(name); return Array.from({ length: n + 1 }, (_, i) => [+(i * 100 / n).toFixed(2), i === n ? 1 : r3(springAt(p, T * i / n))]); }
// A spring as keyframes on the transform itself. at(v): the transform at progress v (0 at rest, 1 landed, a little over
// 1 on the way when it overshoots). Written as transform stops, not as a number the transform reads: Chrome draws a
// keyframed scale fresh at every time, but a scale that changes through a variable keeps an old drawing, and then a
// frame depends on the frames taken before it.
const springCss = (name, energy, at) => `@keyframes ${name}{${springStops(M.springFor[energy]).map(([p, v]) => `${p}%{transform:${at(v)};animation-timing-function:linear}`).join('')}}`;

// how many parts a card builds in
function sizeOf(s) {
  const len = v => (Array.isArray(v) ? v.length : 0);
  return { chart: () => len(s.bars), kinetic: () => len(s.words), list: () => len(s.items), diagram: () => len(s.nodes), mockup: () => len(s.lines), terminal: () => len(s.lines), code: () => String(s.code || '').split('\n').length,
    counter: () => 2, quote: () => (s.author ? 2 : 1), icon: () => (s.sub ? 3 : 2), versus: () => (s.win ? 3 : 2), emoji: () => (s.count === 'burst' ? 2 : s.count === 3 ? 3 : 1), headline: () => 3 }[s.kind]?.() || 0;
}
// defaults: the kind's own times for its parts (broll-make passes them for a terminal, whose lines differ in length)
function stepsOf(spec, n = sizeOf(spec || {}), defaults = null) {
  const s = spec || {}, secs = secsOf(s), row = M.steps[s.kind === 'emoji' && s.count === 'burst' ? 'burst' : s.kind], at = Array.isArray(s.at) ? s.at : [], T = [];
  if (!row) return T;
  const gap = Array.isArray(row) ? 0 : Math.min(row.gap ?? Infinity, row.share ? secs * row.share / Math.max(1, n) : Infinity);
  const own = i => (defaults ? defaults[i] : Array.isArray(row) ? row[i] : row.first + i * gap) ?? 0;
  for (let i = 0; i < n; i++) {
    // a part with no time of its own never arrives before the one in front of it; a counter's label waits for the count
    const t = at[i] != null && Number.isFinite(+at[i]) ? +at[i] : s.kind === 'counter' && i === 1 ? T[0] + timing(energyOf(s), secs).count : Math.max(own(i), i ? T[i - 1] + M.stagger.list : 0);
    T.push(r3(clamp(t, 0, secs - 0.3)));
  }
  return T;
}
function eventsOf(spec, n) {
  const names = M.events[(spec || {}).kind] || [];
  return stepsOf(spec, n).map((at, i) => ({ at, kind: names[Math.min(i, names.length - 1)] })).filter(e => e.kind);
}

// inline styles for the leaving and the arriving element of a swap at t seconds: the new one starts after the old has gone
function swap(t) {
  const w = M.swap, inAt = r3(t + w.out + w.delay);
  return { outAt: r3(t), inAt, out: `animation:swo ${w.out}s var(--exit) ${r3(t)}s forwards`, in: `animation:swi ${w.in}s var(--enter) ${inAt}s both` };
}

// The page. bg, fg, accent: the Look's colours. plate: drift (a slow gradient with grain), dots or flat.
// The kind's CSS comes after the marker, so a test can compare a kind's layout with and without the shell.
function shell({ body, css, bg, fg, accent, line, secs, energy = 'standard', plate = 'drift' }) {
  const t = timing(energy, secs), sp = M.springFor[energy], drift = plate === 'drift';
  const plateCss = drift ? `radial-gradient(90% 60% at 28% 22%,color-mix(in oklch,${accent} 16%,${bg}),transparent 70%),radial-gradient(80% 60% at 78% 82%,color-mix(in oklch,${fg} 8%,${bg}),transparent 70%)` : plate === 'dots' ? `radial-gradient(circle,${line} .35vmin,transparent .4vmin) 0 0/6vmin 6vmin` : 'none';
  const shellCss = `:root{${Object.keys(M.curves).map(c => `--${c}:${bez(c)}`).join(';')};--acc:${t.accent}s;--item:${t.item}s;--hero:${t.hero}s;--spd:${springSecs(sp)}s}
    html{margin:0;width:100%;height:100%;background:${bg};overflow:hidden}
    body{margin:0;width:100%;height:100%;color:${fg};font-family:Inter,'Helvetica Neue',Arial,sans-serif;overflow:hidden;position:relative;display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 8vmin;box-sizing:border-box}
    body::before{content:'';position:absolute;inset:-8%;z-index:-1;background:${plateCss}${drift ? `;animation:plate ${secs}s var(--drift) both` : ''}}
    .gr{position:absolute;inset:0;width:100%;height:100%;z-index:-1;opacity:${M.grain}}
    @keyframes plate{from{transform:translate(-3%,-2%)}to{transform:translate(3%,2%)}}
    @keyframes swo{to{opacity:0;transform:scale(${M.swap.scaleFrom})}}@keyframes swi{from{opacity:0;transform:scale(${M.swap.scaleFrom})}}`;
  // grain stops a flat dark gradient from banding; drawn by the page itself, nothing loaded
  const grain = drift ? '<svg class="gr" aria-hidden="true"><filter id="gn"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="7"/><feColorMatrix type="saturate" values="0"/></filter><rect width="100%" height="100%" filter="url(#gn)"/></svg>' : '';
  return `<!doctype html><html><head><meta charset="utf-8"><style>/*shell*/${shellCss}/*kind*/${css}</style></head><body>${body}${grain}</body></html>`;
}

// The living hold is added to the finished frames, not drawn by the page: a page whose whole body scales gives frames
// that depend on the frames taken before them (Chrome keeps an old drawing of a scaled layer), and a card must give
// the same frame for the same time. n: frames in the clip. A true sub-pixel push, so it never steps.
function holdFilter(secs, n) {
  if (!(secs > M.drift.minShot) || n < 2) return null;
  const z = `(1+${(M.drift.scaleTo - 1).toFixed(4)}*on/${n - 1})`, lo = d => `${d}*(1-1/${z})/2`, hi = d => `${d}-${d}*(1-1/${z})/2`;
  return `perspective=x0='${lo('W')}':y0='${lo('H')}':x1='${hi('W')}':y1='${lo('H')}':x2='${lo('W')}':y2='${hi('H')}':x3='${hi('W')}':y3='${hi('H')}':sense=source:eval=frame:interpolation=cubic`;
}

// the same card always has the same key: its spec (which holds its size, length and the Look's theme and accent)
// with the keys in order, the motion numbers it is drawn with, and the kit version (an update may change how a card is drawn)
function keyOf(spec) {
  const flat = v => (Array.isArray(v) ? v.map(flat) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, flat(v[k])])) : v);
  const s = spec || {};
  return 'card-' + createHash('sha1').update(JSON.stringify([flat({ ...s, seconds: secsOf(s), aspect: s.aspect || '9:16', theme: s.theme === 'light' ? 'light' : 'dark', energy: energyOf(s) }), M, VERSION])).digest('hex').slice(0, 12);
}

module.exports = { MOTION: M, ENERGIES, PLATES, secsOf, energyOf, bez, timing, springAt, springSecs, springStops, springCss, sizeOf, stepsOf, eventsOf, swap, shell, holdFilter, keyOf };
