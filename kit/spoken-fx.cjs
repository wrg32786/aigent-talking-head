// Spoken effects: the 21 effects of kit/spoken-fx.json. 20 are placed at the moment the person says their name; one, said: false (the
// presenter flicker), is placed where the editor chooses, so finding names (suggest, align) leaves it out.
// The plan is jobs/<job>/spoken-fx.json, seconds on the OUTPUT clock of the reel (get_storyboard cards, reel-vN.mp4):
//   { effects: [{ id, start, end }], panel: { title, items?, cta? } | null,
//     intro: { start, end, text, line2?, accent? } | null,
//     cta: { start, end, words: [[t, "word"]], keyword?, handle?, card? } | null }
// The renderer is kit/spoken_fx/run.py (the effects Python, as kit/fx.cjs); this file checks and saves the plan, finds
// where the names are said (suggest), and runs the renderer:
//   node kit/spoken-fx.cjs --name <job> [--v N]   -> jobs/<job>/reel-fx-vN.mp4 from the newest reel-vN.mp4 (or --v N)
// When the effects pass (kit/fx.cjs) already made reel-fx-vN.mp4 for that reel, the spoken effects go on top of it.
'use strict';
const fs = require('fs'), path = require('path');
const SP = require('./spoken.cjs'), R = require('./rules.cjs'), LK = require('./look.cjs'), WE = require('./word-edits.cjs'), BP = require('./broll-places.cjs');

const KIT = __dirname, ROOT = path.dirname(KIT);
const PY = path.join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python'); // as kit/fx.cjs
const CAT = JSON.parse(fs.readFileSync(path.join(KIT, 'spoken-fx.json'), 'utf8'));
const BY = Object.fromEntries(CAT.effects.map(e => [e.id, e])), NAMED = CAT.effects.filter(e => e.said !== false);
const EMPTY = () => ({ effects: [], panel: null, intro: null, cta: null });
const fileOf = jobDir => path.join(jobDir, 'spoken-fx.json');
const r2 = x => +(+x).toFixed(2);
const sec = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;

// what list_spoken_effects returns
const catalog = () => ({ effects: CAT.effects.map(e => ({ id: e.id, name: e.name, aliases: e.aliases, does: e.does, seconds: e.seconds, fullscreen: !!e.fullscreen, ...(e.said === false ? { said: false } : {}) })), extras: CAT.extras });

