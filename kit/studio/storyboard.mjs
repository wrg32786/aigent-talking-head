// The storyboard (chat-first Studio, /chat): the drafted video as cards, one per spoken line, each with what
// happens on screen there (titles, graphics, B-roll, effects, the cut into it) and a still from the take.
// Read-only: it reads the job's draft files (build/cut.json, choices.json, clips.json words, build/plan.resolved.json,
// spoken-fx.json) and only writes thumbnails under jobs/<job>/build/storyboard/. Nothing here changes the edit:
// edits go through the chat to the agent, which uses the normal MCP tools.
import { existsSync, readFileSync, mkdirSync, statSync, readdirSync } from 'fs';
import { join, resolve, relative, sep, basename } from 'path';
import { execFile } from 'child_process';
import { createHash } from 'crypto';
import { createRequire } from 'module';
import Handles from '../handles.cjs';
import { eventsOf } from './storyboard-export.mjs';
import { ahead } from './as-rendered.mjs';
import * as BP from './board-preview.mjs';
import * as NOTES from './notes.mjs';
import * as SBR from './sb-ready.mjs';
import { placeLane, laneFile } from './as-rendered.mjs';
import { goneClips } from './broll-run.mjs';
import * as WC from './wide-cut.mjs';
import { isReel } from './sizes.mjs';
const require = createRequire(import.meta.url);
const SP = require('../spoken.cjs'), BT = require('../beats.cjs'), WE = require('../word-edits.cjs'), R = require('../rules.cjs'), ME = require('../motion/engine.cjs'), CS = require('../cut-sense/index.cjs'), CV = require('../canvas.cjs');

const rd = f => { try { const j = JSON.parse(readFileSync(f, 'utf8')); return j && typeof j === 'object' ? j : null; } catch { return null; } };
const rel = (root, abs) => { const r = relative(root, abs).split(sep).join('/'); return r.startsWith('..') ? null : r; };
const overlaps = (a0, a1, b0, b1) => a1 > b0 && a0 < b1;
const r2 = x => +(+x || 0).toFixed(2);
const arr = x => (Array.isArray(x) ? x.filter(y => y && typeof y === 'object') : []);
const PAUSE = 0.5; // a gap between words longer than this is dead air

// words on the output clock into lines: a new line after a pause, a sentence end, or 6 s
export function linesOf(words) {
  const out = [], long = []; let cur = null;
  for (const w of words) {
    const ends = cur && (w.start - cur.end > 0.6 || /[.!?]$/.test(cur.words[cur.words.length - 1].word));
    if (cur && (ends || cur.end - cur.start > 6)) { if (!ends) long.push(out.length); out.push(cur); cur = null; }
    if (!cur) cur = { start: w.start, end: w.end, words: [] };
    cur.words.push(w); cur.end = w.end;
  }
  if (cur) out.push(cur);
  // a line cut at 6 s ends where a thought ends near there instead, so no card or planned beat stops in the middle of one (kit/cut-sense snap)
  for (const i of long) { const ws = [...out[i].words, ...out[i + 1].words], m = CS.snap([out[i].end], ws, { maxShift: 1.5, minStub: 1.5 }).moves[0]; if (m) [out[i], out[i + 1]] = [ws.slice(0, m.after + 1), ws.slice(m.after + 1)].map(l => ({ start: l[0].start, end: l[l.length - 1].end, words: l })); }
  // a word clipped at a cut (a few hundredths of a second) is not a card of its own: it joins the line before
  for (let i = out.length - 1; i > 0; i--) if (out[i].end - out[i].start < 0.12) { out[i - 1].words.push(...out[i].words); out[i - 1].end = out[i].end; out.splice(i, 1); }
  return out;
}

// a still of file at t, kept in jobs/<job>/build/storyboard/ (the only place this module writes) and made once:
// the name carries the time and the file's mtime, so an existing one is reused. null when it cannot be made.
function thumb(root, job, key, file, t) {
  const dir = join(root, 'jobs', job, 'build', 'storyboard');
  let m = 0; try { m = Math.round(statSync(file).mtimeMs); mkdirSync(dir, { recursive: true }); } catch { return null; }
  t = Math.max(0, +t || 0);
  const out = join(dir, `${key}-${Math.round(t * 100)}-${m % 1e7}.jpg`);
  if (!existsSync(out)) { queueStill(file, t, out); return null; }
  return rel(root, out);
}

