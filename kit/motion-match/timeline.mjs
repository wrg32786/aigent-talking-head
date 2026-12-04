// motion-match/timeline: the optional `motion_timeline` of a recipe. One row per piece of text per move (it comes in, it goes
// out): when, how long, with what easing. Written from a reference's frames.json (kit/frames_log.py); with the video's frames as
// well, each move is measured: how much of the word is drawn, frame by frame, fitted to a named easing (kit/motion-match/easing.mjs).
// Shape of a row (also in docs/motion-match.md):
//   { id, element, role (hero|support|caption), property: 'ink' (how much of the word is drawn, 0 to 1), trigger: 'in'|'out',
//     from, to, start_ms, duration_ms|null, easing|null, overshoot_pct|null, stagger_ms|null,
//     source: 'easing_fit' | 'frames_log' | 'read_by_eye', box_pct: [x, y, w, h], color_hex, place, size }
// A row with source easing_fit has a duration and an easing. frames_log has only the start (from the breakdown's frames). A "?"
// anywhere means the frames were not read yet, and is not valid.
//
//   fromFrames(F, { decoded?, fps?, max? })   -> rows. decoded is what frames.mjs decodeGray gives, read at `fps` (25)
//   validate(rows)                            -> [error strings], empty when the timeline is good
//   summary(rows)                             -> { rows, fitted, startOnly }
//   fillRecipe(recipe, rows)                  -> a copy of the recipe with motion_timeline set
//   fillFromFiles({ frames, video?, recipe?, out?, fps? })  -> { rows, errors, written } (reads and writes files with path.join, nothing else)
import { readFileSync, writeFileSync } from 'node:fs';
import { rectOf, LIMITS } from './compare.mjs';
import { decodeGray } from './frames.mjs';
import { fit } from './easing.mjs';

const ROLE = { big: 'hero', medium: 'support', small: 'caption' }, SOURCES = ['easing_fit', 'frames_log', 'read_by_eye'];
const count = (A, B, w, q, thr) => { let n = 0; for (let y = q.y0; y < q.y1; y++) for (let x = q.x0 + y * w, e = q.x1 + y * w; x < e; x++) if (Math.abs(A[x] - B[x]) > thr) n++; return n; };

// how much of the word is drawn at each frame of [lo, hi], against the picture without it (base) and the word complete (full)
function ink(dec, q, base, full, lo, hi) {
  const total = count(dec.frames[base], dec.frames[full], dec.w, q, LIMITS.pixel); if (total < 3) return null;
  const out = []; for (let i = Math.max(0, lo); i <= Math.min(dec.n - 1, hi); i++) out.push([Math.round((i - lo) * 1000 / dec.fps), Math.min(1.5, count(dec.frames[base], dec.frames[i], dec.w, q, LIMITS.pixel) / total)]);
  return out;
}
export function fromFrames(F, { decoded, fps = 25, max = 40 } = {}) {
  const k = fps / (F.fps || fps), pad = Math.ceil(0.4 * fps), rows = [];
  (F.texts || []).slice(0, max).forEach((t, i) => {
    const f0 = Math.round(t.f0 * k), f1 = Math.round(t.f1 * k), id = 't' + i, common = { element: id, role: ROLE[t.size] || 'caption', property: 'ink', box_pct: t.box, color_hex: t.color || null, place: t.place || null, size: t.size || null };
    for (const trigger of ['in', 'out']) {
      const at = trigger === 'in' ? f0 : f1, row = { id: `${id}.${trigger}`, ...common, trigger, from: trigger === 'in' ? 0 : 1, to: trigger === 'in' ? 1 : 0, start_ms: Math.round(at * 1000 / fps), duration_ms: null, easing: null, overshoot_pct: null, stagger_ms: null, source: 'frames_log' };
      if (decoded && f1 > f0 + 2) {
        const q = rectOf(t.box, decoded.w, decoded.h), mid = Math.round((f0 + f1) / 2), span = Math.ceil(0.8 * fps);
        const lo = trigger === 'in' ? f0 - pad : Math.max(f0 + 1, f1 - span), hi = trigger === 'in' ? Math.min(f0 + span, mid) : f1 + pad;
        const base = trigger === 'in' ? Math.max(0, f0 - pad) : Math.min(decoded.n - 1, f1 + pad), s = ink(decoded, q, base, Math.min(decoded.n - 1, mid), lo, hi), r = s && fit(s);
        if (r && Math.abs(r.change) > 0.5 && r.visibleDurationMs > 0) {
          const top = r.bestFits[0];
          Object.assign(row, { start_ms: Math.round(lo * 1000 / fps + r.delayMs), duration_ms: r.visibleDurationMs, easing: top && top.rmse < 0.08 ? top.name : r.family, overshoot_pct: r.overshootPct, source: 'easing_fit' });
        }
      }
      rows.push(row);
    }
  });
  const ins = rows.filter(r => r.trigger === 'in').sort((a, b) => a.start_ms - b.start_ms);
  ins.forEach((r, i) => { if (i && r.start_ms - ins[i - 1].start_ms <= 600) r.stagger_ms = r.start_ms - ins[i - 1].start_ms; });
  return rows.sort((a, b) => a.start_ms - b.start_ms);
}