// -> { errs: [plain lines], plan: the clean shape }
function validate(x) {
  const errs = [], out = EMPTY();
  const obj = v => v && typeof v === 'object' && !Array.isArray(v);
  if (!obj(x)) return { errs: ['spoken effects must be an object: { effects, panel, intro, cta }'], plan: out };
  for (const k of Object.keys(x)) if (!(k in out)) errs.push(`unknown key "${k}" (use effects, panel, intro and cta)`);
  // start and end of row e into o; false (with a line) when they are not a stretch of time
  const span = (e, o, at) => {
    if (!sec(e.start) || !sec(e.end)) { errs.push(`${at}: start and end must be seconds (numbers, 0 or more)`); return false; }
    o.start = r2(e.start); o.end = r2(e.end);
    if (o.end <= o.start) { errs.push(`${at}: end (${o.end}) must be after start (${o.start})`); return false; }
    return true;
  };
  // the optional text fields of an extra
  const texts = (e, o, at, keys, need = []) => { for (const k of keys) { if (e[k] == null) { if (need.includes(k)) errs.push(`${at}: ${k} must be text`); continue; }
    if (typeof e[k] !== 'string' || !e[k].trim()) errs.push(`${at}: ${k} must be text`); else o[k] = e[k].replace(/\s+/g, ' ').trim(); } };
  const known = (e, at, keys) => { for (const k of Object.keys(e)) if (!keys.includes(k)) errs.push(`${at}: unknown key "${k}" (use ${keys.join(', ')})`); };

  if (x.effects !== undefined && !Array.isArray(x.effects)) errs.push('effects must be a list of { id, start, end }');
  else for (const [i, e] of (x.effects || []).entries()) {
    const at = `effects[${i}]`, o = {};
    if (!obj(e)) { errs.push(`${at} must be { id, start, end }`); continue; }
    known(e, at, e.id === 'presenter-flicker' ? ['id', 'start', 'end', 'mode'] : ['id', 'start', 'end']);
    if (!BY[e.id]) { errs.push(`${at}: unknown effect "${e.id}" (list_spoken_effects has the ids)`); continue; }
    o.id = e.id;
    // negative only (Will 12-11 20:25 PT): negative, normal, negative, normal, with no clean plate (kit/spoken_fx/effects.py fx21)
    if (e.mode !== undefined) { if (e.mode === 'negative') o.mode = 'negative'; else errs.push(`${at} (presenter-flicker): mode is "negative" or left out`); }
    if (span(e, o, `${at} (${e.id})`)) out.effects.push(o);
  }
  out.effects.sort((a, b) => a.start - b.start);
  out.effects.forEach((e, i) => { const p = out.effects[i - 1]; if (p && e.start < p.end) errs.push(`effects: ${e.id} at ${e.start}s starts before ${p.id} ends (${p.end}s); two effects cannot overlap`); });
  // the presenter flicker is four frames (0.17 s at 24 fps), and a second at least from the next one: one flicker is up to five changes over a
  // quarter of the picture or more, so two closer than that would pass three flashes a second, the photosensitivity limit (WCAG 2.3.1)
  const flicks = out.effects.filter(e => e.id === 'presenter-flicker');
  flicks.forEach((e, i) => { const at = `presenter-flicker at ${e.start}s`, d = r2(e.end - e.start), p = flicks[i - 1];
    if (d < 0.17) errs.push(`${at}: four frames at least (0.17 s)`); else if (d > 0.5) errs.push(`${at}: four frames, 0.5 s at most`);
    if (p && e.start - p.end < 1) errs.push(`${at} starts ${r2(e.start - p.end)} s after the one before: a second at least, so there are never more than three flashes a second`); });

  if (x.panel != null) { const e = x.panel, o = {};
    if (!obj(e)) errs.push('panel must be { title, items, cta } or null');
    else { known(e, 'panel', ['title', 'items', 'cta']); texts(e, o, 'panel', ['title', 'cta']);
      if (e.items != null) { if (!Array.isArray(e.items) || e.items.some(s => typeof s !== 'string' || !s.trim())) errs.push('panel: items must be a list of names'); else o.items = e.items.map(s => s.trim()); }
      out.panel = o; } }
  if (x.intro != null) { const e = x.intro, o = {};
    if (!obj(e)) errs.push('intro must be { start, end, text, line2, accent } or null');
    else { known(e, 'intro', ['start', 'end', 'text', 'line2', 'accent']); const ok = span(e, o, 'intro'); texts(e, o, 'intro', ['text', 'line2', 'accent'], ['text']); if (ok) out.intro = o; } }
  if (x.cta != null) { const e = x.cta, o = {};
    if (!obj(e)) errs.push('cta must be { start, end, words, keyword, handle, card } or null');
    else { known(e, 'cta', ['start', 'end', 'words', 'keyword', 'handle', 'card']); const ok = span(e, o, 'cta');
      if (!Array.isArray(e.words) || !e.words.length || e.words.some(w => !Array.isArray(w) || w.length !== 2 || !sec(w[0]) || typeof w[1] !== 'string' || !w[1].trim())) errs.push('cta: words must be a list of [seconds, "word"] (times from get_spoken_words)');
      else o.words = e.words.map(w => [r2(w[0]), w[1].trim()]);
      texts(e, o, 'cta', ['keyword', 'handle', 'card']); if (ok) out.cta = o; } }
  return { errs, plan: out };
}

