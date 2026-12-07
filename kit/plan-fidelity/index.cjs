// Plan fidelity: the storyboard and the render follow what kit/script-sense planned for each line, and a drift fails (owner, 2026-12-05 13:49, after lap2:
// the plan was right and the drawing was not). For every planned line it reads what was really drawn and compares it with the line's class, hero, treatment,
// size and place, in plain words:
//   on the words drawn (drawn.cjs, in the overlay page with the other checks of every frame): the hero big in the free area above the head, in capitals when
//     the hero style is, once and without a full stop; a list drawn as a list that fills its area with nothing over it; the line's words on screen
//   here: no camera move the plan did not ask for (camera.cjs), a page on a split showing its head with one crop (pages.cjs), every planned element on a still
//     of the storyboard (stills.cjs), and every draft of the agent shown, one for each go (drafts.cjs)
// What drifted is a flag of textflags.json (kit/render.mjs), so the storyboard is not ready, it is not shown as ready and nothing renders while one is open
// (kit/studio/sb-ready.mjs). After every draft Studio puts right what it can by itself before the agent sees the board (fix).
// In:  a build folder (captions.js, cut.json with its inserts as placed, the plan in the job's notes.json) or the parts of it
// Out: linesFor(dir) the planned lines on the reel clock for drawn.cjs; flags(dir) [{ check: 'plan', drift, at, end, words, what, fix }] for what is not
//      words; fix(build, cut) [plain lines] what was put right after a draft (the cut a caller holds is changed in place); stillTimes(flips, inserts, times) the stills to add so each element is on one;
//      silent(chat, ends) why the agent's next draft waits, or null; place(beats, words, { roles, style, flips }) and the parts for tests
'use strict';
const fs = require('fs'), path = require('path');
const DR = require('./drawn.cjs'), CAM = require('./camera.cjs'), PG = require('./pages.cjs'), ST = require('./stills.cjs'), DF = require('./drafts.cjs');
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } }, toks = s => String(s || '').split(/\s+/).filter(Boolean);
// where the big word of each kind of line stands (kit/script-sense classes "where"): above, beside or behind the head, never low on the chest; the ask may
// stand on the chest, and a line whose treatment is a picture or a set piece of its own places nothing big
const ABOVE = new Set(['hook', 'contrast-pair', 'turn', 'credential', 'brand', 'name', 'price', 'count', 'tagline', 'plain', 'bad-consequence']);
const MOVES = /^(effect:(lean-in|slow-push|punch-in|push-in|zoom)|transition:(zoom|whip))/;
// the plan Studio keeps for the job (kit/studio/notes.mjs): the build folder's job, or the job of a quick preview's folder inside it
function planOf(dir) { for (let d = path.resolve(dir), k = 0; k < 3; d = path.dirname(d), k++) { const n = json(path.join(d, 'notes.json')); if (n && n.plan && Array.isArray(n.plan.beats)) return n.plan; } return null; }
const capsOf = dir => { try { return require('../rules.cjs').readCaptions(path.join(dir, 'captions.js')); } catch { return null; } };
// what place() needs of the look: the title roles (a caps hero style), the caption style, and the titles (kit/look.cjs open)
const lookOf = dir => { try { const o = require('../look.cjs').open(dir); return { roles: o.look.words.titleRoles, style: o.look.words.captionStyle, flips: o.caps.flips || [] }; } catch { return {}; } };
// each planned line on the reel clock: its words where they are said in this cut (a trim after the plan moves them; the plan keeps its words). want: the
// words of the line that say something and belong on screen (with one-word captions none while a title that does not say it is up: kit/word-cover.cjs)
function place(beats, words, look = {}) {
  const W = (words || []).map(w => DR.norm(w.word)), capsHero = ((look.roles || {}).caps || []).includes('hero'), on = look.style !== 'none'; let from = 0;
  const titles = look.style === 'one-word' ? (look.flips || []).filter(f => f.mode === 7) : [], hid = w => titles.some(f => w.start >= f.start - 0.35 && w.start < f.end + 0.25 && !String(f.text || '').split(/[\s|]+/).map(DR.norm).includes(DR.norm(w.word)));
  return (beats || []).filter(b => b && b.sense && b.said).map(b => {
    const ws = toks(b.said).map(DR.norm).filter(Boolean), s = b.sense; let k = -1;
    for (let n = ws.length; n >= Math.min(3, ws.length) && k < 0; n--) for (let i = from; i + n <= W.length && k < 0; i++) if (ws.slice(0, n).every((w, j) => W[i + j] === w)) k = i; // its first words, as many as the cut kept
    const a = k >= 0 ? words[k].start : +b.start, z = k >= 0 ? words[Math.min(W.length - 1, k + ws.length - 1)].end : +b.end; if (k >= 0) from = k + 1;
    const fires = (b.fires || []).map(f => String(f.id || f)), titled = !b.plain && s.size !== 'plain' && fires.some(f => /^title(Style|Build|Effect):/.test(f)), list = s.class === 'list' && s.size !== 'plain' && fires.some(f => (['titleBuild:line', 'titleBuild:built-list'].includes(f) || require('../built-list.cjs').pile(f)));
    const st = list ? require('../line-graphics/index.cjs').stickyOf(b.said,true) : null, said = (words || []).filter(w => w.start >= a - 0.05 && w.start < z);
    // a title they asked to keep as written, with the big word in small letters, is their answer to the caps style there (lap4a: "go with small letters for
    // now"); any other title follows the caps style, typed in small letters or in the word list's own (lap5c, lap5e; kit/names.cjs)
    const lower = (look.flips || []).some(f => f.mode === 7 && f.asWritten && f.start < z && f.end > a && String(f.text || '').split(/[\s|]+/).some(t => (s.hero || []).map(DR.norm).includes(DR.norm(t)) && /\p{Ll}/u.test(t)));
    return { n: b.n, a: +(+a).toFixed(2), b: +(+z).toFixed(2), said: b.said, cls: s.class, hero: (s.hero || []).map(String), items: list ? (st ? st.big : s.hero || []).map(String) : null, titled, where: ABOVE.has(s.class) ? 'above' : 'any',
      captions: on && s.piece !== 'end-card', want: said.filter(w => !hid(w)).map(w => DR.norm(w.word)).filter(w => w && !DR.SMALL.test(w)), capsHero: capsHero && !lower, moves: fires.some(f => MOVES.test(f)) || (s.fx || []).includes('focus-zoom') };
  }).filter(L => L.b > L.a);
}
function timeline(dir) { try { const cut = json(path.join(dir, 'cut.json')); return require('../spoken.cjs').timeline(cut.segs, dir).map(w => ({ start: w.start, end: w.end, word: w.word })); } catch { return []; } }
function linesFor(dir, o = {}) { const plan = o.plan || planOf(dir); if (!plan) return []; return place(plan.beats, o.words || timeline(dir), o.look || lookOf(dir)); }
const noteOf = dir => f => json(path.resolve(dir, String(f || '')).replace(/\.(jpe?g|png)$/i, '.json'));
// what drifted outside the words, as flags of textflags.json
function flags(dir, o = {}) {
  const lines = o.lines || linesFor(dir); if (!lines.length) return [];
  const cut = o.cut || json(path.join(dir, 'cut.json')) || {}, out = [], f = (x, drift, what, fix) => out.push({ check: 'plan', drift, at: x.at, end: x.end, words: [], what, fix, start: x.at });
  const pick=require('../word-clusters.cjs').setting(dir);
  if(pick?.average && !pick.maxWords){
    const concurrency=require('../live-groups.cjs').plan(capsOf(dir)?.flips||[],pick.average);
    if(!concurrency.ok)f({at:0,end:lines.at(-1).b},'simultaneous live word groups',`The plan averages ${concurrency.ours.toFixed(1)} live groups against ${pick.average.toFixed(1)} in the reference.`,concurrency.fix);
  }
  for(const d of require('../insert-framing.cjs').subjectRow(cut).at) f({...d,end:d.at+cut.inserts.find(s=>s.at===d.at).dur},'insert-subject',d.what,'Choose a closer candidate for this shot.');
  for (const d of CAM.drift(lines, cut)) f(d, 'camera', `the camera pushes in on the face at ${d.at.toFixed(1)} s${d.said ? ` ("${toks(d.said).slice(0, 6).join(' ')}")` : ''}: ${d.why}`, 'Keep the framing the plan has there; a push-in only where the plan asks for one.');
  for (const d of PG.drift(cut.inserts || [], o.note || noteOf(dir))) f(d, 'page', `the page "${d.name}" at ${d.at.toFixed(1)} s: ${d.why}`, 'Show the head of the page on the split (its bar, its whole name and its picture), the same crop for the whole span.');
  return out;
}
// after a draft: what Studio puts right by itself, before the agent sees the board. The camera back where the plan has it, a big word without the full stop
// of the sentence, and the words of a line with nothing on screen as captions
// held: the cut a caller holds (kit/reel.cjs writes it again later, so it is changed in place), else the one on disk
function fix(build, held = null) {
  const cf = path.join(build, 'cut.json'), cut = held || json(cf), log = [], c0 = capsOf(build);
  if (cut && require('../insert-framing.cjs').prepare(cut,build)) fs.writeFileSync(cf,JSON.stringify(cut,null,1));
  if (c0 && cut) { const l = require('./rendered.cjs').endAtCut(c0, cut, build); if (l.length) { fs.writeFileSync(path.join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(c0, null, 1) + ';\n'); log.push(...l); } } // a title of a page or a shot ends at its cut, plan or no plan (lap5c)
  const lines = linesFor(build); if (!lines.length) return log;
  if (cut && Array.isArray(cut.segs)) { const ds = CAM.drift(lines, cut).filter(d => !(cut.segs[d.seg] || {}).asked); if (ds.length) { log.push(...CAM.fix(cut, ds).log); fs.writeFileSync(cf, JSON.stringify(cut, null, 1)); } }
  const capf = path.join(build, 'captions.js'), caps = capsOf(build); if (!caps) return log; const was = JSON.stringify(caps);
  for (const fl of caps.flips || []) if (fl.mode === 7 && typeof fl.text === 'string') { const L = lines.find(l => fl.start < l.b && fl.end > l.a && l.titled), H = L ? L.hero.map(DR.norm) : []; if (!H.length) continue;
    const T = fl.text.split(/([\s|]+)/); let n = 0; for (let i = 0; i < T.length; i += 2) if (H.includes(DR.norm(T[i])) && /[.,;:!…]+$/.test(T[i])) { T[i] = T[i].replace(/[.,;:!…]+$/, ''); n++; }
    if (n) { fl.text = T.join(''); log.push(`titles: "${fl.text.replace(/\|/g, ' ')}" stands without the full stop of the sentence`); } }
  try { // the words of a planned line that nothing shows get captions (kit/word-cover.cjs), also where the look shows only some words
    const WC = require('../word-cover.cjs'), words = timeline(build), miss = [];
    for (const L of lines.filter(l => l.captions && l.want.length >= 2)) { const lw = words.filter(w => w.start >= L.a - 0.05 && w.start < L.b && L.want.includes(DR.norm(w.word))), shown = lw.filter(w => (caps.flips || []).some(fl => WC.shows(caps, fl, w))); if (shown.length < DR.LIMITS.CAPS * lw.length) miss.push(...lw.filter(w => !shown.includes(w))); }
    if (miss.length) { const c2 = { ...caps, everyWord: true }, got = WC.fill(c2, miss, []); caps.flips = c2.flips; if (got.length) log.push(`captions: ${got.length} word${got.length === 1 ? '' : 's'} of planned lines had nothing on screen and got a caption`); }
  } catch (e) { log.push(`captions: could not fill the lines with nothing on screen (${e.message})`); }
  if (JSON.stringify(caps) !== was) fs.writeFileSync(capf, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return log;
}
const stillTimes = (flips, inserts, times) => ST.times(ST.elementsOf(flips, inserts), times);
module.exports = { planOf, linesFor, place, flags, fix, stillTimes, stillsMissing: (flips, inserts, times) => ST.missing(ST.elementsOf(flips, inserts), times), silent: DF.silent, judge: DR.judge, observe: DR.observe, LIMITS: DR.LIMITS, camera: CAM, pages: PG };
