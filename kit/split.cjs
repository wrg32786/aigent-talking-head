// B-roll split layouts for cut.json inserts (kit/assemble.cjs, Studio's b-roll lane). Will, 2026-11-20: "the top split
// slightly behind my head, plus a framed box smaller than the presenter".
//   "top"   Split: the b-roll fills the top half and you fill the bottom half, moved so the top of your head reaches a
//           little into the panel's lower edge; with the person mask (kit/mask.py) your head draws over the panel, so
//           the panel sits behind it. Without the mask your head stays a little under the seam (110 px: the face track finds the crown under a cap or big hair, so less cut it off).
//   "frame" Framed: two rounded cards on a soft backdrop. The b-roll in a wide card up top, you smaller in a card below,
//           with your head breaking out over its top edge (the person mask again). A thin accent border and a soft glow.
// Your face is found per moment by kit/facezone.py (build/facezone.json); "faceY" (0..1) is the fallback.
// A 4:5 or 1:1 version of the reel (kit/export-frame.cjs) passes its frame, { y0, h } on the 1080x1920 canvas: the
// split then halves that frame and the framed cards are fitted into it.
// With "speaker" ({ h, eye, cx }: face height, eye line and centre as shares of the frame; a recreation takes them from the
// reference's split shots, kit/ref-screen.cjs) your picture is scaled until your face has that size and place. It always fills
// the panel from top to bottom; past its sides the room is drawn on, soft (kit/assemble.cjs).
// "frameStyle": "box" on a "frame" insert is the head-over-box look (the reference reel, 2026-12-03): the b-roll in a
//           rounded card up top, and your own picture, room and all, in a square box with a thin outline and eight small
//           square handles, like a selected layer in an editor. The cut-out person (kit/mask.py) is laid over the box,
//           so your head, hair and a raised hand spill over its top edge. The sides stay clean: kit/assemble.cjs draws
//           the backdrop beside the box back over the person, since a close take's shoulders run off its own frame. Nothing is drawn on the person: no outline, glow or
//           shadow, only the cutout's own 1 to 2 px feather (kit/mask_refine.py tighten). Without the mask you stay
//           inside the box.
// Insert keys: "overlap" (px the head reaches into the split panel, default 72), "frameColor" (border and glow,
// default #3d8bff), "frameBg" ([top, bottom] backdrop colours, default cream to lavender; in a reel with colours of its own both
// follow those, kit/look.cjs frameOf), "fit" on a "top" insert:
// "cover" (the clip fills the panel, its sides cropped) or "whole" (the whole clip sharp, flush on the seam, over a
// blurred copy of itself, so your head rises in front of it). A wide clip (16:9, a website) is shown whole by default.
const W = 1080, H = 1920;
const PLACES = ['full', 'top', 'pip', 'frame', 'stacked-bands', 'flicker']; // the last two are kit/broll-places.cjs
const SPLIT = ['top', 'frame'];
const FRAME = { top: { x: 54, y: 72, w: 972, h: 760, r: 40 }, card: { x: 96, y: 1110, w: 888, h: 740, r: 40 }, scale: 0.9, breakout: 60, border: 4, capY: 912 };
// the head-over-box geometry: the box is a little narrower than your picture at scale (0.8 x 1080 = 864), so your face
// can be centred in it, and it runs off the bottom
const BOX = { top: { x: 94, y: 236, w: 892, h: 736, r: 28 }, card: { x: 150, y: 1336, w: 780, h: 584, r: 0 }, scale: 0.8, breakout: 190, border: 4, capY: 1030, handle: 22 };
const DEF_COLOR = '#3d8bff', DEF_BG = ['#f4ede3', '#e7e2f3'];
// repo-mode breakout (plan.content.bands, kit/repo-broll.mjs REPO_STYLE): about 45% repo card, 10% caption band, 45% you
const REPO_BANDS = { repo: 0.45, captions: 0.10, you: 0.45 };
const SHADOW_H = 36;
const even = n => Math.round(n / 2) * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function frameFromBands(bands, H = 1920, W = 1080) {
  const b = bands && typeof bands === 'object' ? bands : REPO_BANDS;
  const repo = clamp(+b.repo || REPO_BANDS.repo, 0.25, 0.65), cap = clamp(+b.captions || REPO_BANDS.captions, 0.06, 0.2);
  const y1 = even(H * repo), y2 = even(H * (repo + cap)), r = b.radius != null ? clamp(+b.radius, 8, 80) : 36, pad = 48;
  const br = b.breakout != null ? clamp(+b.breakout, 20, 200) : 88;
  const topH = even(Math.max(120, y1 - pad - 16));
  const cardH = even(Math.max(160, H - y2 - pad));
  // captions sit in the free upper part of the middle band, above the head that breaks out of the box
  const capY = even(y1 + Math.min(64, Math.max(32, (y2 - y1 - br) * 0.45)));
  return {
    top: { x: pad, y: even(Math.max(16, y1 - pad - topH)), w: W - pad * 2, h: topH, r },
    card: { x: even(pad * 1.5), y: y2, w: W - even(pad * 3), h: cardH, r },
    scale: 0.9, breakout: br, border: 4, capY,
  };
}
const MIN_SCALE = 0.5; // half size still fills half the frame
// one face-zone row (eyebrows to chin with a margin, kit/facezone.py) to YuNet's face height and eye line, the ruler of "speaker"
const ZONE_H = 1.165, ZONE_EYE = 0.294;
// CAP: how far a cap or hair may rise over the crown the face track finds (it finds the bare crown, a little lower)
const CAP = 60;
const median = a => { if (!a.length) return null; const s = [...a].sort((p, q) => p - q); return s[Math.floor(s.length / 2)]; };

