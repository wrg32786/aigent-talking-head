// The wide cut of a video made in HyperFrames, for the storyboard (Will, 12-17 15:58 PT: "The studio storyboard did not show me
// at all what the 16:9 cut did"). The agent names its parts with hyperframes_cut: which compositions, from which second of the
// video, in jobs/<job>/assets/hyperframes/cut.json. The board then takes each card's picture from the newest render of the part
// that plays at that second, so it shows the cut as rendered, in its own frame, not a 9:16 crop of the draft.
// In:  a job folder; a second of the video
// Out: read(jobDir) -> { w, h, parts: [{ composition, at, end, render, stale }] } or null; partAt(cut, t) -> { part, t } or null;
//      check(root, parts) -> the parts with their length and frame, or throws what is wrong; stamp(jobDir) -> text for the board's signature
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { audioStamp } from './cut-audio.mjs';

const rootOf = jobDir => join(jobDir, 'assets', 'hyperframes');
const attr = (html, name) => { const m = html.match(new RegExp(`data-composition-id="[^"]*"[^>]*?\\b${name}="([\\d.]+)"|\\b${name}="([\\d.]+)"[^>]*?data-composition-id=`)); return m ? +(m[1] ?? m[2]) : null; };

// a composition's length and frame, from its root element
function facts(root, composition) {
  if (!/^[\w-]{1,64}$/.test(String(composition || ''))) throw new Error(`"${composition}" is not a composition name`);
  const f = join(root, composition, 'index.html');
  if (!existsSync(f)) throw new Error(`No HyperFrames composition called "${composition}" in this video`);
  const html = readFileSync(f, 'utf8'), seconds = attr(html, 'data-duration'), w = attr(html, 'data-width'), h = attr(html, 'data-height');
  if (!(seconds > 0) || !(w > 0) || !(h > 0)) throw new Error(`"${composition}" has no data-duration, data-width and data-height on its root`);
  return { seconds, w, h, mtime: statSync(f).mtimeMs };
}

// the parts as the agent gives them: in order, each starting where the one before ends or later, all in one frame
export function check(root, parts) {
  if (!Array.isArray(parts) || !parts.length || parts.length > 20) throw new Error('parts: 1 to 20 of { composition, at }');
  let end = 0, frame = null;
  return parts.map((p, i) => {
    const at = +p?.at, f = facts(root, p?.composition);
    if (!Number.isFinite(at) || at < 0) throw new Error(`parts[${i}].at: the second of the video this part starts at`);
    if (at < end - 0.05) throw new Error(`parts[${i}] starts at ${at} s, before the part before it ends (${+end.toFixed(3)} s)`);
    if (frame && (f.w !== frame[0] || f.h !== frame[1])) throw new Error(`parts[${i}] is ${f.w}x${f.h}; the cut is ${frame[0]}x${frame[1]}`);
    frame = [f.w, f.h]; end = at + f.seconds;
    return { composition: p.composition, at, end: +end.toFixed(3), w: f.w, h: f.h };
  });
}

// the newest render of a composition (renders/<composition>-<hash>.mp4, as hyperframes_render names them)
function newest(root, composition) {
  const dir = join(root, 'renders'), re = new RegExp(`^${composition}-[0-9a-f]{6,}\\.mp4$`);
  let best = null;
  try { for (const f of readdirSync(dir)) if (re.test(f)) { const m = statSync(join(dir, f)).mtimeMs; if (!best || m > best.m) best = { file: join(dir, f), m }; } } catch { /* no renders yet */ }
  return best;
}

export function read(jobDir, {preflight=false}={}) {
  const root = rootOf(jobDir);
  let saved;
  try { saved = JSON.parse(readFileSync(join(root, 'cut.json'), 'utf8')); }
  catch (e) {
    // Missing is normal. A damaged or locked file must never switch the export to the draft.
    if (preflight && e.code !== 'ENOENT') return { refuse:'Cannot read the saved HyperFrames cut.json. Restore it or save the cut again with hyperframes_cut before rendering.' };
    return null;
  }
  if (preflight && !Array.isArray(saved?.parts)) return { refuse:'The saved HyperFrames cut.json has no parts list. Save it again with hyperframes_cut.' };
  let parts; try { parts = check(root, saved.parts); } catch (e) {
    // Legacy picture-only cuts fall back to the board. A requested continuous mix must never silently lose its tracks.
    if (preflight && saved?.audioTracks!==undefined) return { refuse:'The saved HyperFrames cut is incomplete. '+e.message };
    return null;
  }
  return { w: parts[0].w, h: parts[0].h, ...(saved.audioTracks!==undefined ? {audioTracks:saved.audioTracks} : {}),
    parts: parts.map(p => { const r = newest(root, p.composition), mt = facts(root, p.composition).mtime; return { ...p, render: r ? r.file : null, stale: !!r && mt > r.m }; }) };
}

export function partAt(cut, t) {
  const part = cut && cut.parts.find(p => t >= p.at && t < p.end);
  return part ? { part, t: +(t - part.at).toFixed(3) } : null;
}

// what the board's pictures are made of: the cut and its renders, so a new render or a moved part draws them again
export function stamp(jobDir) {
  const cut = read(jobDir);
  if (!cut) return null;
  const picture = cut.parts.map(p => { let st = null; try { st = p.render && statSync(p.render); } catch {} return [p.composition, p.at, p.render, st && st.size, st && st.mtimeMs]; });
  return JSON.stringify(cut.audioTracks===undefined ? picture : [picture,audioStamp(jobDir,cut)]);
}
