// A caption reads against the picture under it. In Loop 4d the small gold captions of the copied reel stood on a beige shirt with the faint shadow every text
// has: 1.3 to 1 against the picture round the letters, and the person could not read "for internet back at camp". The draft now measures the picture where each
// caption stands, at its time (the band of the caption line in the frame of the clip, averaged by ffmpeg), against the caption's color. Under 3 to 1, the WCAG
// floor for large text that kit/legibility.py holds a render to, the caption gets the treatment of that reel: a soft dark shadow and a soft dark patch behind it
// (shadow "strong", contrast 1, drawn by kit/text-ink.cjs: 3.4 to 1 on that shirt). Over a dark picture nothing changes. kit/legibility.py does the same for a
// finished render, after it; this is the draft, the storyboard and the quick preview, before anybody looks.
// In: the folder of a draft (cut.json, captions.js, its clips) and the look's caption color and line (kit/look.cjs)
// Out: those captions with shadow and contrast where the picture is close to their color (and contrastRead, the ratio read); a line for the log
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), R = require('./rules.cjs'), LK = require('./look.cjs');
// floor: the least contrast. band: the height of the caption line that is read, and how much of the width (the middle of it)
const LIMIT = { floor: 3, band: 70, width: 0.6 };
const lum = ([r, g, b]) => { const l = v => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * l(r) + 0.7152 * l(g) + 0.0722 * l(b); };
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), rgb = h => [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16));
// the colors of the caption line in one frame of a clip, in CELLS parts across, or null when it cannot be read
const CELLS = 12;
// seg: the part of the cut, whose zoom and punch (kit/assemble.cjs: the window (1 - 1/zoom) x punch from the top left) put another part of the clip there
function band(file, t, y, seg = {}) {
  const z = Math.max(1, +seg.zoom || 1), px = seg.punchX ?? 0.5, py = seg.punchY ?? R.PUNCH.y, at = (q, c) => (q + (z - 1) * c) / z; // where a point of the frame is in the clip
  try { const h = Math.max(2, Math.round(LIMIT.band / z)), w = Math.max(CELLS, Math.round((1080 * LIMIT.width) / z)), x0 = Math.round(at(0.5, px) * 1080 - w / 2), y0 = Math.round(at(y / 1920, py) * 1920 - h / 2);
    const out = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(Math.max(0, t)), '-i', file, '-frames:v', '1', '-vf', `scale=1080:1920,crop=${w}:${h}:${Math.max(0, Math.min(1080 - w, x0))}:${Math.max(0, Math.min(1920 - h, y0))},scale=${CELLS}:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 });
    return out.length >= CELLS * 3 ? Array.from({ length: CELLS }, (_, i) => [out[i * 3], out[i * 3 + 1], out[i * 3 + 2]]) : null; } catch { return null; }
}
// what the captions need, from the colors under each one: [{ f, under }] of the ones under the floor. read(file, t, y): the colors there (band, or a
// stand-in), one or more. A caption that stands on a light shirt in its middle and on dark trees at its ends cannot be read in its middle: the poorer quarter counts
function plan(caps, cut, build, { color, y }, read = band) {
  const T = R.timeline(cut).segs, ink = lum(rgb(color)), cover = (cut.inserts || []).filter(x => !x.skip && +x.dur > 0);
  return (caps.flips || []).filter(f => f && f.mode === 0 && f.shadow == null && f.contrast == null).flatMap(f => {
    const t = (+f.start + Math.min(+f.end, +f.start + 3)) / 2, g = T.find(x => t >= x.start && t < x.end); if (!g || !g.s.file || cover.some(x => t >= +x.at && t < +x.at + +x.dur)) return []; // over B-roll the picture is another one
    const c = read(path.resolve(build, g.s.file), (+g.s.in || 0) + t - g.start, y, g.s); if (!c || !c.length) return [];
    const r = (Array.isArray(c[0]) ? c : [c]).map(x => ratio(ink, lum(x))).sort((a, b) => a - b), under = r[Math.floor((r.length - 1) / 4)];
    return under < LIMIT.floor ? [{ f, under: +under.toFixed(2) }] : [];
  });
}
// a draft is done, or a render starts: the captions of build/captions.js that need it get the treatment
function into(build, read = band) {
  const capF = path.join(build, 'captions.js'), cutF = path.join(build, 'cut.json'); if (!fs.existsSync(capF) || !fs.existsSync(cutF)) return [];
  const { look } = LK.open(build), w = look.words || {}, color = /^#[0-9a-f]{6}$/i.test(w.captionColor || '') ? w.captionColor : '#ffffff', caps = R.readCaptions(capF);
  // where the caption line is drawn: its height in the look, and never under the app's caption area (the layout pass keeps it above that)
  const y0 = +w.captionAt ? +w.captionAt * 1920 : +w.captionY || 1300, sb = +(((w.safeFrame || {}).safe || {}).bottom) || 0, y = sb ? Math.min(y0, 1920 - sb - LIMIT.band / 2) : y0;
  const need = plan(caps, JSON.parse(fs.readFileSync(cutF, 'utf8')), build, { color, y }, read); if (!need.length) return [];
  // contrastRead: what it was read at, so the regroup of a later pass (kit/caption-breaks.cjs) knows the shadow is the draft's and no hand edit
  for (const { f, under } of need) Object.assign(f, { shadow: 'strong', contrast: 1, contrastRead: under });
  fs.writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return [`captions: ${need.length} on a picture close to their color (${need.slice(0, 3).map(x => `"${x.f.text}" ${x.under}:1`).join(', ')}${need.length > 3 ? ', ...' : ''}) get a soft dark shadow and patch, as the reel's captions have`];
}
module.exports = { LIMIT, lum, ratio, band, plan, into };
