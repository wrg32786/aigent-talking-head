// Card edits: what the person asked for on a storyboard card, kept in jobs/<job>/card-edits.json and applied on every
// draft and render (kit/reel.cjs), after the auto-picker and the locks, so the person has the last word.
//   { titles: { add: [{start, end, text}], remove: [{start, end}] }, captionsOff: [{start, end}] }
// Seconds on the output clock (the same as choices.json titles and the storyboard cards).
//   remove       drops every title that overlaps the range; its words go back to the caption track as one caption,
//                unless an added title sits there
//   add          puts a title there (marked cardEdit), with the job's title entrance, in place of any automatic title
//                it overlaps (that one's words do not come back); a caption inside it whose words the title already
//                says is dropped, as the draft does for its own titles
//   captionsOff  hides captions in the range: one more than half inside is dropped, one that sticks out is trimmed
// No file, no change. Applying twice gives the same captions.js.
// The file also keeps "cut": a signature of build/cut.json segs (file, in, out) when the edits were saved. The times
// only mean those words on that cut, so after a re-cut (tighten, other pieces, new footage) the edits are skipped
// with a line saying so, and stale() is true until they are saved again.
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const R = require('./rules.cjs');

const EMPTY = () => ({ titles: { add: [], remove: [] }, captionsOff: [] });
const fileOf = jobDir => path.join(jobDir, 'card-edits.json');
const r2 = x => +(+x).toFixed(2);
const hits = (a, b) => a.start < b.end && b.start < a.end;
// the pieces as they were before cuts were put on words (kit/word-edits.cjs): the same footage, so the same clock
const joined = segs => (segs || []).reduce((a, s) => {
  const p = a[a.length - 1];
  if (s.wordCut && p) p.out = s.out;
  else { const { wordRoll, ...x } = s; if (wordRoll != null && p) p.out = x.in = wordRoll; a.push(x); }
  return a; }, []);
// the cut the times belong to, or null with no cut yet
const cutSig = jobDir => {
  try { return crypto.createHash('sha1').update(joined(JSON.parse(fs.readFileSync(path.join(jobDir, 'build', 'cut.json'), 'utf8')).segs).map(s => [s.file, s.in, s.out].join('|')).join('\n')).digest('hex').slice(0, 16); } catch { return null; }
};

// -> { errs: [plain lines], edits: the clean shape }
function validate(x) {
  const errs = [], out = EMPTY();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return { errs: ['card edits must be an object: { titles: { add, remove }, captionsOff }'], edits: out };
  for (const k of Object.keys(x)) if (!['titles', 'captionsOff'].includes(k)) errs.push(`unknown key "${k}" (use titles and captionsOff)`);
  const t = x.titles === undefined ? {} : x.titles;
  if (!t || typeof t !== 'object' || Array.isArray(t)) { errs.push('titles must be an object: { add, remove }'); return { errs, edits: out }; }
  for (const k of Object.keys(t)) if (!['add', 'remove'].includes(k)) errs.push(`unknown key "titles.${k}" (use add and remove)`);
  const list = (v, name, withText) => {
    if (v === undefined) return [];
    if (!Array.isArray(v)) { errs.push(`${name} must be a list`); return []; }
    return v.map((e, i) => {
      const at = `${name}[${i}]`;
      if (!e || typeof e !== 'object' || Array.isArray(e)) { errs.push(`${at} must be { start, end${withText ? ', text' : ''} }`); return null; }
      for (const k of Object.keys(e)) if (!['start', 'end', ...(withText ? ['text','size','lock','geometry'] : [])].includes(k)) errs.push(`${at}: unknown key "${k}"`);
      const ok = n => typeof n === 'number' && Number.isFinite(n) && n >= 0;
      if (!ok(e.start) || !ok(e.end)) { errs.push(`${at}: start and end must be seconds (numbers, 0 or more)`); return null; }
      const row = { start: r2(e.start), end: r2(e.end) };
      // compared after rounding: 1 to 1.004 is no time at all once saved
      if (row.end <= row.start) { errs.push(`${at}: end (${row.end}) must be after start (${row.start})`); return null; }
      if (withText) {
        const text = typeof e.text === 'string' ? e.text.replace(/\s+/g, ' ').trim() : '';
        if (!text) { errs.push(`${at}: text must be the title's words`); return null; }
        if (text.length > 80) { errs.push(`${at}: text is ${text.length} characters, a title holds up to 80`); return null; }
        row.text = text;
        if(e.geometry!=null && !['position','exact'].includes(e.geometry))errs.push(at + ': geometry is position or exact');
        else if(e.geometry || e.lock || e.size)row.geometry=require('./hero-edit.cjs').intent(e) || 'exact';
        if (e.size != null) {
          if (!Number.isFinite(e.size) || e.size < 30 || e.size > 520) errs.push(at + ': size is 30 to 520 pixels');
          else row.size = e.size;
        }
        if (e.lock != null) {
          const l = e.lock;
          if (typeof l !== 'object' || !Object.keys(l).length || Object.keys(l).some(k => !['at','width'].includes(k)) ||
              l.at !== undefined && !(Array.isArray(l.at) && l.at.length === 2 && l.at.every(n => ok(n) && n <= 1)) ||
              l.width !== undefined && !(Number.isFinite(l.width) && l.width >= .05 && l.width <= 1)) errs.push(at + ': lock needs a frame position or width');
          else row.lock = l;
        }
      }
      return row;
    }).filter(Boolean);
  };
  out.titles.add = list(t.add, 'titles.add', true).sort((a, b) => a.start - b.start);
  out.titles.remove = list(t.remove, 'titles.remove');
  out.captionsOff = list(x.captionsOff, 'captionsOff');
  out.titles.add.forEach((a, i) => { if (i && hits(a, out.titles.add[i - 1])) errs.push(`titles.add: "${a.text}" at ${a.start}s overlaps "${out.titles.add[i - 1].text}"`); });
  return { errs, edits: out };
}

