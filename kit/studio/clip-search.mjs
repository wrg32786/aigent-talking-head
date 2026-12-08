// Real footage of what a line says. Every free library with video is asked, first for the whole phrase and then for fewer of its words ("bull elk bugling", "elk bugling",
// "bull elk", "elk"). Only when none of them has a clip is it a photo. What was asked is always said, so nobody has to guess whether anybody looked.
// In: what to show, and the place of the take
// Out: the finds, best first, or the best one in the Vault; with what was asked, and a sheet of its frames to choose the moment from
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { basename, dirname, extname, join } from 'path';
import { fileURLToPath } from 'url';
import { frameOf, coverage } from './clip-frame.mjs';
import * as FL from './freelib.mjs';
import * as STOCK from './stock-key.mjs';
import { PY } from '../logo-fetch.mjs';

const KIT = dirname(dirname(fileURLToPath(import.meta.url))), BF = createRequire(import.meta.url)('../broll-fit.cjs'), SHORT = 1.5, words = s => String(s || '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 2), name = p => FL.SRC.providers[p].name;

// the phrase, then without one of its details, then only what it is. Three things or more are searched two at a time
export function wider(subject) {
  const W = words(subject), core = BF.things(subject), more = W.filter(w => !core.includes(w)).reverse(), only = l => W.filter(w => l.includes(w)).join(' '), out = [W.join(' '), ...more.map(m => only([...core, m])), only(core)];
  if (core.length > 2) core.forEach((_, i) => { for (let j = i + 1; j < core.length; j++) out.push(`${core[i]} ${core[j]}`); });
  const l = [...new Set(out)].filter(Boolean).slice(0, 7); return l.length ? l : [String(subject || '').trim()].filter(Boolean);
}
// Only return known error categories: provider exceptions can contain signed URLs or request headers.
function searchReason(e) {
  const status = String(e.message).match(/\b(?:answered|HTTP|status)\s+(\d{3})\b/i);
  if (status) return `HTTP ${status[1]}`;
  if (/timeout|timed out|abort/i.test(e.name + ' ' + e.message)) return 'Search timed out';
  if (/busy|rate limit/i.test(e.message)) return 'Library busy';
  if (/key|unauthori[sz]ed/i.test(e.message)) return 'Library key required';
  return 'Could not reach the library';
}
const chosen = (r, take) => String(take) === String(r.extId) || take === `${r.provider}:${r.extId}`;
const budget = deps => ({ ...deps, signal: deps.signal || AbortSignal.timeout(FL.SRC.budget.studioSearchMs) });
// alone: nobody looks at the find before it is in the video, so two of its words have to be there, one of them in the title, and nothing else is being done in it
export async function find(subject, { kind = 'video', setting = '', alone = false, frame, duration = 3, take } = {}, deps = {}, search = FL.search) {
  // Keep the named animal and its activity when the caller supplies the whole spoken line.
  if (/\b(?:I|we|was|were|hunting|hunted)\b/i.test(subject)) {
    setting ||= BF.sceneOf(subject) || '';
    subject = BF.subjectOf(subject) || subject;
  }
  deps = budget(deps);
  const terms = FL.matches({ title: subject }, subject), crop = frameOf(frame), pixels = r => coverage(r.w, r.h, crop);
  const aspect = r => pixels(r) ? Math.min(r.w / r.h / (crop.w / crop.h), (crop.w / crop.h) / (r.w / r.h)) : 0;
  const longEnough = r => r.seconds == null ? 0 : r.seconds >= (duration > 0 ? duration : 3) ? 1 : -1;
  const asked = [], all = new Map(), about = r => ({ ...r, tags: [...(r.tags || []), r.about || ''] }), core = BF.things(subject), need = Math.min(2, words(subject).length), whole = r => FL.matches(about(r), subject) === terms;
  const fits = r => FL.allowed((r.license || {}).id) && !(r.seconds != null && r.kind === 'video' && r.seconds < SHORT) && !FL.peopleIn(r) && !(r.url && !FL.hostOk(r.provider, r.url, deps.env)) && (alone ? !BF.fit(r, { subject, setting }).clash && FL.matches(r, subject) >= need && FL.matches({ title: r.title }, subject) && BF.acts(r.title).every(w => FL.matches({ title: subject }, w)) : core.some(w => FL.matches(about(r), w)));
  // a short piece of footage before a film with titles and a voice, and a title that is about this before one that only mentions it
  const editorial = r => (/\bb-?roll\b/i.test([r.title, ...(r.tags || [])].join(' ')) ? 1 : 0) - (r.seconds > 120 ? 1 : 0) - Math.min(2, words(r.title).filter(w => !FL.matches({ title: w }, subject)).length * 0.25);
  const suitable = r => {
    if (!fits(r)) return false;
    if (take) return chosen(r, take);
    return whole(r) && !BF.fit(about(r), { subject, setting }).clash && (kind !== 'video' || pixels(r) === 1 && longEnough(r) === 1);
  };
  for (const q of [...(setting && !BF.sceneOf(subject) ? [`${subject} ${setting}`] : []), ...wider(subject)]) {
    if (deps.signal.aborted) break;
    const got = await Promise.all(FL.usable(kind, deps).map(p => search(p, q, { kind, subject, setting, frame: crop, perPage: 20 }, deps).then(l => [p, l], e => [p, [], searchReason(e)])));
    for (const [p, l, why] of got) { asked.push({ library: name(p), words: q, found: l.length, ...(why ? { why } : {}) }); for (const r of l) if (!all.has(r.provider + r.extId)) all.set(r.provider + r.extId, r); }
    if ([...all.values()].some(suitable)) break;
  }
  const rank = r => {
    const fit = BF.fit(about(r), { subject, setting });
    return [Number(whole(r) && !fit.clash), fit.score, pixels(r), aspect(r), longEnough(r), editorial(r)];
  };
  const rated = [...all.values()].filter(fits).map(r => ({ r, rank: rank(r) }));
  rated.sort((a, b) => {
    for (let i = 0; i < a.rank.length; i++) if (a.rank[i] !== b.rank[i]) return b.rank[i] - a.rank[i];
    return 0;
  });
  return { list: rated.map(x => x.r), asked };
}
// every find, for somebody who looks: clips first, photos when there is none
export async function every(subject, { kind, setting, frame, duration } = {}, deps = {}) {
  deps = budget(deps);
  const asked = []; for (const k of kind ? [kind] : ['video', 'photo']) { const f = await find(subject, { kind: k, setting, frame, duration }, deps); asked.push(...f.asked); if (f.list.length) return { results: f.list.slice(0, 10), asked: says(asked, deps), warning: STOCK.warning(deps) }; }
  return { results: [], asked: says(asked, deps), warning: STOCK.warning(deps) };
}
// Studio's search route accepts one provider or a search across all usable libraries.
export async function libraries({ provider, query, kind, subject, setting, frame, duration }, deps) {
  const options = { kind, subject, setting, frame, duration };
  if (!provider) return every(subject || query, options, deps);
  return { results: await FL.search(provider, query, { ...options, kind: kind === 'video' ? 'video' : 'photo' }, deps) };
}
// the best find that may be used, in the Vault. kind: video or photo, or nothing for a clip first. used: Vault ids that are in this video already. take: the id of one find
export async function get(subject, { kind, setting, frame, duration, alone, used, take, by = 'studio' } = {}, deps = {}, { search, verify = FL.verify, fetchAsset = FL.fetchAsset } = {}) {
  const asked = [], no = [], searchDeps = budget(deps);
  for (const k of kind ? [kind] : ['video', 'photo']) {
    const f = await find(subject, { kind: k, setting, frame, duration, alone, take }, searchDeps, search); asked.push(...f.asked);
    for (const [i, r] of f.list.filter((x, i) => (take ? chosen(x, take) : i < 8)).entries()) {
      const have = deps.findByExt ? deps.findByExt(r.provider, String(r.extId)) : null; if (have && used && used.has(have.id)) continue;
      const v = await verify(r, deps); if (!v.ok) { no.push({ title: r.title, why: v.why }); continue; }
      try { const item = await fetchAsset(v.result, { by, query: subject }, deps); if (k === 'video' && item.seconds != null && item.seconds < SHORT) throw new Error('a single picture, not a clip'); return { item, result: v.result, kind: k, others: f.list.filter((x, j) => x !== r && (take || j > i)).slice(0, 5), asked, no }; }
      catch (e) { no.push({ title: r.title, why: e.message }); }
    }
  }
  return { item: null, asked, no, warning: STOCK.warning(deps) };
}
// what was asked, for the person: libraries, words, and a warning when no stock key is set (never the key value)
export function says(asked, deps = {}) {
  const all = l => [...new Set(l)], and = l => l.join(', ').replace(/, ([^,]*)$/, ' and $1'), bad = asked.filter(a => a.why);
  return [`Asked ${and(all(asked.map(a => a.library)))} for ${and(all(asked.map(a => `"${a.words}"`)))}.`, bad.length && `No answer from ${and(all(bad.map(a => a.library)))} (${all(bad.map(a => a.library + ' – ' + a.why)).join(', ')}).`, STOCK.warning(deps)].filter(Boolean).join(' ');
}
// twelve frames of a clip as it fills an upright video, with their times: the moment is chosen from them, never on the storyboard
export function look(file, seconds) {
  const tmp = mkdtempSync(join(tmpdir(), 'clip-look-')), at = Array.from({ length: 12 }, (_, i) => +(seconds * (i + 0.5) / 12).toFixed(1)), id = basename(file, extname(file)) + '-look';
  try {
    const items = at.map((t, i) => { const src = join(tmp, i + '.jpg'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', 'scale=360:640:force_original_aspect_ratio=increase,crop=360:640', src], { timeout: 60e3 }); return { src, caption: `${t} s` }; });
    writeFileSync(join(tmp, 'plan.json'), JSON.stringify({ outDir: dirname(file), sheets: [{ id, cols: 6, tile_w: 200, items }] })); execFileSync(PY, [join(KIT, 'sheets.py'), join(tmp, 'plan.json')], { stdio: 'pipe', timeout: 60e3 });
    return join(dirname(file), id + '.jpg');
  } catch { return null; } finally { rmSync(tmp, { recursive: true, force: true }); }
}
