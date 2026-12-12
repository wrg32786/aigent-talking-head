// Two more ways a B-roll clip sits on the reel, beside full, split, pip and the framed cards of kit/split.cjs:
//   "stacked-bands"  the clip in a band above you and a band below, and you in a band across the middle that holds your face for the
//                    whole span, from the top of the head to under the chin: the clip never covers the face, and you are not moved. On a
//                    4:5 or 1:1 version the bands are laid out again inside that frame, none cut off. Thin lines in the reel's frame colour
//                    part them (kit/look.cjs frameOf), none when the reel has no colours of its own.
//   "flicker"        the clip strobes in: it and the picture under it take turns frame by frame for its first five frames, then it holds
//                    like a full cutaway.
// In:  an insert of cut.json, the face track (build/facezone.json, on the frame's canvas) and the frame it is shown in ({ y0, h }: a 4:5 or 1:1
//      window on the 1080x1920 canvas, or none for the whole reel)
// Out: bands() your band and the clip bands inside that frame; drawBands() the ffmpeg lines kit/assemble.cjs adds for them; flickerOn() the
//      enable of a flicker's overlay
'use strict';
const W = 1080, H = 1920, FLICKER = 5, LINE = 6, FPS = 24;
const FACE = 0.24, CLIP = 0.12; // shares of the frame's height: the least your band is, and the least a clip band is worth showing
const even = n => Math.round(n / 2) * 2;
function bands(ins, fz, frame) {
  const fy = frame ? +frame.y0 || 0 : 0, fh = frame ? +frame.h || H : H, a = +ins.at || 0, d = +ins.dur || 0;
  const zs = fz && Array.isArray(fz.zones) && fz.fps ? fz.zones.slice(Math.max(0, Math.floor(a * fz.fps)), Math.ceil((a + d) * fz.fps) + 1).filter(Boolean) : [];
  // the face over the whole span: from the highest the head goes (the crown) to the lowest the chin goes, with a margin
  let y0, y1;
  if (zs.length) { y0 = Math.min(...zs.map(z => +(z[4] ?? z[1]))) - 24; y1 = Math.max(...zs.map(z => +z[3])) + 36; }
  else { const c = fy + (ins.faceY != null ? +ins.faceY : 0.4) * fh; y0 = c - 0.15 * fh; y1 = c + 0.15 * fh; }
  const grow = Math.max(0, FACE * fh - (y1 - y0)) / 2;
  y0 = Math.max(fy, even(y0 - grow)); y1 = Math.min(fy + fh, even(y1 + grow));
  // a sliver of clip above or below is no band: your band takes it
  if (y0 - fy < CLIP * fh) y0 = fy;
  if (fy + fh - y1 < CLIP * fh) y1 = fy + fh;
  return { face: { y0, y1 }, clips: [[fy, y0], [y1, fy + fh]].filter(([p, q]) => q > p), frame: { y0: fy, h: fh } };
}
// [vcur]: the picture so far; ins: the clip, fitted to the frame; on: its enable. With no clip band (a face that fills the frame) nothing is drawn
function drawBands({ k, vcur, ins, g, on, color }) {
  if (!g.clips.length) return { lines: [`[${ins}]nullsink`], out: vcur };
  const { face, frame } = g, lines = [`[${vcur}]split[bd${k}a][bd${k}b]`, `[bd${k}b]crop=${W}:${face.y1 - face.y0}:0:${face.y0}[bf${k}]`,
    `[bd${k}a][${ins}]overlay=0:${frame.y0}:eof_action=pass:${on}[bc${k}]`, `[bc${k}][bf${k}]overlay=0:${face.y0}:eof_action=pass:${on}[bv${k}]`];
  const edges = [face.y0, face.y1].filter(y => y > frame.y0 && y < frame.y0 + frame.h), c = /^#[0-9a-f]{6}$/i.test(color || '') ? '0x' + color.slice(1) : null;
  if (!c || !edges.length) return { lines, out: `bv${k}` };
  lines.push(`[bv${k}]${edges.map(y => `drawbox=x=0:y=${y - LINE / 2}:w=${W}:h=${LINE}:color=${c}:t=fill:${on}`).join(',')}[bl${k}]`);
  return { lines, out: `bl${k}` };
}
// the overlay's enable (kit/insert-gaps.cjs enableWindow) less every other one of its first frames: shown on 0, 2 and 4, the picture under it on 1 and 3
// exactly FLICKER frames at every start: the strobe ends half a frame early, so a start and a threshold both rounded to 5 places never let a
// sixth frame in (Titus, PR 232: 23% of grid starts drew 6, seven changes, four flashes, while kit/spoken-fx.cjs counts three)
const flickerOn = (at, win) => { const a = (+at).toFixed(5); return win.replace(/'$/, `*(1-lt(t-${a},${((FLICKER - 0.5) / FPS).toFixed(5)})*mod(floor((t-${a})*${FPS}+0.5),2))'`); };
module.exports = { FLICKER, bands, drawBands, flickerOn };