// the saved file: { edits, cut } (cut: the signature saved with them, or null), or null with no file. A file that does
// not pass throws, so a draft never silently skips it.
function load(jobDir) {
  const f = fileOf(jobDir);
  if (!fs.existsSync(f)) return null;
  let x; try { x = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error('card-edits.json is not JSON: ' + e.message); }
  let cut = null;
  if (x && typeof x === 'object' && !Array.isArray(x)) { const { cut: c, ...rest } = x; cut = typeof c === 'string' ? c : null; x = rest; }
  const v = validate(x);
  if (v.errs.length) throw new Error('card-edits.json problems:\n- ' + v.errs.join('\n- '));
  return { edits: v.edits, cut };
}
const read = jobDir => { const l = load(jobDir); return l && l.edits; };

// true when there are saved edits and the cut is not the one they were saved on. A file with no signature (saved
// before there was a cut, or by hand) is never stale.
function stale(jobDir) {
  const l = load(jobDir), now = cutSig(jobDir);
  return !!(l && l.cut && now && l.cut !== now && l.edits.titles.add.length + l.edits.titles.remove.length + l.edits.captionsOff.length);
}

// saves the edits as made on the cut in build/ now
function write(jobDir, x) {
  const v = validate(x);
  if (v.errs.length) throw new Error('card edits refused:\n- ' + v.errs.join('\n- '));
  const cut = cutSig(jobDir);
  fs.writeFileSync(fileOf(jobDir), JSON.stringify({ ...v.edits, ...(cut ? { cut } : {}) }, null, 1) + '\n');
  return v.edits;
}

// new edits on top of the saved ones: a new title takes the place of a saved one it overlaps (so "change that title"
// is one call), and a range already listed is not listed twice
function merge(old, add) {
  const a = validate(old || {}).edits, b = validate(add || {}).edits, key = e => e.start + '-' + e.end;
  const uniq = l => [...new Map(l.map(e => [key(e), e])).values()];
  return { titles: { add: [...a.titles.add.filter(o => !b.titles.add.some(n => hits(o, n))), ...b.titles.add].sort((p, q) => p.start - q.start), remove: uniq([...a.titles.remove, ...b.titles.remove]) },
    captionsOff: uniq([...a.captionsOff, ...b.captionsOff]) };
}

