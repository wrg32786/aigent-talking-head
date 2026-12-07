// The torn-paper cut (kit/xfx.cjs 'torn-paper'): the old shot tears away from the top down and the new one is under it. Rebuilt after HyperFrames'
// torn-paper-rip (heygen-com/hyperframes, Apache-2.0, registry/components/torn-paper-rip, read 2026-12-06): its method, not its code. The old tear was
// a few fixed sines moving at one speed with a hard edge, and on the elk reel of 2026-12-06 it read as a glitch. Now, as there:
//   - one edge, made once: a slow wander (three waves with phases from a fixed seed), a fine fibre ripple (two faster waves) and a jitter per vertex
//     (192 across), the same on every frame, so the tear is a pure function of the frame's time and any frame renders the same alone or in a run (an xfade expression
//     has no memory anyway: no st()/ld(), it runs on several threads at once);
//   - a band of paper core 6 to 14 px deep (on a 1920 high frame) rides the edge, in the paper's own off-white;
//   - the paper resists, then gives: power2.in over the first 20% of the travel, power3.out after;
//   - the torn sheet lifts as it goes, and a soft shadow that grows with the tear falls on the new shot along the edge;
//   - the edges are soft over about a pixel, so the tear does not crawl.
// Speed: an xfade expression is worked out for every pixel of every plane, and ffmpeg's if() only works out the branch it takes, so a pixel well
// clear of the edge (most of them) costs the edge twice and nothing more; the blend near the edge costs the rest. HyperFrames' 96 vertices joined by
// lines cost three hashes a pixel and made the cut 8 times slower than the old one, so the fibre is two waves and a step per vertex here.
// A transition never changes the colours of the picture (tests/reference-only.test.mjs): it adds the paper's off-white and a shadow that darkens only Y.
// In:  o { paper } a #rrggbb for the paper core (kit/look.cjs paper), else the off-white
// Out: expr(o) the xfade custom expression in Y, U and V; edge(u, q) the edge's height as a share of the frame at u (0..1 across) and progress q (0..1);
//      travel(q); depth(u) the core band as a share of the frame; SEED, LIMITS
'use strict';
const SEED = 0x7a9e11cf, LIMITS = { from: -0.14, span: 1.24, vertices: 192, fibre: 0.0015, core: [6, 14], frame: 1920, lift: 0.015, shadow: 0.03, shade: 0.32, give: 0.2, resist: 0.12 };
// a fixed LCG (the seed above): the three waves of the wander, their speed across the frame, height and phase
// and the two fibre ripples after them
const WAVES = (() => { let s = SEED >>> 0; const next = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296; return [[1.3, 0.022], [2.9, 0.012], [6.1, 0.006], [23.7, 0.0035], [57.3, 0.0022]].map(([f, a]) => [+(f * (0.85 + 0.3 * next())).toFixed(4), a, +(next() * 2 * Math.PI).toFixed(4)]); })();
const n4 = x => (+x).toFixed(4);
// the same hash in JS and in the expression: 0..1 for a vertex number
const HASH = (i, k = 0) => { const v = Math.abs(Math.sin((i + k) * 12.9898 + 0.4137) * 43758.5453); return v - Math.floor(v); };
const hashE = (i, k = 0) => `mod(abs(sin((${i}+${k})*12.9898+0.4137)*43758.5453),1)`;

const travel = q => (q < LIMITS.give ? LIMITS.resist * (q / LIMITS.give) ** 2 : LIMITS.resist + (1 - LIMITS.resist) * (1 - (1 - (q - LIMITS.give) / (1 - LIMITS.give)) ** 3));
const wander = u => WAVES.reduce((s, [f, a, p]) => s + a * Math.sin(2 * Math.PI * f * u + p), 0);
const fibre = u => (2 * HASH(Math.floor(u * LIMITS.vertices)) - 1) * LIMITS.fibre;
const edge = (u, q) => LIMITS.from + LIMITS.span * travel(q) + wander(u) + fibre(u);
const depth = u => (LIMITS.core[0] + (LIMITS.core[1] - LIMITS.core[0]) * HASH(Math.floor(u * LIMITS.vertices), 500)) / LIMITS.frame;

function yuv(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xffffff;
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => v / 255), y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [Math.round(16 + 219 * y), Math.round(128 + 224 * (b - y) / 1.8556), Math.round(128 + 224 * (r - y) / 1.5748)];
}

function expr(o = {}) {
  const [py, pu, pv] = yuv(o.paper || '#f4f1ea'), N = LIMITS.vertices, g = LIMITS.give, r = LIMITS.resist, [c0, c1] = LIMITS.core;
  const q = '(1-P)', u = '(X/W)', y = '(Y/H)', i = `floor(${u}*${N})`;
  const s = `if(lt(${q},${g}),${r}*pow(${q}/${g},2),${r}+${n4(1 - r)}*(1-pow(1-(${q}-${g})/${n4(1 - g)},3)))`;
  const wav = WAVES.map(([f, a, p]) => `${n4(a)}*sin(${n4(2 * Math.PI * f)}*${u}+${n4(p)})`).join('+');
  const L = `(${LIMITS.from}+${LIMITS.span}*${s}+${wav}+(2*${hashE(i)}-1)*${LIMITS.fibre})`, D = `(${y}-${L})`;
  const C = `((${c0}+${c1 - c0}*${hashE(i, 500)})/${LIMITS.frame})`, f = '(1.2/H)', far = `(${n4(c1 / LIMITS.frame + LIMITS.shadow)}+${f})`;
  const tA = `clip(${D}/${f}+0.5,0,1)`, tB = `clip((-${D}-${C})/${f}+0.5,0,1)`;
  const paper = `if(eq(PLANE,0),${py},if(eq(PLANE,1),${pu},${pv}))`;
  const K = `(${LIMITS.shade}*clip(${s}*4,0,1)*clip(1-(-${D}-${C})/${LIMITS.shadow},0,1))`, Bs = `if(eq(PLANE,0),16+(B-16)*(1-${K}),B)`;
  const Y0 = `max(0,Y-${LIMITS.lift}*H*${s})`, As = `if(eq(PLANE,0),a0(X,${Y0}),if(eq(PLANE,1),a1(X,${Y0}),a2(X,${Y0})))`;
  // under the edge: the lifting sheet; well over it (past the core and the shadow): the new shot; near it: the blend of the three
  return `if(gt(${D},${f}),${As},if(lt(${D},-${far}),B,${tB}*${Bs}+(1-${tB})*((1-${tA})*${paper}+${tA}*${As})))`;
}

module.exports = { expr, edge, travel, depth, wander, fibre, SEED, LIMITS, WAVES };