// the saved plan, or null with no file. A file that does not pass throws, so a render never silently skips it.
function read(jobDir) {
  const f = fileOf(jobDir);
  if (!fs.existsSync(f)) return null;
  let x; try { x = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error('spoken-fx.json is not JSON: ' + e.message); }
  const v = validate(x);
  if (v.errs.length) throw new Error('spoken-fx.json problems:\n- ' + v.errs.join('\n- '));
  return v.plan;
}
// ---------- three flashes a second at most, across every effect (WCAG 2.3.1; Titus 12-11: the ads are public) ----------
// A flash is a large-area brightness swing up and back. What makes one, on the output clock: the spoken effects that flash (the presenter
// flicker three, or two negative only; comic hit one), the cuts that dip to white or black, burn or tile over the picture
// (kit/transitions.json: flash, dip-white, dip, dip-black, film-burn, checkerboard), and a scene that is a flash (the White flash scene of
// kit/scenes.cjs, or one made from a reference with flash or strobe in its name). Counted where spoken effects are saved and rendered.
// shortcut: a made scene is known by its name only, and a reel with no spoken effects is not counted here; a measured count on the rendered
// frames (Pheme's flashcheck.py, ported) would see every flash
// one count for every flicker (Titus 12-11 20:40): a flash is a pair of opposing changes (WCAG 2.3.1), so ceil(changes / 2) over the states
// it shows, from the one before to the one after. The presenter flicker's frames are kit/spoken_fx/effects.py FLICK and FLICK_NEG
const flashesOf = seq => Math.ceil(seq.slice(1).filter((x, i) => x !== seq[i]).length / 2);
const FLICK_SEQ = { gone: ['person', 'gone', 'negative', 'gone', 'negative', 'person'], negative: ['person', 'negative', 'person', 'negative', 'person', 'person'] };
const BACKDROP_SEQ = ['shown', 'gone', 'negative', 'gone', 'negative', 'shown'];   // effects/fx_runner.py backdrop_letters, then its fade or colour
// a B-roll insert placed "flicker" (kit/broll-places.cjs flickerOn): the picture under it, then clip and under in turn for FLICKER frames, then it holds
const BROLL_SEQ = ['under', ...Array.from({ length: BP.FLICKER }, (_, f) => f % 2 ? 'under' : 'clip'), 'clip'];
const TITLE_SEQ = ['shown', ...Array.from({ length: Math.max(...R.TITLE_BLINKS) - Math.min(...R.TITLE_BLINKS) + 2 }, (_, k) => R.TITLE_BLINKS.includes(Math.min(...R.TITLE_BLINKS) + k) ? 'hidden' : 'shown')];
const FLASH_FX = { 'presenter-flicker': e => flashesOf(FLICK_SEQ[e.mode || 'gone']), 'comic-hit': () => 1 }, FLASH_CUTS = ['flash', 'dip-white', 'dip', 'dip-black', 'film-burn', 'checkerboard'], FLASH_SCENE = /flash|strobe/i;
// every flash of the job with this plan: [{ at, n, what }], from the plan and the draft (build/cut.json, build/captions.js, as kit/look.cjs reads them)
function flashes(jobDir, plan) {
  const out = (plan.effects || []).filter(e => FLASH_FX[e.id]).map(e => ({ at: e.start, n: FLASH_FX[e.id](e), what: `${e.id} at ${e.start}s` })), build = path.join(jobDir, 'build');
  if (fs.existsSync(path.join(build, 'cut.json'))) {
    const { look, cut, caps } = LK.open(build);
    R.timeline(cut).segs.forEach((x, i) => { const c = (look.shots[i] || {}).transition; if (i && FLASH_CUTS.includes(c)) out.push({ at: r2(x.start), n: 1, what: `a ${c} cut at ${r2(x.start)}s` }); });
    (cut.inserts || []).forEach((x, i) => { if (!x || x.skip) return; const l = look.inserts[i] || {};
      if (x.place === 'flicker') out.push({ at: r2(+x.at), n: flashesOf(BROLL_SEQ), what: `a flickering B-roll at ${r2(+x.at)}s` });
      for (const [c, at] of [[l.cutIn, +x.at], [l.cutOut, +x.at + +x.dur]]) if (c && FLASH_CUTS.includes(c.transition)) out.push({ at: r2(at), n: 1, what: `a ${c.transition} on B-roll at ${r2(at)}s` }); });
    for (const f of caps.flips || []) if (f.mode === 39 && FLASH_SCENE.test(f.scene || '')) out.push({ at: r2(f.start), n: 1, what: `the ${f.scene} scene at ${r2(f.start)}s` });
    // a backdrop word set to flicker: up to five opposing changes (gone, negative, gone, negative, back, with its fade out or its colour in the
    // same second), so three flashes from its first gone frame, once it has fully risen (effects/fx_runner.py backdrop_letters: letters at most
    // 0.06 s apart, the last settled 0.42 s in, then 0.6 s to rise). None when the word ends before it can flicker. From the word edits and from
    // what the last effects pass drew (build/fx/plan.resolved.json, which a plan written for npm run fx reaches too), each word once
    let drawn = []; try { drawn = JSON.parse(fs.readFileSync(path.join(build, 'fx', 'plan.resolved.json'), 'utf8')).effects || []; } catch {}
    const seen = new Set();
    for (const e of [...WE.fxFor(jobDir), ...drawn]) {
      if (e.fx !== 'backdrop-word' || e.flicker !== true) continue;
      const n = [...String(e.text || '')].length, rise = (n - 1) * Math.min(0.06, 0.5 / Math.max(1, n)) + 1.02, at = r2(+e.start + rise), key = `${at}|${e.text}`;
      if (seen.has(key) || +e.end - +e.start < rise + 1 / 24) continue;
      seen.add(key); out.push({ at, n: flashesOf(BACKDROP_SEQ), what: `the ${e.text} backdrop-word flicker at ${at}s` });
    }
    // a title that flickers: one flash a blink (TITLE_BLINKS, frames at 24 a second from its start), counted from its first blink. Which ones
    // flicker is the look's own decision (look.words.titles, from the full captions.js, as the renderer gets it), one per title in order of start
    const ts = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE).sort((a, b) => a.start - b.start);
    look.words.titles.forEach((t, i) => { if (!t.flicker || !ts[i]) return; const at = r2(ts[i].start + R.TITLE_BLINKS[0] / 24); out.push({ at, n: flashesOf(TITLE_SEQ), what: `the title "${ts[i].text}" flicker at ${at}s` }); });
  }
  return out.sort((a, b) => a.at - b.at);
}
// a line when some second has more than three flashes (the second that starts at a flash and holds the most), else null
function tooManyFlashes(jobDir, plan) {
  const list = flashes(jobDir, plan); let worst = { n: 0, w: [] };
  for (const a of list) { const w = list.filter(b => b.at >= a.at && b.at < a.at + 1), n = w.reduce((s, b) => s + b.n, 0); if (n > worst.n) worst = { n, w }; }
  return worst.n > 3 ? `${worst.n} flashes within one second (${worst.w.map(x => x.what + (x.n > 1 ? ` (${x.n})` : '')).join(', ')}): three at most, the photosensitivity limit (WCAG 2.3.1). Move one a second or more away, or take one out.` : null;
}
function write(jobDir, x) {
  const v = validate(x);
  if (v.errs.length) throw new Error('spoken effects refused:\n- ' + v.errs.join('\n- '));
  const many = tooManyFlashes(jobDir, v.plan); if (many) throw new Error('spoken effects refused:\n- ' + many);
  fs.writeFileSync(fileOf(jobDir), JSON.stringify(v.plan, null, 1) + '\n');
  return v.plan;
}
// new on top of saved: a new effect takes the place of the saved one with its id and of any it overlaps;
// panel, intro and cta change only when given (null clears)
function merge(old, add) {
  const a = validate(old || {}).plan, b = validate(add || {}).plan;
  const out = { ...a, effects: [...a.effects.filter(o => !b.effects.some(n => n.id === o.id || (o.start < n.end && n.start < o.end))), ...b.effects].sort((p, q) => p.start - q.start) };
  for (const k of ['panel', 'intro', 'cta']) if (add && add[k] !== undefined) out[k] = b[k];
  return out;
}

