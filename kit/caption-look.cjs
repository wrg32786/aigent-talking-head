// How a reel sets its captions, read off every frame of it (frames.json, kit/frames_log.py): small plain lines that stay in one band of the picture. A draft that
// copies it puts its own there too, in the same plain style and size, and not on the chest or the hands because that is where ours used to be. kit/look.cjs decides.
// And in what color: the reel's own caption color. Gold captions under gold titles stay with the big words when somebody picks the title colors; they are not
// "the small words" of a title, which is how Loop 4c got white captions under a reel whose captions are gold.
// In: a frames.json record, or the folder of a breakdown that has one; the Style lines of a Reel.md; the colors somebody picked
// Out: { at, tall, share } (shares of the frame's height, and of its time), or null for a reel with no such captions; the same as Style lines of a Reel.md;
//      and the color of the captions; plain(hex): a color with no hue (white, grey or black), which type sense counts the colors of a reel by too
'use strict';
const fs = require('fs'), path = require('path');
const mid = l => [...l].sort((a, b) => a - b)[l.length >> 1], at = x => (x.box[1] + x.box[3] / 2) / 100, long = x => x.f1 - x.f0 + 1;

function band(F) {
  const small = ((F || {}).texts || []).filter(x => x.size === 'small'); if (!small.length) return null;
  const inside = y => small.filter(x => Math.abs(at(x) - y) <= 0.04), time = l => l.reduce((a, x) => a + long(x), 0), best = small.map(at).reduce((a, y) => (time(inside(y)) > time(inside(a)) ? y : a)), l = inside(best);
  const up = new Set(); for (const x of l) for (let f = x.f0; f <= x.f1; f++) up.add(f); const share = up.size / F.frames;
  // a few small words somewhere are no captions
  return share >= 0.15 && time(l) >= time(small) * 0.6 ? { at: +mid(l.map(at)).toFixed(2), tall: +mid(l.map(x => x.box[3] / 100)).toFixed(3), share: +share.toFixed(2) } : null;
}
const of = dir => { try { return band(JSON.parse(fs.readFileSync(path.join(dir, 'frames.json'), 'utf8'))); } catch { return null; } };
// a measured band goes over the breakdown's guess of a caption style. One that says where its captions are (caption-at) was measured on a plate, or written by hand
const lines = (dir, style = {}) => { const b = dir && !style['caption-at'] && of(dir); return b ? { captions: 'classic', 'caption-at': b.at.toFixed(2), 'caption-size': b.tall <= 0.03 ? 'small' : 'medium', 'caption-case': 'as-said' } : {}; };

// ---------- the color ----------
const HEX = /^#[0-9a-f]{6}$/i, rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), plain = h => { const v = rgb(h); return Math.max(...v) - Math.min(...v) < 40; };
const far = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
// a caption color that is also the color of a title's small words: white, grey or black. A color with a hue is the captions' own. Returns it, or null
const small = (style = {}) => { const c = String(style['caption-color'] || '').toLowerCase(); return HEX.test(c) && plain(c) ? c : null; };
// the color of a draft's captions. style: the reel's Style lines. mine: [key, small, accent] somebody picked, or none: then the reel's own.
// A plain one stays. One with a hue becomes the picked color nearest to it, which for captions in the color of the big words is the picked key color
function color(style = {}, mine = null) {
  const c = String(style['caption-color'] || '').toLowerCase(), l = (mine || []).filter(x => HEX.test(x || '')).map(x => x.toLowerCase()); if (!HEX.test(c)) return null;
  return !l.length || plain(c) || l.includes(c) ? c : l.reduce((a, b) => (far(b, c) < far(a, c) ? b : a));
}
module.exports = { band, of, lines, small, color, plain };
