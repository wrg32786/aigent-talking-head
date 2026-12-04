// How a reel sets its captions, read off every frame of it (frames.json, kit/frames_log.py): small plain lines that stay in one band of the picture. A draft that
// copies it puts its own there too, in the same plain style and size, and not on the chest or the hands because that is where ours used to be. kit/look.cjs decides.
// In: a frames.json record, or the folder of a breakdown that has one
// Out: { at, tall, share } (shares of the frame's height, and of its time), or null for a reel with no such captions; and the same as Style lines of a Reel.md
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
module.exports = { band, of, lines };