// stills: made outside the request (ffmpeg, two at a time); one that failed is not tried again until Studio restarts
const stillQ = [], stillBusy = new Set(), stillFailed = new Set(); let stillRunning = 0;
function queueStill(file, t, out) {
  if (stillBusy.has(out) || stillFailed.has(out)) return;
  stillBusy.add(out); stillQ.push({ file, t, out }); pumpStills();
}
function pumpStills() {
  while (stillRunning < 2 && stillQ.length) {
    const j = stillQ.shift(); stillRunning++;
    execFile(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', '-ss', j.t.toFixed(2), '-i', j.file, '-frames:v', '1', '-vf', 'scale=240:-2', '-q:v', '5', j.out], { timeout: 20000 }, err => {
      stillRunning--; stillBusy.delete(j.out); if (err || !existsSync(j.out)) stillFailed.add(j.out); pumpStills();
    });
  }
}
export const stillsPending = () => stillBusy.size;

// The app's bars and buttons (kit/safe-areas) go out with every board: "safe" is the zones the page can draw over each
// picture (never into a render), for the app picked in this session (state.safe) or else the one the job was made
// for, and "safeIssues" is what sits in them now, each in one plain sentence with the card it is on.
const SA = require('../safe-areas/index.cjs');
export function storyboard(root, s, catalog) {
  const b = boardOf(root, s, catalog); if (!b.ready) return b;
  const r = SA.checkBuild(join(root, 'jobs', s.job, 'build'), { asked: s.safe || undefined });
  return { ...b, safe: SA.board(r.choice.preset, r.choice), safeIssues: [...r.fails, ...r.notes].map(x => ({ at: x.at, what: x.what, plain: x.plain, card: (b.cards.find(c => x.at >= c.start && x.at < c.end) || {}).n || null })) };
}
function boardOf(root, s, catalog) {
  if (!s || !s.job) return { ready: false, why: 'no video open yet' };
  // the job is a folder name under jobs/: anything else could send thumbnails outside it
  if (typeof s.job !== 'string' || basename(s.job) !== s.job || s.job.startsWith('.')) return { ready: false, why: 'no video open yet' };
  const jd = join(root, 'jobs', s.job), build = join(jd, 'build'), cut = rd(join(build, 'cut.json'));
  let caps0 = null; try { caps0 = R.readCaptions(join(build, 'captions.js')); } catch {}
  if (cut) { cut.segs = arr(cut.segs).filter(x => typeof x.file === 'string' && x.file && +x.out > (+x.in || 0)); try { placeLane(build, cut, caps0); } catch {} } // with the B-roll a render would add
  if (!cut || !cut.segs.length) return { ready: false, job: s.job, why: 'not drafted yet: the storyboard appears after the first draft (Make a draft / studio_run draft)' };
  const ch = rd(join(jd, 'choices.json')) || {};
  let words = []; try { words = SP.timeline(cut.segs, build).filter(w => w.end >= w.start).sort((x, y) => x.start - y.start); } catch {} // odd clips.json: no words, the cards still draw
  const seconds = r2(cut.segs.reduce((a, x) => a + (+x.out - (+x.in || 0)) + (+x.pad || 0), 0));
  const fxPlan = existsSync(join(build,'storyboard','ahead.json')) ? ahead(build).effects : arr(((rd(join(build, 'fx', 'plan.resolved.json')) || rd(join(build, 'plan.resolved.json'))) || {}).effects);
  const spoken = arr((rd(join(jd, 'spoken-fx.json')) || {}).effects);
  // effects pinned to a word (kit/word-edits.cjs), as the render will place them
  let onWord = []; try { onWord = WE.fxOf(WE.read(jd), words, seconds + (cut.tail ?? 0.3)).map(x => ({ id: x.fx, ...x })); } catch {}
  const spokenPlan = rd(join(jd, 'spoken-fx.json')) || {};   // intro title, call to action and the list panel ride on the cards they start in
  const inserts = arr(cut.inserts).filter(x => typeof x.file === 'string' && x.file && isFinite(+x.at));
  const gone = arr((rd(laneFile(build)) || {}).inserts).filter(x => isFinite(+x.at) && goneClips({ inserts: [x] }).length); // left out of the board and the render (applyLane): the card it starts on says so
  // kit/beats.py writes { tempo_bpm, beats: [seconds from the start of the reel], ... }; no file: no music grid yet
  const grid = (rd(join(build, 'beat-grid.json')) || {}).beats;
  const beatTimes = Array.isArray(grid) ? grid.map(Number).filter(t => t >= 0) : null;
  // every gap before a word (the first one from 0), in word order: cards and pace read dead air from this one list
  const gaps = words.map((w, k) => ({ at: k ? words[k - 1].end : 0, seconds: (w.heard ?? w.start) - (k ? words[k - 1].end : 0) })); // a pause is in the sound: from a word's end to when the next is heard (kit/word-onset draws it earlier)
  const items = (catalog && catalog.items) || {};
  // seams: where one segment ends and the next starts, with the cut chosen for it
  // take: each piece of the take in reel time, for the animatic on the page (the stills in time with the take's sound, before any render); a pad is silence before its piece (kit/assemble.cjs adelay)
  const seams = [], take = []; { let off = 0; for (const x of cut.segs) { if (off > 0) seams.push({ at: r2(off), transition: x.transition || 'cut' }); take.push({ at: r2(off + (+x.pad || 0)), end: r2(off + (+x.pad || 0) + +x.out - (+x.in || 0)), file: rel(root, resolve(build, x.file)), in: +x.in || 0 }); off += (+x.out - (+x.in || 0)) + (+x.pad || 0); } }
  const allCuts = BP.cutsOf({ ...cut, inserts }, words, caps0 || {}, file => Handles.lengthOf(resolve(build,file)));
  const { sig, current, pictures: pv } = BP.previewState(build);
  // text nobody can read, from the text check of the pictures (kit/text-check.cjs): the board is not ready while there is any
  const flags = current ? arr((rd(join(build, 'storyboard', 'textflags.json')) || {}).flags) : [], bad = !pv && process.env.STUDIO_PREVIEWS !== 'off' ? BP.failedWhy(build) : null, unchecked = pv || process.env.STUDIO_PREVIEWS === 'off' ? null : bad ? { why: `its text could not be checked (${bad})`, failed: true } : { why: 'its text is still being checked' };
  const capFlips = arr((caps0 || {}).flips), waived = SBR.read(root, s.job);
  // how a title is drawn, when it is more than its entrance: its style, build, effect, layer and shadow, as the title has them. drawn is the effect and
  // layer the render gives it (kit/rules.cjs). A render can change those by itself, so they are no part of what the person checked
  const titles = capFlips.filter(f => f.mode === 7).sort((a, b) => a.start - b.start), drawn = R.resolveTitles({ ...caps0, flips: capFlips }, cut);
  const lookAt = t => { const i = titles.findIndex(f => Math.abs(f.start - t.start) < 0.02), f = titles[i]; if (!f) return {};
    return { ...Object.fromEntries(['stack', 'build', 'effect', 'layer', 'shadow', 'contrast'].filter(k => f[k] != null && !(k === 'build' && f[k] === 'word')).map(k => [k, f[k]])), drawn: { effect: drawn[i].effect, layer: drawn[i].layer } }; };
  let lines = linesOf(words);
  if (!lines.length) lines = [{ start: 0, end: seconds, words: [] }];
  // what each line is doing and why it got its treatment (kit/script-sense, kept in the plan): the plan's line that covers most of the card
  const sensed = (((() => { try { return NOTES.read(s.job).plan; } catch { return null; } })() || {}).beats || []).filter(x => x.sense), senseAt = (a, b, said) => { const o = x => Math.min(b, x.end) - Math.max(a, x.start), x = sensed.find(y => same(y.said) === same(said)) || sensed.filter(y => o(y) > 0).sort((p, q) => o(q) - o(p))[0]; return x ? { kind: x.sense.label, hero: x.sense.hero, why: [x.sense.hero?.length ? 'The words this line turns on are “' + x.sense.hero.join(' ') + '”.' : x.sense.label, (x.fires || []).map(f => f.why).filter(w => w && w !== x.sense.why).filter((w, i, a) => a.indexOf(w) === i).join('. ') || x.plain].filter(Boolean).join(' '), rules: x.sense.rules } : null; }, same = t => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); // its own line first: a plan made before a trim has other times (lap1)
  const endCard = capFlips.find(f => f.mode === 39 && (f.scene === 'end-card' || f.endCard === true)); // the ask as the last card (kit/end-card.cjs)
  const cards = lines.map((L, i) => {
    const a = i ? L.start : 0, b = i < lines.length - 1 ? lines[i + 1].start : seconds;
    const br = inserts.filter(x => overlaps(+x.at, +x.at + (+x.dur || 0), a, b)).map(x => ({ at: r2(x.at), seconds: r2(x.dur), place: x.place || 'full', name: basename(x.file), thumb: thumb(root, s.job, `br${i + 1}`, resolve(build, x.file), (+x.in || 0) + 0.5) }));
    return {
      n: i + 1, start: r2(a), end: r2(b), said: L.words.map(w => w.word).join(' ').trim(),
      ...(senseAt(a, b, L.words.map(w => w.word).join(' ')) ? { sense: senseAt(a, b, L.words.map(w => w.word).join(' ')) } : {}),
      section: (arr(ch.beats).find(x => overlaps(x.start, x.end, a, b)) || {}).section || null,
      // previews: frames of this card as the render will draw them (kit/studio/board-preview.mjs); the thumb is the first
      cameraStrips: (pv?.cameraStrips || []).filter(s => s.times[0] >= a && s.times[0] < b).map(({label,times,file}) => ({label,times,file:rel(root,file)})),
      previews: [],
      problems: SBR.marked(waived, flags.filter(f => f.at >= a - 0.01 && (f.at < b - 0.01 || i === lines.length - 1)).map(({ check, drift, at, end, words, what, fix }) => ({ check, ...(drift ? { drift } : {}), at, end, words, what, fix }))), ...(unchecked ? { unchecked } : {}), // a drift they chose is kept, with why (kit/studio/sb-ready.mjs waive)
      cuts: allCuts.filter(x => x.at >= a - 0.05 && x.at < b - 0.05),
      thumb: null,
      // wps: words over the time they take to say (first word to last). deadAir: pauses over 0.5 s inside the card
      // and before its first word; at is where the silence starts. beats: null when there is no beat grid.
      // wps is 0 for a card with no words or under 0.25 s of speech (a word clipped at a cut gives a silly rate)
      wps: (sp => (L.words.length && L.end - sp >= 0.25 ? r2(L.words.length / (L.end - sp)) : 0))((L.words[0] && L.words[0].heard) ?? L.start), // from when the first word is heard
      deadAir: gaps.filter(g => g.seconds > PAUSE && g.at >= a && g.at < b).map(g => ({ at: r2(g.at), seconds: r2(g.seconds) })),
      beats: beatTimes ? beatTimes.filter(t => t >= a && t < b).map(r2) : null,
      cutIn: (seams.find(x => x.at >= a - 0.05 && x.at < b) || {}).transition || null,
      titles: arr(ch.titles).filter(x => overlaps(x.start, x.end, a, b)).map(x => ({ text: x.text, at: r2(x.start), end: r2(x.end), entrance: x.entrance || null, ...lookAt(x) })),
      // the caption lines whose middle is in this card (kit/rules.cjs readCaptions): what a hand tweak can reword
      captions: capFlips.filter(f => (f.mode === 0 || f.mode === 1) && f.text && (f.start + f.end) / 2 >= a && (f.start + f.end) / 2 < b).slice(0, 12).map(f => ({ text: String(f.text), at: r2(f.start), end: r2(f.end) })),
      graphics: arr(ch.graphics).concat(arr(ch.cards)).filter(x => overlaps(+x.start, +(x.end ?? (+x.start + (+x.dur || 2))), a, b)).map(x => ({ kind: x.kind || x.type || 'graphic', text: x.text || x.title || x.label || null, at: r2(x.start) })),
      ...(gone.some(x => +x.at >= a && +x.at < b) ? { missing: gone.filter(x => +x.at >= a && +x.at < b).flatMap(x => goneClips({ inserts: [x] })) } : {}),
      broll: br.concat(capFlips.filter(f => f.mode === 11 && f.src && overlaps(+f.start, +f.end, a, b)).map((f, k) => ({ at: r2(f.start), seconds: r2(f.end - f.start), place: 'card', name: basename(String(f.src)), thumb: thumb(root, s.job, `bc${i + 1}-${k}`, resolve(build, f.src), (+f.in || 0) + 0.5) }))), // a panel beside or under the head is drawn with the graphics
      extras: [
        ...(spokenPlan.intro && overlaps(+spokenPlan.intro.start, +spokenPlan.intro.end, a, b) ? [{ kind: 'intro title', text: [spokenPlan.intro.text, spokenPlan.intro.line2].filter(Boolean).join(' / '), at: r2(+spokenPlan.intro.start), seconds: r2(+spokenPlan.intro.end - +spokenPlan.intro.start) }] : []),
        ...(spokenPlan.cta && overlaps(+spokenPlan.cta.start, +spokenPlan.cta.end, a, b) ? [{ kind: 'call to action', text: `${spokenPlan.cta.keyword || ''} comment cards`.trim(), at: r2(+spokenPlan.cta.start), seconds: r2(+spokenPlan.cta.end - +spokenPlan.cta.start) }] : []),
        ...(spokenPlan.panel && i === 0 ? [{ kind: 'list panel', text: spokenPlan.panel.title || 'IN THIS VIDEO', at: 0, seconds: seconds }] : []),
      ],
      effects: onWord.filter(x => x.start >= a - 0.02 && x.start < b - 0.02).map(x => ({ id: x.id, at: r2(x.start), seconds: r2(x.end - x.start), label: (items['effect:' + x.id] || {}).label || null, placed: 'on its word' })).concat(fxPlan.filter(x => !onWord.some(q => q.id === x.fx && Math.abs(q.start - x.start) < 0.1) && overlaps(+x.start, +x.end, a, b)).map(x => ({ id: x.fx, at: r2(x.start), seconds: r2(x.end - x.start), label: (items['effect:' + x.fx] || {}).label || null, placed: 'fx pass' })))
        .concat(spoken.filter(x => overlaps(+x.start, +x.end, a, b)).map(x => ({ id: x.id, at: r2(x.start), seconds: r2(x.end - x.start), label: x.name || null, placed: 'spoken' }))),
    };
  });
  if (endCard) cards.push({ n: cards.length + 1, start: r2(endCard.start), end: r2(Math.max(+endCard.end, seconds)), said: String(endCard.text || ''), endCard: { button: endCard.button || null, at: endCard.at ?? null }, previews: (pv?.shots || []).filter(x => x.n === cards.length+1).map(x => ({at:x.t,file:rel(root,x.file)})), problems: [], cuts: [], thumb: null, wps: 0, deadAir: [], beats: null, cutIn: null, titles: [], captions: [], graphics: [{ kind: 'end card', text: String(endCard.text || ''), at: r2(endCard.start) }], broll: [], extras: [], effects: [], cameraStrips: [] }); // the end card is the last card, with every list a card has (the page and the render estimate loop over them)
  const eyeDiffs = rd(join(build, 'storyboard', 'eye.json'))?.diffs || [];
  for (const c of cards) {
    const here = eyeDiffs.filter(d => d.t == null || d.t < cards[0].start ? c === cards[0] : d.t >= c.start && d.t < c.end);
    c.eye = here.map(d => d.say);
    c.problems.push(...here.filter(d=>d.fix).map(d=>({check:'eye',at:d.t ?? c.start,what:d.say,fix:d.fix})));
  }
  for (const c of cards) {
    const shots = (pv?.shots || []).filter(s => s.n === c.n);
    c.previews = shots.map(s => ({at:s.t,file:rel(root,s.file),...(s.transition ? {transition:s.transition} : {})})).sort((a, b) => a.at - b.at);
    c.motionPreviews = (pv?.motion || []).filter(m => m.n === c.n).map(m => ({...m,file:rel(root,m.file)}));
    if (pv?.motionWarning) c.motionWarning = pv.motionWarning;
    c.thumb = (shots[0] && rel(root, shots[0].file)) || null;   // the first frame previews.json lists for the card, as before the time sort
  }
  markDoubles(build, cards); // a title whose words the running captions say again at the same time (titleDoubles, below)
  // music: what the draft plays, with a file the page can play
  const bedId = cut.bed || (ch.music || {}).bed || null;
  const bedF = bedId ? ((catalog && catalog.beds) || []).find(x => x.id === bedId) : null;
  const bedPath = bedId && /[\\/]|\.(mp3|wav|m4a|aac|flac)$/i.test(bedId) ? bedId : null; // an uploaded bed: the cut names the file
  const up = bedPath ? (rel(root, resolve(build, bedPath)) || null) : (!cut.bed && s.music && s.music.bed === 'upload' && s.music.upload ? s.music.upload : null);
  const music = bedId === null && !up ? { bed: 'none' } : { bed: up ? 'your upload' : bedId, title: bedF ? bedF.title : basename(up || bedPath || bedId), file: up || (bedF ? bedF.file : null), beatSync: !!cut.beatSync, volume: cut.bedVol ?? null };
  // the video of the draft: the newest whole one (quick render or render) that shows it as it is now, else the newest there is. A draft
  // sample is a few seconds of it, so one made after a quick render must not take its place: with nothing changed Quick render makes no new file
  // "stamp": when that file was written: every quick render writes the same one, and the page loads it again by this
  // "current": the picture is newer than the cut and every file a change lands in (captions, the agent's card edits, the
  // person's hand tweaks and locks, spoken effects, the motion pick). Otherwise it shows an older draft than the edits.
  let cutM = 0, edited = '', byHand = 0; for (const [f, name, at] of [[join(build, 'cut.json'), 'the cut'], [join(build, 'captions.js'), 'the captions'], [join(jd, 'card-edits.json'), 'card edits'], [join(jd, 'word-edits.json'), 'what sits on your words'], [join(jd, 'card-pins.json'), 'your hand changes', (rd(join(jd, 'card-pins.json')) || {}).editedAt], [join(jd, 'spoken-fx.json'), 'the effects'], [join(jd, 'motion.json'), 'the motion pick']]) { try { const m = at !== undefined ? +at || 0 : statSync(f).mtimeMs; if (m > cutM) { cutM = m; edited = name; } if (!['the cut', 'the captions', 'the effects'].includes(name)) byHand = Math.max(byHand, m); } catch {} }
  const vids = [];
  for (const d of [join(build, 'samples'), join(build, 'quick'), jd]) { try { for (const f of readdirSync(d)) if (d === join(build, 'quick') ? f === 'quick.mp4' : d === jd ? isReel(f) : /\.mp4$/.test(f)) { /* from quick/ only the finished quick render: not one still being written (quick.mp4.part.mp4), nor the take its face pass copies there (head.mp4) */ const p = join(d, f); vids.push({ path: rel(root, p), m: statSync(p).mtimeMs, kind: d.endsWith('samples') ? 'draft sample' : d.endsWith('quick') ? 'quick render' : 'render' }); } } catch {} }
  vids.sort((x, y) => y.m - x.m);
  // a draft made again with the same result has newer files and the same signature: the quick render still shows it (quick-render.mjs isFresh)
  let sameDraft = false; try { sameDraft = readFileSync(join(build, 'quick', 'quick.sig'), 'utf8') === sig; } catch {}
  const now = x => x.m >= cutM - 1000 || (x.kind === 'quick render' && sameDraft && x.m >= byHand - 1000);
  const whole = vids.filter(x => x.kind !== 'draft sample' && now(x)), pool = whole.length ? whole : vids;
  const v = pool.find(x => pool[0].m - x.m < 120000 && /(^|\/)(reel(-fx)?-v\d+|quick|[0-9a-f]{20})\.mp4$/.test(x.path)) || pool[0] || null;
  const preview = v ? { file: v.path, stamp: Math.round(v.m), kind: v.kind, current: now(v), ...(now(v) ? {} : { olderThan: edited }) } : null;
  // the motion track chosen for this video and its scenes with the plain params a hand tweak can change
  let motion = null; const sceneSpans = [];
  try {
    const mj = rd(join(jd, 'motion.json')), tn = mj && typeof mj.track === 'string' && mj.track !== 'none' ? mj.track : null;
    if (tn && ME.okName(tn)) {
      const tf = join(mj.motionDir ? resolve(mj.motionDir) : ME.motionDir(), tn, 'track.json'), t = rd(tf);
      // each scene's seconds as the motion render times it to the words (kit/motion/engine.cjs sceneWindow), with the person's tweaks on it; a time it
      // cannot read spans the whole video
      const mine = (((rd(join(jd, 'card-pins.json')) || {}).overrides || {}).motion || {})[tn] || {}, ws = words.map(w => [w.start, w.end, w.word]), at = v => (v === 'end' ? seconds : ME.cue(v, ws));
      if (t) for (const x of arr(t.scenes)) { let w = []; try { w = [at(x.start), at(x.end)]; } catch {} sceneSpans.push([w[0] ?? 0, w[1] ?? seconds, { scene: x, mine: mine[x.id] || null }]); }
      if (t) motion = { track: tn, scenes: arr(t.scenes).slice(0, 40).map(x => ({ id: String(x.id), template: x.template || (x.full ? 'full frame' : 'custom'), params: Object.fromEntries(Object.entries(x.params && typeof x.params === 'object' ? x.params : {}).filter(([k, v]) => (typeof v === 'string' && v.length <= 120) || typeof v === 'number' || typeof v === 'boolean').slice(0, 12)) })) };
    }
  } catch {}
  const picked = Object.keys(s.picks || {}).filter(k => k.startsWith('effect:')).map(k => k.slice(7));
  // pace of the whole draft: words per second of video, the longest gap, and how many gaps are dead air
  const pace = { wps: seconds > 0 ? r2(words.length / seconds) : 0, longestPause: r2(Math.max(0, ...gaps.map(g => g.seconds))), pausesOver05: gaps.filter(g => g.seconds > PAUSE).length };
  const effects = [...new Map(cards.flatMap(c => c.effects).map(e => [JSON.stringify([e.id,e.at,e.seconds]), e])).values()];
  const titleLayers = R.resolveTitles(caps0 || {},cut);
  const events = eventsOf({flips:capFlips.map(f => f.mode === 7 && !f.layer ? {...f,layer:titleLayers.find(t=>t.start===f.start && t.text===f.text)?.layer} : f),cut:{...cut,inserts},cuts:allCuts,effects,shots:pv?.shots});
  for (const x of cards.flatMap(c => c.extras || [])) if (!events.some(e => e.id === x.kind && e.start === x.at)) events.push({kind:'effect',id:x.kind,text:x.text,start:x.at,end:x.at+x.seconds});
  events.sort((a,b)=>a.start-b.start);
  // own: what plays in the card's seconds as the render reads it, for its sign-off (kit/studio/sb-ready.mjs cardFp). Each cut piece, caption, title,
  // graphic, B-roll, effect, transition, sound and motion scene that overlaps the card, with its settings, so a change reopens every card it plays
  // over, not only the one it starts in. A file counts by name and size (a redraft that writes it again must not reopen every card). The look and
  // sound of the whole video (draft style, theme, caption style, the music bed) are no part of it
  const bytes = f => { try { return statSync(resolve(build, f)).size; } catch { return null; } }, spans = [], pieces = [], over = c => ([a, b]) => a < c.end && (b > c.start || a >= c.start);
  // a cut piece by its file and the part of the take it plays in the card: one piece can cover the whole video, and a trim on a later card leaves this
  // one as it was. Its framing and a transition's settings are written on segments, not seconds: the framing is the look (no card), a transition has its own span
  { let off = 0; for (const x of cut.segs) { const len = (+x.out - (+x.in || 0)) + (+x.pad || 0); pieces.push([off, off + len, x]); off += len; } }
  for (const f of capFlips) spans.push([+f.start, +f.end, f]);
  for (const x of inserts) spans.push([+x.at, +x.at + (+x.dur || 0), x.motion ? x : { ...x, bytes: bytes(x.file) }]); // the motion panel is drawn again each draft: its scenes count
  for (const x of [...fxPlan, ...spoken, ...onWord]) spans.push([+x.start, +x.end, x]);
  for (const x of allCuts) spans.push([+x.at - (x.lead || 0), +x.at - (x.lead || 0) + (+x.dur || 0), x]);
  for (const e of events.filter(e => e.kind === 'SFX')) spans.push([e.start, e.end, [e, { ...R.SFX, ...(cut.sounds || {}) }[e.id] || null, ...arr(cut.sfxHits).filter(h => h.id === e.id && h.t === e.at), ...R.sfxHits((cut.sfx || {})[e.id]).filter(h => h.t === e.at)]]);
  spans.push(...sceneSpans);
  for (const c of cards) c.own = createHash('sha1').update(JSON.stringify([pieces.filter(over(c)).map(([a, b, x]) => ({ file: x.file, bytes: bytes(x.file), from: r2((+x.in || 0) + Math.max(0, c.start - a)), to: r2((+x.in || 0) + Math.min(b, c.end) - a), pad: +x.pad || 0 })),
    spans.filter(over(c)).map(x => x[2])])).digest('hex').slice(0, 12);
  const wide = WC.read(jd); // a cut in HyperFrames is shown in its own frame (kit/studio/board-preview.mjs makeWide)
  return { ready: true, signature: sig, canvas: wide ? [wide.w, wide.h] : CV.canvas(cut), events, snapWindow: BT.wantBeatSync(cut) ? BT.windowOf(cut) : 0, changedAt: cutM, job: s.job, seconds, words: words.length, pace, cards, music, preview, motion, effectsPicked: picked, effectsPlaced: fxPlan.length + spoken.length + onWord.filter(x => !fxPlan.some(q => q.fx === x.id && Math.abs(q.start - x.start) < 0.1)).length, seams, take, thumbsPending: stillsPending() };
}