// the face over an insert's span: median crown (top of the head) and face centre x, from facezone.json; high: the highest crown of the span (lap3i: placed by
// the middle crown alone, the panel came down on the cap of a person who rose)
function faceOver(fz, at, dur) {
  if (!fz || !Array.isArray(fz.zones) || !fz.fps) return null;
  const i0 = Math.max(0, Math.floor(at * fz.fps)), i1 = Math.min(fz.zones.length - 1, Math.ceil((at + dur) * fz.fps));
  const zs = fz.zones.slice(i0, i1 + 1).filter(Boolean);
  if (!zs.length) return null;
  return { crown: median(zs.map(z => +z[4])), high: Math.min(...zs.map(z => +z[4])), cx: median(zs.map(z => (+z[0] + +z[2]) / 2)), top: median(zs.map(z => +z[1])), bottom: median(zs.map(z => +z[3])), h: median(zs.map(z => (z[3] - z[1]) / ZONE_H)), eye: median(zs.map(z => +z[1] + ZONE_EYE * (z[3] - z[1]))) };
}

// geometry for one insert: where the b-roll goes, how your picture is scaled (s) and moved (dx, dy), the head band
// drawn over the panel or card edge (output rows y0..y1) and the caption line for the span
function layout(ins, face, { mask = true, frame = null } = {}) {
  const place = SPLIT.includes(ins && ins.place) ? ins.place : null;
  if (!place) return null;
  // the frame the layout fills: the whole reel, or the 4:5 or 1:1 window on it
  const fy = frame ? +frame.y0 || 0 : 0, fh = frame ? +frame.h || H : H, k = fh / H;
  const crown = face && face.crown != null ? face.crown : fy + (ins.faceY != null ? +ins.faceY : 0.4) * fh - 330 * k;
  if (place === 'top') {
    // the head band runs past the seam by the shadow's height, so the shadow falls on the room behind you and never
    // draws a line across your head (report 4 item 18)
    const over = mask ? clamp(ins.overlap != null ? +ins.overlap : 72, 0, 200) : -110, half = even(fh / 2), seam = fy + half;
    // the old split (face centred in the bottom half) when there is no face track and no faceY
    // with the cut-out the middle crown reaches into the panel and the band runs up past the highest one; without it the highest crown stays under the seam
    const high = face && face.high != null ? +face.high : crown, dy = Math.round(clamp(face || ins.faceY != null ? seam - over - (mask ? crown : high) : half - ((ins.faceY != null ? +ins.faceY : 0.4) * fh - fh / 4), 0, half));
    const want = ins.speaker && +ins.speaker.h > 0 ? ins.speaker : null;
    if (want && face && face.h > 0) {
      const s0 = clamp(+want.h * fh / face.h, MIN_SCALE, 1.25), s = Math.abs(s0 - 1) > 0.1 ? s0 : 1, /* a face within a tenth of the size: no soft sides for that */ sw = even(W * s), sh = even(H * s);
      // your picture has to reach from the seam to the bottom; from side to side it may stop short
      const y = Math.round(clamp(fy + want.eye * fh - face.eye * s, (fy + fh) * (1 - s), seam - fy * s));
      const cx = (+want.cx ? clamp(+want.cx, 0.3, 0.7) : 0.5) * W, x = Math.round(clamp(cx - face.cx * s, Math.min(0, W - sw), Math.max(0, W - sw)) / 2) * 2;
      return { place, panel: { x: 0, y: fy, w: W, h: half }, seam, s, sw, sh, dx: x, dy: y, band: mask && over > 0 ? { y0: Math.max(fy, Math.min(seam - over - 150, Math.round(high * s + y) - CAP)), y1: Math.min(fy + fh, seam + SHADOW_H + 4) } : null, capY: Math.round(seam - Math.max(over, 0) - 110), mask };
    }
    return { place, panel: { x: 0, y: fy, w: W, h: half }, seam, s: 1, dx: 0, dy, band: mask && over > 0 ? { y0: Math.max(fy, Math.min(seam - over - 150, high + dy - CAP)), y1: Math.min(fy + fh, seam + SHADOW_H + 4) } : null, capY: Math.round(seam - Math.max(over, 0) - 110), mask };
  }
  const lk = ins.look || ins; // a render has the look of the clip apart (kit/look.cjs)
  const fit = r => (frame ? { ...r, y: Math.round(fy + r.y * k), h: even(r.h * k) } : r);
  const box = !!(ins && ins.frameStyle === 'box' && !ins.bands);
  const base = ins && ins.bands ? frameFromBands(ins.bands, H, W) : box ? BOX : FRAME;
  const F = { ...base, top: fit(base.top), card: fit(base.card), capY: Math.round(fy + base.capY * k) }, s = F.scale, sw = even(W * s), sh = even(H * s), c = F.card;
  const cx = face && face.cx != null ? face.cx : W / 2;
  const dx = Math.round(clamp(W / 2 - cx * s, c.x + c.w - sw, c.x));
  // the box's breakout is scaled with a 4:5 or 1:1 frame, like its caption line, so the head stays under the captions
  const want = mask ? c.y - (box ? F.breakout * k : F.breakout) : c.y + 36;
  // your picture has to cover the card: all of it on the reel, only the window's rows on a 4:5 or 1:1 version
  const dy = Math.round(clamp(want - crown * s, c.y + c.h - (fy + fh) * s, c.y - fy * s));
  // the box: the person is drawn from under the b-roll card down, so whatever rises over the box (head, hair, a hand) is on top
  // (from under the b-roll card down: a lamp or chair back the mask keeps by mistake never draws over the card)
  const band = !mask ? null : box ? { y0: F.top.y + F.top.h, y1: fy + fh } : { y0: Math.max(fy, c.y - F.breakout - 190), y1: c.y + F.border + 2 };
  return { place, panel: { ...F.top }, card: { ...c }, s, sw, sh, dx, dy, band, capY: F.capY, ...(box ? { box: true, handle: F.handle, border: F.border } : {}),
    color: /^#[0-9a-f]{6}$/i.test(lk.frameColor || '') ? lk.frameColor : DEF_COLOR,
    bg: Array.isArray(lk.frameBg) && lk.frameBg.every(x => /^#[0-9a-f]{6}$/i.test(x)) ? lk.frameBg.slice(0, 2) : DEF_BG,
    shadow: !!(ins && ins.bands), mask };
}

// how a clip fills the split panel (report 4 item 21): the insert's own "fit" wins; else a wide clip (16:9 and wider,
// such as a website) is shown whole and anything squarer covers. dims is the clip's { w, h }; unknown means cover.
const WIDE = 1.6;
function fitOf(ins, dims) {
  const ok = dims && dims.w > 0 && dims.h > 0;
  if (ins && ins.fit === 'cover') return 'cover';
  if (ins && ins.fit === 'whole') return ok ? 'whole' : 'cover';
  return ok && dims.w / dims.h >= WIDE ? 'whole' : 'cover';
}
// where the whole clip sits in a panel pw x ph: as large as fits, centred, its lower edge on the seam
function wholeBox(pw, ph, dims) {
  const k = Math.min(pw / dims.w, ph / dims.h), w = Math.min(pw, even(dims.w * k)), h = Math.min(ph, even(dims.h * k));
  return { x: Math.round((pw - w) / 2), y: ph - h, w, h };
}

// a face zone [x0, y0, x1, y1, crownY] in your picture to where it sits in the layout
function mapZone(z, g) {
  if (!z || !g) return z;
  const m = (v, o) => Math.round(v * g.s + o);
  return [m(z[0], g.dx), m(z[1], g.dy), m(z[2], g.dx), m(z[3], g.dy), m(z[4], g.dy)];
}

// the frames of a split insert ("top") where the panel comes down on the head: its top (the crown, CAP up for a cap or hair) above the rows the cut-out lays
// over the panel, or with no cut-out above the seam. g: the layout when it is known. [{ t, by }] (by: px of the head under the panel), [] when none
function headCovered(ins, fz, { mask = true, frame = null, g = null } = {}) {
  if (!ins || ins.place !== 'top' || !fz || !Array.isArray(fz.zones) || !fz.fps) return [];
  const G = g || layout(ins, faceOver(fz, +ins.at, +ins.dur), { mask, frame }); if (!G) return [];
  const top = G.mask && G.band ? G.band.y0 : G.seam, out = [];
  for (let i = Math.max(0, Math.ceil(+ins.at * fz.fps)); i <= Math.min(fz.zones.length - 1, Math.floor((+ins.at + +ins.dur) * fz.fps)); i++) { const z = fz.zones[i]; if (!z) continue; const head = mapZone(z, G)[4] - CAP; if (head < top - 1) out.push({ t: +(i / fz.fps).toFixed(2), by: Math.round(top - head) }); }
  return out;
}

// a full-screen insert covers you, so there is no face to keep captions off while it is up (less its fade or slide)
function coverZones(zones, fps, inserts) {
  const out = zones.slice();
  for (const s of inserts || []) {
    if (s.skip || (s.place && s.place !== 'full') || !(+s.dur > 0)) continue;
    const soft = k => { const c = s[k === 'in' ? 'cutIn' : 'cutOut']; return c && !/^(cut|match-cut|glitch)$/.test(c.transition) ? +c.seconds || 0.3 : 0; }, edge = k => soft(k) || (/^(fade|pop|slide-)/.test((s.fx || {})[k] || '') ? 0.3 : 0);
    for (let i = Math.ceil((+s.at + edge('in')) * fps); i < Math.min(out.length, (+s.at + +s.dur - edge('out')) * fps); i++) out[i] = null;
  }
  return out;
}

// your scaled picture [src] as the split's lower panel [out], 1080 x g.panel.h from the seam on. Where it stops short of a
// side, its own outer edge is stretched out and blurred behind it, and the picture fades into that over a few pixels.
function speakerFilters(g, src, out, win) {
  const h = g.panel.h, y = g.seam - g.dy, L = Math.max(0, g.dx), R = Math.max(0, W - g.dx - g.sw), head = `[${src}]${win},scale=${g.sw}:${g.sh}`;
  if (!L && !R) return [`${head},crop=${W}:${h}:${-g.dx}:${y}[${out}]`];
  const inset = even(g.sw * 0.015), w = g.sw - 2 * inset, strip = even(g.sw * 0.07), fade = 60, p = `${out}x`;
  return [`${head},crop=${w}:${h}:${inset}:${y},split=3[${p}l][${p}r][${p}m]`, `[${p}m]split[${p}m1][${p}m2]`,
    `[${p}l]crop=${strip}:${h}:0:0,hflip,scale=${L + inset}:${h}[${p}l2]`, `[${p}r]crop=${strip}:${h}:${w - strip}:0,hflip,scale=${R + inset}:${h}[${p}r2]`,
    `[${p}l2][${p}m1][${p}r2]hstack=3,gblur=sigma=26[${p}b]`,
    // the fade is one still mask: geq on every frame would be slow
    `color=c=black:s=${w}x${h}:r=24:d=0.04,format=gray,geq=lum='255*clip(min(${L ? 'X' : fade}\,${R ? 'W-1-X' : fade})/${fade}\,0\,1)',loop=-1:1:0,setpts=N/24/TB[${p}k]`,
    `[${p}m2]setpts=PTS-STARTPTS[${p}m3]`, `[${p}m3][${p}k]alphamerge=shortest=1[${p}f]`, `[${p}b]setpts=PTS-STARTPTS[${p}b2]`, `[${p}b2][${p}f]overlay=${L + inset}:0:format=auto:shortest=1[${out}]`];
}

// the static chrome for the framed layout as an ffmpeg geq: the backdrop everywhere outside the two cards, a thin
// border and a soft glow around each; the cards are holes (alpha 0) that the b-roll and your picture show through
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
function chromeGeq(g) {
  if (g.box) return boxChromeGeq(g);
  const B = FRAME.border, A = rgb(g.color), T = rgb(g.bg[0]), Bt = rgb(g.bg[1] || g.bg[0]);
  const sd = r => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2, hw = r.w / 2 - r.r, hh = r.h / 2 - r.r;
    return `(hypot(max(abs(X-${cx})-${hw},0),max(abs(Y-${cy})-${hh},0))+min(max(abs(X-${cx})-${hw},abs(Y-${cy})-${hh}),0)-${r.r})`; };
  const d = `min(${sd(g.panel)},${sd(g.card)})`;
  // 0: distance, 1: border weight, 2: glow, 3: backdrop
  const glow = g.shadow ? '0.58*exp(-max(ld(0),0)/22)' : '0.42*exp(-max(ld(0),0)/26)';
  const pre = `st(0,${d});st(1,clip(0.5-ld(0),0,1));st(2,${glow})`;
  const ch = k => `${pre};st(3,${T[k]}+(${Bt[k] - T[k]})*Y/H);ld(1)*${A[k]}+(1-ld(1))*(ld(3)*(1-ld(2))+${A[k]}*ld(2))`;
  return `geq=r='${ch(0)}':g='${ch(1)}':b='${ch(2)}':a='255*clip(${d}+${B}+0.5,0,1)'`;
}
// the head-over-box chrome: the backdrop with a soft shadow round the b-roll card, holes for the card and the box, the
// box's outline (g.border px, centred on its edge) and eight square handles (white with an outline) on its corners and
// the middle of each side. The bottom handles sit on the frame's lower edge, so only their top halves show.
function boxChromeGeq(g) {
  const A = rgb(g.color), T = rgb(g.bg[0]), Bt = rgb(g.bg[1] || g.bg[0]), half = (g.border || 4) / 2, hs = (g.handle || 22) / 2, c = g.card;
  const sd = r => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2, hw = r.w / 2 - r.r, hh = r.h / 2 - r.r;
    return `(hypot(max(abs(X-${cx})-${hw},0),max(abs(Y-${cy})-${hh},0))+min(max(abs(X-${cx})-${hw},abs(Y-${cy})-${hh}),0)-${r.r})`; };
  const xs = [c.x, c.x + c.w / 2, c.x + c.w], ys = [c.y, c.y + c.h / 2, c.y + c.h];
  const pts = xs.flatMap(x => ys.map(y => [x, y])).filter(([x, y]) => !(x === xs[1] && y === ys[1]));
  const dh = pts.map(([x, y]) => `max(abs(X-${x}),abs(Y-${y}))`).reduce((a, b) => `min(${a},${b})`) + `-${hs}`;
  // 0: panel distance, 1: box distance, 2: handle distance, 3: backdrop with the card shadow, 4: handle cover,
  // 5: white inside a handle, 6: outline cover, 7: the holes
  const pre = `st(0,${sd(g.panel)});st(1,${sd({ ...c, r: 0 })});st(2,${dh});st(4,clip(0.5-ld(2),0,1));st(5,clip(-${(half + 0.5).toFixed(1)}-ld(2),0,1));st(6,clip(${half + 0.5}-abs(ld(1)),0,1));st(7,clip(0.5-min(ld(0),ld(1)),0,1))`;
  // straight alpha, layered handle over outline over backdrop: alpha = 8, colour = (premultiplied sum) / alpha, so a
  // half-covered outline pixel over a hole stays the outline's colour instead of picking up a pale backdrop fringe
  const al = `st(8,ld(4)+(1-ld(4))*(ld(6)+(1-ld(6))*(1-ld(7))))`;
  const ch = k => `${pre};${al};st(3,(${T[k]}+(${Bt[k] - T[k]})*Y/H)*(1-0.2*exp(-max(ld(0),0)/24)));(ld(4)*(ld(5)*255+(1-ld(5))*${A[k]})+(1-ld(4))*(ld(6)*${A[k]}+(1-ld(6))*(1-ld(7))*ld(3)))/max(ld(8),0.001)`;
  return `geq=r='${ch(0)}':g='${ch(1)}':b='${ch(2)}':a='${pre};${al};255*ld(8)'`;
}
// is the framed backdrop light (captions then draw in dark ink, kit/overlay.html)?
function lightBg(ins) {
  if (!ins || ins.place !== 'frame') return false;
  const { frameBg } = ins.look || ins, bg = Array.isArray(frameBg) && frameBg.every(x => /^#[0-9a-f]{6}$/i.test(x)) ? frameBg : DEF_BG;
  const [r, g, b] = rgb(bg[0]); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 150;
}
// a soft shadow under the split panel's lower edge (1080x36 RGBA), drawn under your head
const shadowGeq = () => `geq=r=0:g=0:b=0:a='110*pow(1-Y/H,2)'`;

module.exports = { speakerFilters, PLACES, SPLIT, FRAME, BOX, boxChromeGeq, REPO_BANDS, frameFromBands, SHADOW_H, CAP, WIDE, fitOf, wholeBox, faceOver, layout, headCovered, mapZone, coverZones, chromeGeq, shadowGeq, lightBg };
