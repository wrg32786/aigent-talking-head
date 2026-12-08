// What a reference looks like, kept in Studio's memory so a later video, and the judge of a render, can compare without its
// video: references/<name>/ has entry.json (pace, colors, fonts, cuts, how its text looks), Reel.md (its breakdown),
// effects.json (the list of its effects), text.json (every text on screen: the words, when, how big, what color and font,
// and where against the head), sheet.jpg (the whole reel as small labelled pictures) and up to 6 frames, each with the
// moment of the script it belongs to. Made in the background when a reference is broken down; no video is kept.
import { execFile } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { promisify } from 'util';
import { createRequire } from 'module';
import backend from '../cloud/backend.cjs';
import { attempt } from '../cloud/stages.mjs';
import * as MEM from './memory.mjs';
import * as RFX from './ref-effects.mjs';
import { momentsOf } from './beat-plan.mjs';
import { linesOf } from './storyboard.mjs';
import { ROOT, effortOf } from './core.mjs';
import { PY } from '../logo-fetch.mjs';

const run = promisify(execFile), SP = createRequire(import.meta.url)('../spoken.cjs');
const read = (f, d = null) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } }, r2 = x => +(+x).toFixed(2);
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const most = (l, n = 3) => Object.entries(l.reduce((a, x) => { if (x) a[x] = (a[x] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);

// the reader runs words together ("SAYITS"): the words said at that moment put the spaces back
export function asSaid(text, words, t0, t1) {
  const want = SP.tokens(text).join(''), near = words.filter(w => w.end > t0 - 1.2 && w.start < t1 + 1.2); if (want.length < 3) return text;
  for (let i = 0; i < near.length; i++) for (let n = 1, got = ''; n <= 8 && i + n <= near.length; n++) { got += SP.tokens(near[i + n - 1].word).join(''); if (got.length > want.length + 2) break; if (SP.matchKind(want, got)) { const t = near.slice(i, i + n).map(w => w.word.replace(/[.,!?;:"]+$/g, '')).join(' '); return text === text.toUpperCase() ? t.toUpperCase() : t; } }
  return text;
}
// every text on screen, read once and kept beside the breakdown
export async function screenText(t, fps = 3) {
  const f = join(t.dir, 'screen-text.json'), old = read(f); if (old) return old; if (!t.video || !existsSync(t.video)) return null;
  const raw = join(t.dir, 'screen-text.raw.json');
  let d = read(raw);
  if (d?.fps !== fps) {
    try {
      const received = backend.pick('reference_text').name === 'modal' &&
        await attempt('reference_text', t.video, raw, { fps });
      d = received ? read(raw) : JSON.parse((await run(PY, [join(ROOT, 'kit', 'ref_text.py'), t.video, '--fps', String(fps)],
        { maxBuffer: 1 << 26, timeout: 20 * 60e3 })).stdout.trim().split('\n').pop());
    } catch { return null; }
  }
  const { words } = RFX.speech(t); for (const x of d.texts) x.text = asSaid(x.text, words, x.t0, x.t1);
  writeFileSync(f, JSON.stringify(d)); return d;
}
// the moments worth a picture: one a moment of the script, when the text there has settled
export function keyTimes(words, texts, seconds, max = MEM.CAPS.frames) {
  const L = linesOf(words).map((l, i, a) => ({ start: l.start, end: l.end, said: l.words.map(w => w.word).join(' '), moments: momentsOf(l.words.map(w => w.word).join(' '), i, a.length) })), out = [];
  const at = l => { const x = texts.filter(t => t.t1 > l.start && t.t0 < l.end).sort((a, b) => b.box[3] * (b.t1 - b.t0) - a.box[3] * (a.t1 - a.t0))[0]; return r2(Math.min(seconds - 0.1, x ? Math.max(x.t0, Math.min(x.t1 - 0.15, x.t0 + (x.t1 - x.t0) * 0.7)) : (l.start + l.end) / 2)); };
  for (const m of ['hook', 'cta', 'number', 'proof', 'reveal', 'list', 'objection', 'claim', 'story']) { if (out.length >= max) break; const l = (m === 'cta' ? [...L].reverse() : L).find(x => x.moments.includes(m) && !out.some(o => o.said === x.said)); if (l) { let x = at(l); if (out.some(o => Math.abs(o.t - x) < 0.3)) x = r2((l.start + l.end) / 2); out.push({ t: x, moments: l.moments, said: l.said.slice(0, 120) }); } }
  if (!L.length) for (let i = 0; i < 5; i++) out.push({ t: r2(seconds * (i + 0.5) / 5), moments: i ? i === 4 ? ['cta'] : ['story'] : ['hook'], said: '' });
  return out.sort((a, b) => a.t - b.t);
}
// keep (or refresh) a reference. light: only what is measured already, no new reading of the video (after its effects or fonts were saved)
export async function remember(s, ref, { light = false } = {}) {
  if (!light && process.env.CI && process.env.STUDIO_REF_MEMORY !== '1') return null; // the checks do not wait for the reader
  const t = RFX.target(s, ref), q = ((s.reference || {}).queue || []).find(x => x.out && t.dir.endsWith(x.out.replace(/^\.\//, ''))) || {}, name = MEM.slug(t.key), old = MEM.get('references', name); if (light && !old) return null;
  const H = RFX.hints(t), fx = RFX.get(t), { words } = RFX.speech(t), text = light ? read(join(t.dir, 'screen-text.json')) : await screenText(t, effortOf(s).text), texts = (text && text.texts) || [], secs = H.seconds || q.seconds || (words.length ? words[words.length - 1].end : 0), files = {};
  const say = f => { try { return readFileSync(join(t.dir, f), 'utf8').slice(0, 60000); } catch { return null; } };
  let frames = (old && old.frames) || [];
  if (!light && t.video && existsSync(t.video)) {
    const keys = keyTimes(words, texts, secs || 10), step = Math.max(1, (secs || 10) / 40), every = Array.from({ length: Math.max(1, Math.floor((secs || 10) / step)) }, (_, i) => r2(Math.min((secs || 10) - 0.15, i * step + 0.3)));
    for (const f of (old ? old.files : []).filter(f => /frame-\d+\.jpg$/.test(f))) files[f.split(/[\\/]/).pop()] = null;
    frames = keys.map((k, i) => { k.shows = texts.filter(x => x.t0 <= k.t + 0.05 && x.t1 >= k.t).map(x => `${x.text} (${x.size}, ${x.place})`).slice(0, 5); const b = MEM.frame(t.video, k.t); if (b) files[`frame-${i + 1}.jpg`] = b; return b ? { file: `frame-${i + 1}.jpg`, ...k } : null; }).filter(Boolean);
    try { const all = (await RFX.frames(t, { times: every })).frames, d = join(t.dir, 'memory-sheet'), up = x => texts.filter(q => q.t0 <= x + 0.05 && q.t1 >= x).sort((a, b) => b.box[3] - a.box[3])[0]; mkdirSync(d, { recursive: true });
      writeFileSync(join(d, 'plan.json'), JSON.stringify({ outDir: d, sheets: [{ id: 'sheet', cols: 10, tile_w: 140, label_h: 40, gap: 6, pad: 10, items: all.map(x => ({ src: x.file, caption: [clock(x.t), (up(x.t) || {}).text].filter(Boolean).join(' ').slice(0, 34) })) }] }));
      await run(PY, [join(ROOT, 'kit', 'sheets.py'), join(d, 'plan.json')]); files['sheet.jpg'] = readFileSync(join(d, 'sheet.jpg')); } catch { /* no Python with Pillow: the frames are there */ }
  }
  if (say('Reel.md')) files['Reel.md'] = say('Reel.md'); if (fx) files['effects.json'] = JSON.stringify(fx.effects, null, 1); if (text) files['text.json'] = JSON.stringify(texts.map(({ box, ...x }) => ({ ...x, box }))).replace(/\},\{/g, '},\n{');
  const shots = H.shots || [], big = texts.filter(x => x.size !== 'small'), tx = ((fx && fx.effects) || []).filter(e => e.kind === 'transition');
  const look = { seconds: secs ? r2(secs) : null, shots: shots.length || null, shotSeconds: shots.length && secs ? r2(secs / shots.length) : null, wordsPerSecond: words.length && secs ? r2(words.length / secs) : null };
  return MEM.put('references', name, { ...(old || {}), title: t.title || q.title || t.key, url: t.url, when: old && old.when !== 'any video' ? old.when : `a video should look like ${t.title || t.key}`, tags: [...((old && old.tags) || []), ...(q.site ? [q.site] : []), look.shotSeconds ? (look.shotSeconds < 1.6 ? 'fast-cuts' : look.shotSeconds < 4 ? 'steady-cuts' : 'long-shots') : null].filter(Boolean),
    look, colors: ((q.extracted || {}).colors || []).map(c => ({ hex: c.hex, role: c.role })), fonts: Object.entries(read(join(t.dir, 'fonts.json'), {}).roles || {}).map(([role, f]) => ({ role, ...f })), cuts: tx.map(e => ({ type: e.type, studio: e.studio_effect, times: e.times.length })),
    effects: ((fx && fx.effects) || []).length, text: { shown: texts.length, bigPerMinute: secs ? Math.round(big.length / secs * 60) : null, longestHold: r2(Math.max(0, ...big.map(x => x.t1 - x.t0))), colors: most(big.map(x => x.color)), places: most(big.map(x => x.place)), fonts: most(big.map(x => x.font)) }, frames }, files, { auto: true });
}