// Words a title and the running captions both show at the same time, so they read twice on screen. Found while making a real
// ad: a draft had 23 of them, each a title whose words the caption under it said again. Which flip shows which word is
// kit/word-cover.cjs's own call (plan, with shows); this only reads what it says and groups it by title.
// titleDoubles(build) -> [{ start, end, title, words }], one per title a caption repeats, in time order. With no captions.js
// there is nothing to repeat ([]); a captions.js or cut.json it cannot read throws.
export function titleDoubles(build) {
  if (!existsSync(join(build, 'captions.js'))) return [];
  const WCV = require('../word-cover.cjs'), said = WCV.plan(build), flips = R.readCaptions(join(build, 'captions.js')).flips || [], by = new Map();
  for (const w of said) {
    const title = w.in.find(i => flips[i] && flips[i].mode === R.TITLE_MODE);
    if (title == null || !w.in.some(i => flips[i] && flips[i].mode === 0)) continue;
    const d = by.get(title) || { start: w.start, end: w.end, title: String(flips[title].text || '').trim(), words: [] };
    d.start = Math.min(d.start, w.start); d.end = Math.max(d.end, w.end); d.words.push(String(w.word));
    by.set(title, d);
  }
  return [...by.values()].map(d => ({ start: r2(d.start), end: r2(d.end), title: d.title, words: d.words.join(' ') })).sort((a, b) => a.start - b.start);
}
// Each card gets the doubles that start on it, the way its text problems do. A read that fails is never taken for "no
// doubles": every card is marked doublesUnchecked with the error's first line, and Looks good, sign all skips it and says so.
export function markDoubles(build, cards) {
  let all;
  try { all = titleDoubles(build); }
  catch (e) { const why = String((e && e.message) || e).split('\n')[0].slice(0, 160); for (const c of cards) { c.doubles = []; c.doublesUnchecked = { why }; } return cards; }
  const last = cards.length - 1;
  cards.forEach((c, i) => { c.doubles = all.filter(d => d.start >= c.start - 0.01 && (d.start < c.end - 0.01 || i === last)); });
  return cards;
}
