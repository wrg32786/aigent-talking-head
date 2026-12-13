// Drawn cut transitions: ffmpeg xfade "custom" expressions, so they need no gltransition build. kit/transitions.json maps a
// name to a stock xfade mode (a string) or to one of these ({ "custom": "<id>" }). Clean-room versions of the techniques in
// the MIT reel templates credited in THIRD_PARTY.md (staggered slats, a tile grid, a light leak, a zoom blur, a news
// ribbon); no code is copied. No st()/ld() registers: xfade runs an expression on several threads at once. In an xfade expression P runs from 1 to 0 over the blend, A and B are the outgoing and
// incoming pixel, X, Y, W and H are in the plane's own pixels and a0..a2, b0..b2 sample a plane at any point.
// #rrggbb to 8-bit BT.709 limited-range Y, U, V (the pipeline is yuv420p)
function yuv(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const n = m ? parseInt(m[1], 16) : 0xffffff;
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map(v => v / 255);
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, u = (b - y) / 1.8556, v = (r - y) / 1.5748;
  return [Math.round(16 + 219 * y), Math.round(128 + 224 * u), Math.round(128 + 224 * v)];
}
const plane = ([y, u, v]) => `if(eq(PLANE,0),${y},if(eq(PLANE,1),${u},${v}))`;
const smooth = k => `(${k})*(${k})*(3-2*(${k}))`;
// sample the outgoing (a) or incoming (b) clip at (x, y) on this plane
const at = (s, x, y) => `if(eq(PLANE,0),${s}0(${x},${y}),if(eq(PLANE,1),${s}1(${x},${y}),${s}2(${x},${y})))`;