// the edits onto a captions object (build/captions.js), in place. Returns lines saying what changed.
function apply(caps, edits) {
  const log = [];
  if (!edits || !caps) return log;
  const T = R.TITLE_MODE, norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim();
  const previous = (caps.flips || []).filter(f => f.mode === T);
  let flips = (caps.flips || []).filter(f => !f.cardEdit); // titles from an earlier pass are placed again
  // the job's title entrance: one every drafted title shares (a lock, a style). Otherwise none is named and the engine
  // gives it captions.js titleEntrance or one not used yet, as it does for a drafted title (kit/rules.cjs)
  const ents = [...new Set(flips.filter(f => f.mode === T).map(f => f.entrance || ''))], entrance = ents.length === 1 && ents[0] ? ents[0] : null;
  for (const r of edits.titles.remove) {
    const gone = flips.filter(f => f.mode === T && hits(f, r));
    for (const g of gone) {
      // the draft took this phrase off the caption track for the title, so it goes back, up to the next caption
      const next = flips.filter(f => f.mode === 0 && f.start > g.start).reduce((m, f) => Math.min(m, f.start), Infinity);
      const end = r2(Math.min(g.end, next, g.start + 2.5));
      const i = flips.indexOf(g);
      // an added title there says the right words: the removed title's words stay off the screen
      if (g.text && end - g.start >= 0.2 && !edits.titles.add.some(a => hits(a, { start: g.start, end })) && !flips.some(f => f.mode === 0 && hits(f, { start: g.start, end }))) flips[i] = { start: g.start, end, text: g.text, mode: 0, ...(g.hero ? { hero: g.hero } : {}) };
      else flips.splice(i, 1);
      log.push(`card edit: title "${g.text}" at ${g.start}s removed`);
    }
  }
  for (const a of edits.titles.add) {
    const said = norm(a.text), words = a.text.split(' '), hero = words.reduce((b, w, i) => (w.length > words[b].length ? i : b), 0);
    // one title on screen at a time: an automatic title under this one goes, and its words do not come back as a caption
    const under = flips.filter(f => f.mode === T && hits(f, a));
    flips = flips.filter(f => !under.includes(f));
    const n = flips.length;
    flips = flips.filter(f => !(f.mode === 0 && f.start >= a.start - 0.05 && f.end <= a.end + 0.05 && norm(f.text) && (' ' + said + ' ').includes(' ' + norm(f.text) + ' ')));
    flips.push({ start: a.start, end: a.end, text: a.text, hero: [hero], mode: T, ...(entrance ? { entrance } : {}), ...require('./authored-layout.cjs').replacement(a, under.length ? under : previous.filter(f => hits(f,a))), ...a, cardEdit: true });
    log.push(`card edit: title "${a.text}" at ${a.start}s added${entrance ? ' (' + entrance + ')' : ''}${n - flips.length + 1 ? `, ${n - flips.length + 1} caption${n - flips.length + 1 === 1 ? '' : 's'} it says dropped` : ''}${under.length ? ', in place of ' + under.map(f => `"${f.text}"`).join(' and ') : ''}`);
  }
  for (const r of edits.captionsOff) {
    let dropped = 0, trimmed = 0;
    flips = flips.filter(f => {
      if (f.mode !== 0 && f.mode !== 1) return true;
      if (!hits(f, r)) return true;
      const inside = Math.min(f.end, r.end) - Math.max(f.start, r.start), len = f.end - f.start;
      // shortcut: a trimmed caption keeps all its words, only its time on screen shrinks; split the words if that reads wrong
      if (inside > len / 2 || len - inside < 0.2 || (f.start < r.start && f.end > r.end)) { dropped++; return false; }
      if (f.start < r.start) f.end = r.start; else f.start = r.end;
      trimmed++; return true;
    });
    if (dropped || trimmed) log.push(`card edit: no captions ${r.start}-${r.end}s (${dropped} dropped, ${trimmed} trimmed)`);
  }
  flips.sort((a, b) => a.start - b.start || a.mode - b.mode);
  caps.flips = flips;
  return log;
}

// the one call kit/reel.cjs makes: jobs/<job>/card-edits.json onto build/captions.js. Returns the lines, [] when
// there is no file or nothing changed, one line when the edits are skipped because the cut changed under them.
// A title needs the title layer, so cut.json gets it when the job had no titles.
function applyToBuild(build) {
  const jobDir = path.dirname(build), edits = read(jobDir), capF = path.join(build, 'captions.js');
  if (!edits || !fs.existsSync(capF)) return [];
  if (stale(jobDir)) return ['card edits skipped: the cut changed since they were saved (other pieces or timing), so their times would land on the wrong words. Read get_storyboard and set them again with set_card_edits replace: true'];
  const caps = R.readCaptions(capF), was = JSON.stringify(caps), log = apply(caps, edits);
  if (JSON.stringify(caps) === was) return [];
  fs.writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  const cutF = path.join(build, 'cut.json');
  if (caps.flips.some(f => f.mode === R.TITLE_MODE) && fs.existsSync(cutF)) {
    const cut = JSON.parse(fs.readFileSync(cutF, 'utf8'));
    if (!cut.titles) { cut.titles = 'ovlt/%04d.png'; fs.writeFileSync(cutF, JSON.stringify(cut, null, 1)); }
  }
  return log;
}

module.exports = { joined, EMPTY, fileOf, cutSig, validate, read, stale, write, merge, apply, applyToBuild };