export function validate(rows) {
  if (!Array.isArray(rows)) return ['motion_timeline must be a list of rows'];
  const e = [];
  rows.forEach((r, i) => {
    const at = `motion_timeline[${i}]${r && r.id ? ' (' + r.id + ')' : ''}`;
    if (!r || typeof r !== 'object') return e.push(at + ': not a row');
    for (const key of ['element', 'property']) if (typeof r[key] !== 'string' || !r[key]) e.push(`${at}: ${key} is missing`);
    if (!['in', 'out'].includes(r.trigger)) e.push(`${at}: trigger must be in or out`);
    if (!Number.isFinite(r.start_ms) || r.start_ms < 0) e.push(`${at}: start_ms must be a number of milliseconds`);
    if (!SOURCES.includes(r.source)) e.push(`${at}: source must be one of ${SOURCES.join(', ')}`);
    for (const [key, v] of Object.entries(r)) if (typeof v === 'string' && v.trim() === '?') e.push(`${at}: ${key} is "?": the frames were not read yet`);
    if (r.source === 'easing_fit' && !(Number.isFinite(r.duration_ms) && r.duration_ms > 0 && typeof r.easing === 'string' && r.easing)) e.push(`${at}: a fitted row needs duration_ms and easing`);
    if (r.source !== 'easing_fit' && r.duration_ms != null && !Number.isFinite(r.duration_ms)) e.push(`${at}: duration_ms must be a number or null`);
  });
  return e;
}
export const summary = rows => ({ rows: rows.length, fitted: rows.filter(r => r.source === 'easing_fit').length, startOnly: rows.filter(r => r.source === 'frames_log').length });
export function fillRecipe(recipe, rows) {
  const s = summary(rows); return { ...recipe, motion_timeline: rows, confidence: { ...(recipe.confidence || {}), motion_timeline: s.fitted ? `${s.fitted} of ${s.rows} moves fitted, the rest start times only` : 'start times only' } };
}
export function fillFromFiles({ frames, video, recipe, out, fps = 25 }) {
  const F = JSON.parse(readFileSync(frames, 'utf8')), rows = fromFrames(F, { fps, decoded: video ? decodeGray(video, { fps, width: 160 }) : undefined }), errors = validate(rows); let written = null;
  if (recipe) { writeFileSync(out || recipe, JSON.stringify(fillRecipe(JSON.parse(readFileSync(recipe, 'utf8')), rows), null, 1) + '\n'); written = out || recipe; }
  else if (out) { writeFileSync(out, JSON.stringify(rows, null, 1) + '\n'); written = out; }
  return { rows, errors, written };
}