const CUSTOM = {
  // twelve vertical slats open one after another, left to right, each easing in and out
  slats: () => { const k = `clip((1-P-floor(X*12/W)*0.035)/0.6,0,1)`; return `if(lt(mod(X*12/W,1),${smooth(k)}),B,A)`; },
  // A transition never changes the colours of the picture (tests/reference-only.test.mjs): what it adds is white, black or grey.
  // a 6 by 10 grid flips on a diagonal: each tile grows as a white square, then opens on the new shot as the white fades
  checkerboard: () => {
    const C = plane(yuv('#ffffff')), c = 'floor(X*6/W)', r = 'floor(Y*10/H)', fx = 'mod(X*6/W,1)', fy = 'mod(Y*10/H,1)';
    const k = `clip((1-P-(${c}+${r})/14*0.6)/0.4,0,1)`;
    return `if(lt(${k},0.5),if(lt(abs(${fx}-0.5),${k})*lt(abs(${fy}-0.5),${k}),${C},A),B*(${k}*2-1)+${C}*(2-${k}*2))`;
  },
  // a soft white glow drifts across the frame and blooms while the shots cross-fade under it
  'light-leak': () => {
    const g = `exp(-(pow(X/W-(1.25-1.5*(1-P)),2)*5+pow(Y/H-0.38,2)*2.2))*sin(PI*(1-P))`, mx = `(A*P+B*(1-P))`;
    return `if(eq(PLANE,0),clip(${mx}+165*${g},0,235),${mx}+(128-${mx})*clip(1.2*${g},0,1))`;
  },
  // zooms into the outgoing shot and out of the incoming one with a radial blur (five samples toward the centre)
  // o.from, o.at: [x, y] where each zooms, as parts of the frame (punchAt at zoomOf below): the outgoing shot's face, the incoming one's;
  // without, the frame's middle (take 2 v5, 12-12: a face right of centre slid half off the right edge in the blur)
  'zoom-blur': (o = {}) => {
    const q = '(1-P)', z = `if(lt(${q},0.5),1+1.3*pow(${q}*2,2),1+1.3*pow(2-${q}*2,2))`, sp = `(0.05*sin(PI*${q}))`, c = { a: o.from || [], b: o.at || [] };
    const s = (src, j) => { const [x, y] = c[src], cx = x == null ? 'W/2' : `W*${x}`, cy = y == null ? 'H/2' : `H*${y}`; return at(src, `${cx}+(X-${cx})/((${z})*(1+${sp}*${j}))`, `${cy}+(Y-${cy})/((${z})*(1+${sp}*${j}))`); };
    const avg = src => `(${[0, 1, 2, 3, 4].map(j => s(src, j)).join('+')})/5`;
    return `if(lt(${q},0.5),${avg('a')},${avg('b')})`;
  },
  // a fast camera pan: the old shot smears off to the left and the new one smears in behind it
  'whip-pan': () => {
    const q = '(1-P)', e = smooth(q), s = j => { const x = `(X+W*${e}+0.16*W*sin(PI*${q})*${j})`; return `if(lt(${x},W),${at('a', x, 'Y')},${at('b', `${x}-W`, 'Y')})`; };
    return `(${[-1, -0.6, -0.2, 0.2, 0.6, 1].map(j => s(`(${j})`)).join('+')})/6`;
  },
  // a hard cut that lands close and snaps back to the full frame
  // o.at: [x, y] where it zooms in, as parts of the frame (punchAt below): on the face, with the whole face kept in the frame (take 2, 12-12)
  'zoom-punch': (o = {}) => { const z = '(1+0.38*pow(P,3))', [x, y] = o.at || []; return x == null ? at('b', `W/2+(X-W/2)/${z}`, `H/2+(Y-H/2)/${z}`) : at('b', `W*${x}+(X-W*${x})/${z}`, `H*${y}+(Y-H*${y})/${z}`); },
  // a hard cut that hits: the new shot shakes and settles
  shake: () => { const z = '(1+0.12*P)'; return at('b', `W/2+(X-W/2)/${z}+0.05*W*P*sin((1-P)*38)`, `H/2+(Y-H/2)/${z}+0.028*H*P*cos((1-P)*51)`); },
  // the old shot tears away from the top down: a fibrous edge made once, a paper core along it, the sheet lifting on a growing shadow (kit/torn-paper.cjs)
  'torn-paper': (o = {}) => require('./torn-paper.cjs').expr(o),

  // a film burn: the frame flares purple and pink with grain, then tears open in a rough round hole with the new shot behind it. Four frames at
  // 24 a second, as a reference has it. The one transition with a color of its own: the burn is what it is
  'film-burn': () => {
    const q = '(1-P)', y = '(Y/H)', c = h => yuv(h), lerp = (a, b, t0, t1) => `(${a}+(${b - a})*clip((${y}-${t0})/${(t1 - t0).toFixed(3)},0,1))`;
    // a color that runs down the frame: [[where, #color], ...]. One expression a plane
    const down = S => { const g = k => S.slice(1).reduceRight((rest, [t1, hex], i) => { const [t0, was] = S[i], e = lerp(c(was)[k], c(hex)[k], t0, t1); return rest ? `if(lt(${y},${t1}),${e},${rest})` : e; }, ''); return `if(eq(PLANE,0),${g(0)},if(eq(PLANE,1),${g(1)},${g(2)}))`; };
    const burn = `if(lt(${q},0.2),${down([[0, '#fffdf8'], [0.12, '#fff3fb'], [0.2, '#ee74ee'], [0.5, '#a03cf5'], [1, '#7d4af0']])},if(lt(${q},0.45),${down([[0, '#a9b6ea'], [0.22, '#3f74d8'], [0.32, '#efb9e6'], [1, '#f6c3ee']])},${down([[0, '#8a55a8'], [0.45, '#b065d8'], [1, '#62b4f2']])}))`;
    const grain = `(if(eq(PLANE,0),22*(mod(abs(sin(floor(X*540/W)*12.9898+floor(Y*960/H)*78.233+floor(${q}*9)*37.7)*43758.5453),1)-0.5),0))`;
    // the hole: it comes in from the left, sits in the middle, and opens over the frame. Its edge is torn, with a bright rim. The edge costs the most, so it is only worked out near it
    const dx = `(X/W-(0.5-0.46*lt(${q},0.45)))`, dy = `((Y/H-(0.52-0.25*lt(${q},0.45)))*H/W)`, a = `atan2(${dy},${dx})`, d = `sqrt(${dx}*${dx}+${dy}*${dy})`, r0 = `if(lt(${q},0.2),0,if(lt(${q},0.45),0.4,0.455+2.1*max(0,${q}-0.5)))`;
    const tear = (n, k) => `${k}*(mod(abs(sin(floor((${a}+4)*${n})*12.9898+${n})*43758.5453),1)-0.5)`, r = `(${r0})*(1+0.05*sin(${a}*3+1)+0.03*sin(${a}*7+2)+${tear(26, 0.045)}+${tear(90, 0.03)})`, light = `clip(${burn}+${grain},0,255)`;
    return `if(lt(${d},(${r0})*0.87),B,if(gt(${d},(${r0})*1.13+0.02)+lt(${q},0.2),${light},if(lt(${d},${r}),B,if(lt(${d},${r}+0.008),${plane(yuv('#ffe6f7'))},${light}))))`;
  },
  // a diagonal broadcast ribbon (red and white stripes between a white and a dark edge) sweeps up across the frame and
  // leaves the new shot behind it; no text, no marks
  'news-ribbon': o => {
    const R = plane(yuv(o.ribbon || '#e10600')), Wt = plane(yuv('#ffffff')), D = plane(yuv('#111111'));
    const d = `((1-Y/H+(X/W)*0.32)/1.32-((1-P)*1.7-0.25))`, s = `mod((X/W)*9+(Y/H)*5,1)`;
    return `if(lt(${d},-0.3),B,if(lt(${d},-0.285),${Wt},if(lt(${d},-0.02),if(lt(${s},0.5),${R},${Wt}),if(lt(${d},0),${D},A))))`;
  },
  // Title exits (kit/rules.cjs TITLE_EXIT_MOVES; not in kit/transitions.json: a title's "exit" asks for them).
  // polaroid: the outgoing picture shrinks into a tilted print with a border of the look's paper (o.paper, kit/look.cjs; deeper at the foot) and slides off
  // to the right, the new shot under it. The same numbers as polaroidAt() in kit/overlay.html, which moves the title.
  polaroid: o => {
    const q = '(1-P)', a = `min(1,${q}/0.55)`, e = smooth(a), b = `max(0,(${q}-0.45)/0.55)`, s = `(1-0.42*${e})`, th = `(-0.1*${e})`;
    const px = `(X-W/2-1.25*W*${b}*${b})`, py = `(Y-H/2+0.06*H*${b})`;
    const u = `((${px}*cos(${th})+${py}*sin(${th}))/${s}+W/2)`, v = `((${py}*cos(${th})-${px}*sin(${th}))/${s}+H/2)`, bw = '(0.035*W)';
    return `if(between(${u},0,W-1)*between(${v},0,H-1),${at('a', u, v)},if(between(${u},-${bw},W+${bw})*between(${v},-${bw},H+3*${bw}),${plane(yuv(o.paper || '#f7f5ee'))},B))`;
  },
  // glitch-slice: 14 horizontal bands of the outgoing picture tear out sideways, odd and even bands opposite ways, each
  // starting at its own moment, with the colour planes a little apart; the new shot is under them. The same bands and
  // shifts as sliceAt() in kit/overlay.html, which tears the title.
  'glitch-slice': () => {
    const q = '(1-P)', b = 'floor(Y*14/H)', r = `mod(abs(sin((${b}+1)*12.9898)*43758.5453),1)`, k = `clip((${q}-${r}*0.35)/0.65,0,1)`;
    const x = `(X-if(mod(${b},2),-1.1,1.1)*W*${k}*${k}+if(eq(PLANE,0),0,0.012*W*sin(PI*${q})))`;
    return `if(between(${x},0,W-1),${at('a', x, 'Y')},B)`;
  }
};