const cutSegs = jobDir => { try { return JSON.parse(fs.readFileSync(path.join(jobDir, 'build', 'cut.json'), 'utf8')).segs || []; } catch { throw new Error('make a draft first: there is no cut to read the words from'); } };

// the speech pieces of one source file, [[start, end, onset]] in its own seconds (tx_chunks.py --pieces), kept per
// file and mtime under build/spoken-fx/
function filePieces(file, work) {
  const key = require('crypto').createHash('sha1').update(file + '|' + fs.statSync(file).mtimeMs).digest('hex').slice(0, 16);
  const cf = path.join(work, `pieces-${key}.json`);
  try { return JSON.parse(fs.readFileSync(cf, 'utf8')); } catch {}
  const py = process.env.PYTHON || [path.join(ROOT, '.venv', 'Scripts', 'python.exe'), path.join(ROOT, '.venv', 'bin', 'python')].find(f => fs.existsSync(f)) || (process.platform === 'win32' ? 'py' : 'python3');
  const out = require('child_process').execFileSync(py, [path.join(KIT, 'studio', 'tx_chunks.py'), '--pieces', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const ps = JSON.parse(out.trim().split('\n').pop());
  fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(cf, JSON.stringify(ps));
  return ps;
}
// the job's speech pieces on the output clock, mapped as SP.timeline maps words: [{ start, end, onset }]
// provider(file, work) -> [[start, end, onset]] is filePieces unless a test passes its own
function pieces(jobDir, provider = filePieces) {
  const build = path.join(jobDir, 'build'), work = path.join(build, 'spoken-fx'), seen = {}, out = [];
  let off = 0;
  for (const s of cutSegs(jobDir)) {
    const f = path.resolve(build, s.file), a = +s.in || 0, b = +s.out;
    for (const [ps, pe, on] of seen[f] || (seen[f] = provider(f, work))) if (on >= a && on < b)
      out.push({ start: +(Math.max(ps, a) - a + off).toFixed(3), end: +(Math.min(pe, b) - a + off).toFixed(3), onset: +(on - a + off).toFixed(3) });
    off += (b - a) + (s.pad || 0);
  }
  return out;
}

// the job's words on the output clock, as the storyboard reads them: { words: [{start, end, word}], seconds }
function words(jobDir) {
  const build = path.join(jobDir, 'build'), segs = cutSegs(jobDir);
  return { words: SP.timeline(segs, build).filter(w => w.end >= w.start).sort((x, y) => x.start - y.start), seconds: r2(segs.reduce((t, s) => t + (+s.out - (+s.in || 0)) + (s.pad || 0), 0)) };
}

// Where each effect's name (or an alias) is said in words [{start, end, word}]. The name's letters are compared with
// one to n+1 words run together, so "roomdrop", "room drop" and "rum drop" all find Room drop (SP.matchKind: the same
// letters, the same sound, or one or two letters apart on a long name). One place per effect, the surest first.
// -> { suggestions: [{ id, name, start, end, confidence, heard, how }], notFound: [{ id, name }] }
//    start is 0.1 s before the name, end the next name's start, at most seconds[max] later (and never past total)
function suggest(wordList, total) {
  const ws = (wordList || []).map(w => ({ ...w, k: SP.tokens(w.word).join('') })).filter(w => w.k);
  const cands = [];
  for (const e of NAMED) {
    const nameK = SP.tokens(e.name).join('');
    for (const p of new Set([e.name, ...(e.aliases || [])].map(a => SP.tokens(a).join(' ')))) {
      const toks = p.split(' '), want = toks.join('');
      for (let i = 0; i < ws.length; i++) for (let n = 1, got = ''; n <= toks.length + 1 && i + n <= ws.length; n++) {
        got += ws[i + n - 1].k;
        if (got.length > want.length + 2) break;
        const kind = SP.matchKind(want, got); if (!kind) continue;
        // the name as written is sure; an alias is a known mishearing; one short word of the name ("away") or a near sound is a guess
        const confidence = kind !== 'exact' ? 0.7 : want === nameK ? 1 : want.length * 2 > nameK.length ? 0.9 : 0.6;
        cands.push({ e, i, n, confidence, heard: ws.slice(i, i + n).map(w => w.word).join(' '), how: kind === 'exact' ? (want === nameK ? 'name' : 'alias') : 'sounds like' });
      }
    }
  }
  cands.sort((a, b) => b.confidence - a.confidence || a.n - b.n || a.i - b.i);
  const used = new Set(), done = new Set(), picked = [];
  for (const c of cands) {
    const span = Array.from({ length: c.n }, (_, j) => c.i + j);
    if (done.has(c.e.id) || span.some(j => used.has(j))) continue;
    done.add(c.e.id); span.forEach(j => used.add(j)); picked.push(c);
  }
  picked.sort((a, b) => a.i - b.i);
  const starts = picked.map(c => r2(Math.max(0, ws[c.i].start - 0.1)));
  const suggestions = picked.map((c, j) => ({ id: c.e.id, name: c.e.name, start: starts[j],
    end: r2(Math.min(starts[j] + c.e.seconds[1], j + 1 < picked.length ? starts[j + 1] : Infinity, total > starts[j] ? total : Infinity)),
    confidence: c.confidence, heard: c.heard, how: c.how })).filter(s => s.end > s.start);
  return { suggestions, notFound: NAMED.filter(e => !suggestions.some(s => s.id === e.id)).map(e => ({ id: e.id, name: e.name })) };
}

// The ordered names lined up on the speech pieces (one piece per spoken name in a rapid list), for the names the
// transcript missed. A name the matcher heard (confidence 0.7 or more) is an anchor on the piece it was heard in;
// every other name takes its own piece, in order, between the anchors (dynamic programming, never two names on one
// piece). A piece is a worse place for a name when its words are ordinary speech (3+ words that are no name word) or
// it is longer than a name (best 0.4-1.3 s, over 1.6 s much worse, or longer than this effect's longest time).
// shortcut: with no transcript words at all, an intro or CTA piece as short as a name cannot be told from a name
// (only length is left), so names next to such a line can land one piece off; the words are what settles it.
// order: effect ids in the order they are said (default: the catalog order).
// -> { suggestions: [{ id, name, start, end, confidence, source: 'heard' | 'aligned', heard?, how? }], notFound,
//      alsoSpoken: [{ start, end, text, words: [[start, "word"]] }] the stretches of pieces no name took (intro, CTA) }
function align(wordList, total, pcs, order) {
  const base = suggest(wordList, total);
  const ids = order && order.length ? order : NAMED.map(e => e.id);
  const bad = ids.find(id => !BY[id]); if (bad !== undefined) throw new Error(`order: unknown effect "${bad}" (list_spoken_effects has the ids)`);
  const unsaid = ids.find(id => BY[id].said === false); // it would take a speech piece and push every later name one piece late
  if (unsaid !== undefined) throw new Error(`order: "${unsaid}" is not said (said: false), so it has no piece to line up; leave it out of the order and place it with set_spoken_effects`);
  if (new Set(ids).size !== ids.length) throw new Error('order: an effect is listed twice');
  const P = (pcs || []).slice().sort((a, b) => a.onset - b.onset), N = ids.length;
  if (!P.length) return { suggestions: base.suggestions.map(s => ({ ...s, source: 'heard' })), notFound: base.notFound, alsoSpoken: [] };

  const nameWords = new Set(NAMED.flatMap(e => [e.name, ...(e.aliases || [])].flatMap(a => SP.tokens(a))));
  const wordsIn = (a, b) => (wordList || []).filter(w => { const m = (w.start + w.end) / 2; return m >= a && m < b; });
  const speech = P.map(p => wordsIn(p.start, p.end).filter(w => SP.tokens(w.word).some(t => !nameWords.has(t))).length >= 3);
  // anchors: the piece whose sound starts nearest the heard name
  const heardBy = Object.fromEntries(base.suggestions.filter(s => s.confidence >= 0.7).map(s => [s.id, s]));
  const anchor = ids.map(id => { const s = heardBy[id]; if (!s) return -1;
    const gap = j => Math.abs(P[j].onset - (s.start + 0.1));
    let best = -1; P.forEach((p, j) => { if (gap(j) < 0.6 && (best < 0 || gap(j) < gap(best))) best = j; });
    return best; });
  const anchored = new Set(anchor.filter(j => j >= 0));
  const cost = (i, j) => { if (anchor[i] === j) return 0;
    const d = P[j].end - P[j].start;
    return (anchor[i] >= 0 ? 5 : 0) + (anchored.has(j) ? 5 : 0) + (speech[j] ? 3 : 0) + (d > 1.6 ? 2 : d > 1.3 || d < 0.4 ? 0.5 : 0) + (d > BY[ids[i]].seconds[1] + 0.01 ? 0.5 : 0); };
  // f[i][j]: the cheapest way to deal with the first i names and the first j pieces; a name with no piece costs 10
  const f = Array.from({ length: N + 1 }, (_, i) => Array.from({ length: P.length + 1 }, () => i * 10));
  for (let i = 1; i <= N; i++) for (let j = 1; j <= P.length; j++) f[i][j] = Math.min(f[i][j - 1], f[i - 1][j] + 10, f[i - 1][j - 1] + cost(i - 1, j - 1));
  const at = []; // [name index, piece index], in time order
  for (let i = N, j = P.length; i > 0 && j > 0;) {
    if (f[i][j] === f[i - 1][j - 1] + cost(i - 1, j - 1)) { at.unshift([i - 1, j - 1]); i--; j--; }
    else if (f[i][j] === f[i][j - 1]) j--; else i--;
  }
  const taken = new Set(at.map(x => x[1]));
  const starts = at.map(([, j]) => r2(Math.max(0, P[j].onset - 0.1)));
  const suggestions = at.map(([i, j], k) => {
    const e = BY[ids[i]], start = starts[k], h = anchor[i] === j ? heardBy[e.id] : null;
    // the next piece is no name (a CTA, the outro): stop where it starts; otherwise just before the next name
    const end = j + 1 < P.length && !taken.has(j + 1) ? P[j + 1].start : k + 1 < at.length ? starts[k + 1] - 0.1 : P[j].end;
    return { id: e.id, name: e.name, start, end: r2(Math.min(end, start + 2.5, total > start ? total : Infinity)),
      confidence: h ? h.confidence : speech[j] ? 0.3 : 0.5, source: h ? 'heard' : 'aligned', ...(h ? { heard: h.heard, how: h.how } : {}) };
  }).filter(s => s.end > s.start);
  const alsoSpoken = [];
  P.forEach((p, j) => { if (taken.has(j)) return;
    const ws = wordsIn(p.start, p.end).map(w => [w.start, w.word]), last = alsoSpoken[alsoSpoken.length - 1];
    if (last && j && !taken.has(j - 1)) { last.end = r2(p.end); last.words.push(...ws); }
    else alsoSpoken.push({ start: r2(p.onset), end: r2(p.end), text: '', words: ws }); });
  for (const a of alsoSpoken) a.text = a.words.map(w => w[1]).join(' ');
  return { suggestions, notFound: ids.filter(id => !suggestions.some(s => s.id === id)).map(id => ({ id, name: BY[id].name })), alsoSpoken };
}

// what get_spoken_words returns for a job: the words, and the names placed (align) or only heard (align: false).
// When the pauses cannot be read (no Python, a missing source file) the heard names still come back, with a note.
function spokenWords(jobDir, { order, align: on = true, provider } = {}) {
  const w = words(jobDir);
  let pcs = [], note;
  if (on !== false) try { pcs = pieces(jobDir, provider); } catch (e) { note = 'the pauses could not be read, so only the names that were heard are placed: ' + String(e.message).split('\n')[0]; }
  return { seconds: w.seconds, words: w.words.map(x => [x.start, x.end, x.word]), ...align(w.words, w.seconds, pcs, order), ...(note ? { note } : {}) };
}

// the reel a spoken pass draws on (row a437ebdb). The effects pass's reel-fx-vN.mp4 when this render has one: kept the first time as
// build/spoken-fx/fx-vN.mp4 (its own time), so a redraw starts from it again, never from the plain reel (that lost the effects layer, take 1
// 12-11) nor from its own output (that would double the spoken effects). The plain reel-vN.mp4 when there is no effects pass, or an older one.
function sourceFor(job, v) {
  const work = path.join(job, 'build', 'spoken-fx'), plain = path.join(job, `reel-v${v}.mp4`), out = path.join(job, `reel-fx-v${v}.mp4`), kept = path.join(work, `fx-v${v}.mp4`);
  const t = f => { try { return fs.statSync(f).mtimeMs; } catch { return -1; } };
  let made = {}; try { made = JSON.parse(fs.readFileSync(path.join(work, 'made.json'), 'utf8')); } catch {}
  if (t(out) > t(plain) && made[v] !== t(out)) { const st = fs.statSync(out); fs.mkdirSync(work, { recursive: true }); fs.copyFileSync(out, kept); fs.utimesSync(kept, st.atime, st.mtime); return kept; }
  return t(kept) > t(plain) ? kept : plain;
}
// after a spoken pass: made.json holds the time of the reel-fx-vN.mp4 it made, so sourceFor knows that file is its own
function markMade(work, v, out) { let m = {}; try { m = JSON.parse(fs.readFileSync(path.join(work, 'made.json'), 'utf8')); } catch {} fs.writeFileSync(path.join(work, 'made.json'), JSON.stringify({ ...m, [v]: fs.statSync(out).mtimeMs })); }

// a reel that opens on its own intro title, or names its effects (the effects reel), has no opening fade or vignette (kit/reel.cjs
// --no-open-glitch --no-vignette). A placed effect (said: false, the presenter flicker) is neither: the look stays (take 2 v6, 12-12)
// the front overlay frames of reel v (build/ovl) for kit/spoken_fx/keep_ink.py, only while build/ is the build that made it (same render-sig.json
// as reel-vN.build); a later draft's overlay would put the wrong titles back. null: none, and titles over the person flicker with them
const overlayFor = (job, v) => { const d = path.join(job, 'build', 'ovl'); try { return fs.existsSync(path.join(d, '0000.png')) && fs.readFileSync(path.join(job, 'build', 'render-sig.json'), 'utf8') === fs.readFileSync(path.join(job, `reel-v${v}.build`, 'render-sig.json'), 'utf8') ? d : null; } catch { return null; } };
const opensOwnIntro = plan => !!(plan && (plan.intro || (plan.effects || []).some(e => BY[e.id] && BY[e.id].said !== false)));
module.exports = { EMPTY, fileOf, catalog, validate, read, write, merge, words, suggest, pieces, align, spokenWords, flashes, flashesOf, FLICK_SEQ, BROLL_SEQ, BACKDROP_SEQ, tooManyFlashes, sourceFor, markMade, opensOwnIntro, overlayFor };

if (require.main === module) {
  const { execFileSync } = require('child_process');
  const argv = process.argv.slice(2), opt = k => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : undefined; };
  const die = m => { console.error(m); process.exit(1); };
  const name = opt('name'); if (!name || !/^[a-z0-9][a-z0-9-]*$/.test(name)) die('Pass --name <job> (lowercase letters, numbers and dashes)');
  const job = path.join(ROOT, 'jobs', name);
  let plan; try { plan = read(job); } catch (e) { die(e.message); }
  if (!plan || !plan.effects.length) die(`No spoken effects are set for ${name} (jobs/${name}/spoken-fx.json). Place them with set_spoken_effects first.`);
  { const many = tooManyFlashes(job, plan); if (many) die(`The spoken effects were not drawn: ${many}`); } // the draft may have changed since they were placed
  const vs = fs.existsSync(job) ? fs.readdirSync(job).map(f => +(f.match(/^reel-v(\d+)\.mp4$/) || [0, 0])[1]).filter(Boolean) : [];
  const v = opt('v') ? +opt('v') : Math.max(0, ...vs);
  if (!v || !vs.includes(v)) die(opt('v') ? `There is no jobs/${name}/reel-v${opt('v')}.mp4.` : `Render the reel first: there is no jobs/${name}/reel-vN.mp4 yet.`);
  const run = path.join(KIT, 'spoken_fx', 'run.py');
  if (!fs.existsSync(PY)) die('Effects are not set up yet. Run: npm run effects:setup');
  if (!fs.existsSync(run)) die('The spoken effects renderer (kit/spoken_fx/run.py) is not in this copy of the kit.');
  const work = path.join(job, 'build', 'spoken-fx'), out = path.join(job, `reel-fx-v${v}.mp4`), tmp = path.join(work, `out-v${v}.mp4`), plain = path.join(job, `reel-v${v}.mp4`);
  fs.mkdirSync(work, { recursive: true });
  const src = sourceFor(job, v); // the effects pass's reel (kept for every redraw), else the plain reel
  const ovl = overlayFor(job, v); if (!ovl) console.log(`note: no overlay frames of reel-v${v} here (a later draft replaced them), so a title over the person changes with a presenter flicker`);
  try { execFileSync(PY, [run, '--in', src, '--plan', fileOf(job), '--out', tmp, '--work', work], { stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1', ...(ovl ? { SPOKEN_FX_OVERLAY: ovl } : {}) } }); }
  catch (e) { die(`The spoken effects render failed (${e.status == null ? e.message : 'exit ' + e.status}). The reel without them is jobs/${name}/reel-v${v}.mp4.`); }
  if (!fs.existsSync(tmp) || !fs.statSync(tmp).size) die('The spoken effects render wrote no video.');
  fs.renameSync(tmp, out); // only a finished file gets the name the outputs list shows
  if (src === plain) try { fs.copyFileSync(require('./sound-rule.cjs').fileOf(src), require('./sound-rule.cjs').fileOf(out)); } catch { /* a reel from before the record */ } // its sound is the reel's: so is the record of its mix (sounds.json)
  markMade(work, v, out);
  console.log(`Reel with spoken effects: jobs/${name}/reel-fx-v${v}.mp4 (${plan.effects.length} effect${plan.effects.length === 1 ? '' : 's'}${src !== plain ? ', on top of the effects pass' : ''})`);
}