const isCustom = m => m && typeof m === 'object' && CUSTOM[m.custom];
// the xfade options for a mode from kit/transitions.json: "transition=<mode>" or "transition=custom:expr='...'". o.paper: the look's paper for a print.
// The expressions are written in Y, U and V: both inputs must be yuv420p, else an RGB picture reads them as green, blue and red (lap5d: a green border)
function xfadeOpts(m, o = {}) {
  if (typeof m === 'string') return `transition=${m}`;
  if (!isCustom(m)) throw new Error('unknown drawn transition ' + JSON.stringify(m));
  return `transition=custom:expr='${CUSTOM[m.custom]({ ribbon: m.ribbon, paper: o.paper, at: o.at, from: o.from })}'`;
}
const label = m => typeof m === 'string' ? `ffmpeg xfade ${m}` : isCustom(m) ? `drawn ${m.custom} (xfade custom expression, kit/xfx.cjs)` : String(m);
// where a zoom-punch zooms in (o.at), from the face track (build/facezone.json { fps, size, zones: [[x0, y0, x1, y1], ...] }), t0 to t1 in reel seconds.
// The track can be read off a picture that already has the punch, so the face box is the narrowest in that time (the shot as it settles, take 2:
// 707.9 to 1080 at the cut, 672.7 to 1029.5 settled). The point then moves as little as it must for the whole box, a margin m inside, to stay in the
// frame at the punch's 1.38: about the face's own middle a face near the edge is pushed out (take 2 frame 513). undefined: no track, the frame's middle
function punchAt(fz, t0, t1 = t0 + 1, z = 1.38, m = 0.04) {
  const zs = fz && fz.zones, fps = (fz && fz.fps) || 8, [W, H] = (fz && fz.size) || [1080, 1920]; if (!zs || !zs.length) return undefined;
  let box = null; for (let k = Math.max(0, Math.round(t0 * fps)); k <= Math.min(zs.length - 1, Math.round(t1 * fps)); k++) { const b = zs[k]; if (b && (!box || b[2] - b[0] < box[2] - box[0])) box = b; }
  if (!box) return undefined;
  const fit = (a, b, S) => { const lo = (b * z - S * (1 - m)) / (z - 1), hi = (a * z - S * m) / (z - 1), c = (a + b) / 2; return Math.min(S, Math.max(0, lo <= hi ? Math.min(hi, Math.max(lo, c)) : c)); };
  return [+(fit(box[0], box[2], W) / W).toFixed(3), +(fit(box[1], box[3], H) / H).toFixed(3)];
}
// the deepest zoom of a transition, for punchAt's clamp: zoom-blur's 2.3 times its farthest blur sample's 1.2; else zoom-punch's 1.38
const zoomOf = m => (isCustom(m) && m.custom === 'zoom-blur' ? 2.76 : 1.38);
module.exports = { CUSTOM, xfadeOpts, isCustom, label, yuv, punchAt, zoomOf };
