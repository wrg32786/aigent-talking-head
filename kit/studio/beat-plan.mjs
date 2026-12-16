import { gated } from './editor-mode.mjs';
import Sounds from '../sfx-plan.cjs';
import { author } from './authored-plan.mjs';
import RouteMap from '../route-map.cjs';
import {reviewRows} from './camera-review.mjs';
import {saved as savedPreviews} from './board-preview.mjs';
import BookTimeline from '../book-gates/timeline.mjs';
import GateRules from '../book-gates/index.cjs';
import Books from '../book-gates/planning.cjs';
// The plan before a draft: what fires on each beat of the script, and why (MCP studio_plan_video). People never name
// effects, so the plan is made from what they said, what their references do at the same moment, what the agent built
// before and each effect's own "use" block (kit/effect-use.cjs). The agent changes what it knows better. The person gets it
// in plain words and pushes back. What it holds goes on the words it names (kit/word-edits.cjs), so one draft shows it all.
//   beat  { n, start, end, said, moments, fires: [{ id, say, why, fields, seconds }], broll, plain }
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { createHash } from 'crypto';
import { join } from 'path';
import { createRequire } from 'module';
import { planEyes } from './eye-plan.mjs';
import * as C from './core.mjs';
import * as RFX from './ref-effects.mjs';
import * as FMT from './font-match.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as MOTION from './ref-motion.mjs';
import * as CLUSTERS from './ref-clusters.mjs';
import * as NAMES from './names.mjs';
import { categoryOf, contentWords } from './pieces.mjs';
import { logosToFetch } from './td-bank.mjs';
import { BEATS } from '../effect-skills.mjs';
import { fetchLogo } from '../logo-fetch.mjs';
import * as BF from './brand-fetch.mjs';
import * as PU from './plan-use.mjs';

const require = createRequire(import.meta.url);
const USE = require('../effect-use.cjs'), SCN = require('../scenes.cjs'), WE = require('../word-edits.cjs'), SP = require('../spoken.cjs'), PINS = require('../card-pins.cjs'), LG = require('../line-graphics/index.cjs'), SS = require('../script-sense/index.cjs');
const FXC = JSON.parse(readFileSync(join(C.ROOT, 'effects', 'catalog.json'), 'utf8')).effects, GFX = JSON.parse(readFileSync(join(C.KIT, 'graphics.json'), 'utf8')).graphics;
export const MOMENTS = USE.MOMENTS;
const bad = (m, code = 400) => Object.assign(new Error(m), { code }), clock = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---------- what each beat is ----------
const NUM = /[$£€]?\d[\d,.]*\s?(k|m|x|%)?|\b(percent|hundred|thousand|million|billion|doubled|tripled)\b/i, TURN = /\b(here('?s| is) (the|what|how|why)|turns? out|the (truth|secret|trick|thing|reason) (is|was)|that'?s when|and then)\b/i;
const BUT = /^(but|no|stop|don'?t|never)\b|\b(but|don'?t|never|wrong|mistakes?|instead of|nobody|myth|versus|vs|rather than|used to|most people|everyone else)\b/i;
const MARKS = require('../brand-marks/index.cjs');
const named = t => MARKS.mentioned(t)[0] || logosToFetch(String(t).split(/\s+/).map(w => [0, 0, w]))[0] || null; // a product or brand in the line
const SOFT = { tip: 'claim', story: 'story', list: 'list', proof: 'proof', cta: 'cta', hook: 'claim' };
export function momentsOf(said, i, n) {
  const t = String(said || ''), cat = categoryOf({ text: t, start: 0, end: 3 }, i, n), out = [];
  if (!i) out.push('hook'); if (cat === 'cta') out.push('cta');
  if (NUM.test(t)) out.push('number'); if (cat === 'proof' || (NUM.test(t) && i)) out.push('proof');
  if (cat === 'list') out.push('list'); if (TURN.test(t)) out.push('reveal'); if (BUT.test(t)) out.push('objection');
  if (cat !== 'cta' && named(t)) out.push('name'); if (SOFT[cat]) out.push(SOFT[cat]);
  return [...new Set(out.length ? out : ['story'])];
}
// which of the six kinds of line it is (kit/beat-hints.json): what fires on it by itself, and what the agent fetches for it
const ORDER = ['cta', 'hook', 'number', 'name', 'proof', 'contrast'];
export const typesOf = moments => ORDER.filter(id => BEATS[id].moments.some(m => moments.includes(m)));
export const typeOf = moments => typesOf(moments)[0] || null;
// These single treatments implement their class description in full.
const describedBy = { 'graphic:typed-chat': 'screen-action', 'titleBuild:built-list': 'list', 'graphic:end-card': 'cta' };
function senseReason(id, sense) {
  const entry = SS.TABLE.find(c => c.id === sense.class);
  return describedBy[id] === entry.id ? entry.does + '. ' + entry.why : entry.why;
}
function toolsOf(b, s) {
  const who = named(b.said), T = typesOf(b.moments), out = [];
  if (who && LG.logoFor(s.job, who, C.brandFiles(s)).missing && (T.includes('name') || T.includes('proof'))) out.push({ tool: 'fetch_logo', for: who, why: `${who} is named here` });
  if (T.includes('proof')) out.push(who ? { tool: 'fetch_screenshots', for: who, why: 'show the real thing while it is said' } : { tool: 'search_vault', for: phrase(b.said), why: 'something they own that shows it' });
  return out;
}
// a line as the words that are said, without its punctuation (10,000 stays one number)
const say2 = t => String(t).replace(/[,.](?!\d)|(?<!\d)[,.]|[^\p{L}\p{N}'$%+\s,.-]/gu, ' ').replace(/\s+/g, ' ').trim();
// the words a title or graphic sits on: the two side by side that say the most (a number and what it counts)
const SMALL = /^(i|a|an|the|to|of|in|on|at|for|and|or|but|so|is|it|my|we|you|your|this|that|with|from|be|was|are|as|by|if|just)$/i;
export function phrase(said) {
  const ws = say2(said).split(' ').filter(Boolean); if (ws.length < 3) return ws.join(' ');
  const n = ws.findIndex(w => /\d/.test(w)); if (n >= 0) return ws.slice(n, n + 2).join(' ');
  const worth = w => (SMALL.test(w) ? 0 : Math.min(8, w.length)); let b = 0; for (let i = 1; i + 1 < ws.length; i++) if (worth(ws[i]) + worth(ws[i + 1]) > worth(ws[b]) + worth(ws[b + 1])) b = i;
  return `${ws[b]} ${ws[b + 1]}`;
}
const strongest = text => text.split(' ').reduce((a, w) => (/\d/.test(a) ? a : /\d/.test(w) || w.length > a.length ? w : a), '').toUpperCase();

// ---------- what can fire ----------
const kindOf = id => id.split(':')[0], nameOf = id => id.slice(id.indexOf(':') + 1);
const isTitle = id => /^title/.test(kindOf(id)) || kindOf(id) === 'entrance';
// what it needs to be put on a word without more from anyone: only words that are said there
const overlay = id => kindOf(id) === 'graphic' && !!SCN.BUILT[nameOf(id)]; // an overlay of ours: no words of its own
const simple = id => (overlay(id) ? true : kindOf(id) === 'graphic' ? !((GFX.find(g => g.id === nameOf(id)) || { required: ['?'] }).required || []).some(k => k !== 'text') : kindOf(id) === 'effect' ? (f => f && !f.fromProfile && !f.requiredIf && f.required.every(k => k === 'text') && !f.needs.includes('images'))(FXC.find(f => f.name === nameOf(id))) : true);
const fxOf = id => (kindOf(id) === 'effect' ? FXC.find(f => f.name === nameOf(id)) : null), writes = id => kindOf(id) !== 'transition' && !overlay(id) && (f => !f || f.required.includes('text'))(fxOf(id)); // does it put words on screen
const low = t => (/^[A-Z][a-z' ]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
// a catalog line as one would say it: without what is in brackets, the name in front and the second half
const plainWhat = t => { let x = String(t).replace(/\s*\([^)]*\)/g, '').replace(/\)+/g, '').replace(/^exit: /, '').trim(); const k = x.indexOf(': '); if (k > 0 && x.slice(0, k).split(' ').length < 5) x = x.slice(k + 2); const c = x.slice(18).search(/[,;.]/); return low((c >= 0 ? x.slice(0, 18 + c) : x).trim()); };
// what the planner chooses by itself when no reference and nothing you built speaks for another. The agent chooses from all of it
const ALONE = ['titleStyle:hero-word', 'titleStyle:italic-over', 'titleBuild:cluster', 'titleBuild:word', 'titleEffect:count-up', 'graphic:stat-callout', 'graphic:app-label', 'graphic:cta-button', 'effect:lean-in', 'effect:slow-push', 'effect:spotlight', 'transition:whip-pan', 'transition:zoom-punch'];
// A reference whose look is copied sets the look alone (kit/ref-look.cjs): by itself the planner then takes only what the references do, else
// the words themselves, big, in its colors and fonts. The cuts are its own too, the draft places them
const PLAIN = ['titleStyle:hero-word', 'titleBuild:word'];
const COUNTS = /:(count-up|slot-roll|stat-callout|price-tag|data-chart)$/; // these need a number that is said
const LOGO = /^graphic:(app-label|logo-bug)$/; // these show a brand's mark: the real one (kit/line-graphics brand-logo), never its first letter on a tile
const WHY = { hook: 'the first seconds decide if people stay', claim: 'this is the promise', proof: 'this is what proves it', number: 'people should remember this number', name: 'so they can find it', list: 'so they can follow along', reveal: 'this is the turn', objection: 'this is where people disagree', story: 'it carries the story', cta: 'this is what they should do', transition: 'a new part starts here' };
// everything the planner may choose from: { id, what, use, from (why it is worth choosing) , bonus }
function shelf(s) {
  const forbid = new Set(Object.entries(s.picks || {}).flatMap(([k, v]) => ((v && v.deny) || []).map(id => `${k}:${id}`))), fxOk = C.effectsReady();
  const tx = ((s.picks || {}).transition || {}).allow || []; if (tx.length) for (const x of RFX.effectCatalog()) if (kindOf(x.id) === 'transition' && !tx.includes(nameOf(x.id))) forbid.add(x.id); // the transitions they picked are the only ones
  const items = new Map(RFX.guide({ kind: null, ids: RFX.effectCatalog().map(x => x.id) }).filter(x => x.use && !forbid.has(x.id) && !(s.titles === 'off' && isTitle(x.id)) && (x.learned || USE.PIN.includes(kindOf(x.id)) || (kindOf(x.id) === 'effect' && fxOk))).map(x => [x.id, { ...x, bonus: x.learned ? 3 : 0, from: x.learned ? { why: 'I built this for you before', when: x.learned.from } : null }]));
  // what the references of this video do: their own effects come first, the lead one's before the others
  const refs = refsOf(s); for (const r of refs) for (const e of r.effects) { const it = items.get(e.studio_effect); if (it && e.status !== 'missing' && !(it.from && it.from.ref)) Object.assign(it, { bonus: r.lead ? 6 : 5, opens: e.times.some(x => x.start < 3), closes: e.times.some(x => x.start > 0.8 * Math.max(...r.effects.flatMap(q => q.times.map(y => y.end)))), from: { ref: r.ref, id: e.id, why: `${r.name} does this at ${e.times.slice(0, 2).map(t => clock(t.start)).join(' and ')}` } }); }
  // "make it like <a style>" (style-memory.mjs use): what that style fires comes next. A reference that is copied goes over it
  const st = !C.copiesStyle(s.reference) && s.myStyle && MEM.get('styles', s.myStyle); for (const x of st ? (st.on || {}).effects || [] : []) { const it = items.get(String(x).replace(/ \(\d+ times\)$/, '')); if (it && !it.from) Object.assign(it, { bonus: 4, from: { style: st.name, why: `your style "${st.title}" does this` } }); }
  return { items, refs };
}
export function refsOf(s) {
  const r = s.reference || {}, lib = RFX.library(), on = r.mode && r.mode !== 'off' ? (r.queue || []).filter(q => q.status === 'ready' && !q.alone && q.out) : [];
  return on.flatMap((q, i) => { let t; try { t = RFX.target(s, q.id); } catch { return []; } const L = lib[t.key]; const p = RFX.pickOf(s), mine = L && L.effects.filter(e => !p || p.all || p.use.some(u => u.ref === t.key && u.id === e.id)); /* only what they picked */ return L ? [{ ref: t.key, name: on.length > 1 ? `reference ${i + 1}` : 'your reference', lead: q.id === r.active, seconds: RFX.hints(t).seconds, effects: mine }] : []; }).sort((a, b) => b.lead - a.lead);
}
// the planner's own choice: a title treatment on every strong beat, one more thing on hook, proof and the ask, a drawn cut where a part ends
export function suggest(s, beats, o = {}) {
  const { items, refs } = shelf(s), copies = C.copiesLook(s), own = it => (copies ? (it.from && (it.from.ref || it.from.style)) || PLAIN.includes(it.id) : it.from || ALONE.includes(it.id)), used = {}, last = { high: -9, extra: -9, cut: 0, broll: 0 }, n = beats.length;
  const studied = new Set((o.studies || []).flatMap(card => card.moves || []));
  const marks = {}, markOf = b => { const n = named(b.said); return n ? marks[n] || (marks[n] = LG.logoFor(s.job, n, C.brandFiles(s))) : null; }; // a name's real mark, or why there is none (kit/line-graphics)
  const pick = (b, ok, must = null) => { let best = null; const sf = (b.sense || {}).fires || [], first = [...sf, ...typesOf(b.moments).slice(0, 2).flatMap(x => BEATS[x].first)]; // what the line is doing comes first (kit/script-sense) // what the hints say to try first on this kind of line. Under a copied reference they only order what the reference does
    for (const it of items.values()) {
      const m = it.use.moments, hit = sf.includes(it.id) ? 0 : b.moments.findIndex(x => m.includes(x)), f = first.indexOf(it.id); if (hit < 0 || (must && !m.includes(must)) || !ok(it) || !simple(it.id) || (COUNTS.test(it.id) && !b.moments.includes('number') && b.sense?.kind !== 'number') || !(own(it) || (!copies && (f >= 0 || studied.has(it.id))))) continue;
      if (it.id === 'graphic:end-card') continue; // only an ad that ends on its ask gets it (the end card rule below)
      if (it.id === 'graphic:typed-chat' && !LG.typedOf(b.said)) { const w = LG.tooLong(b.said); if (w && !(b.notes || []).includes(w)) b.notes = [...(b.notes || []), w]; continue; } // a chat line needs the words that are typed
      if (LOGO.test(it.id) && !(markOf(b) || {}).icon) { const mk = markOf(b); if (mk && !(b.notes || []).includes(mk.missing)) b.notes = [...(b.notes || []), mk.missing]; continue; } // never a letter on a tile for a logo
      const score = 4 - Math.min(hit, 3) + 1 / m.length + it.bonus + (studied.has(it.id) ? 3 : 0) + (f >= 0 ? Math.max(0.4, 1.6 - f * 0.3) : 0) + (sf.includes(it.id) ? 2.4 - sf.indexOf(it.id) * 0.4 : 0) /* the line's own treatment, under what the person's style or reference does (bonus 4 to 6) */ + (kindOf(it.id) === 'graphic' || it.id === 'titleEffect:count-up' ? 1 : 0) + (it.opens && b.moments[0] === 'hook' || it.closes && b.moments[0] === 'cta' ? 2 : 0) - (sf.includes(it.id) ? 1.5 : 4) * (used[it.id] || 0); if (!best || score > best.score) best = { it, score };
    } return best && best.it; };
  const fire = (b, it, say = heroSay(b) || phrase(b.said)) => { used[it.id] = (used[it.id] || 0) + 1; const sn = b.sense && b.sense.fires.includes(it.id) ? b.sense : null; const f = fxOf(it.id), g = nameOf(it.id), m = b.moments.find(x => it.use.moments.includes(x)), name = named(b.said);
    if (STACKED.test(it.id) && !say.includes(' ')) say = pair(b.said, say); // a brush word needs a word to lie on: lap1's first plan was refused for one
    if (g === 'app-label' && name) say = name; if (g === 'typed-chat') say = LG.typedOf(b.said) || say; const st = it.id === 'titleBuild:built-list' && b.sense && b.sense.class === 'list' && LG.stickyOf(b.said); if (st) say = st.say; const num = say.split(' '), mk = LOGO.test(it.id) && markOf(b); // the box types what the line says is typed
    const at = say2(b.said).toLowerCase().split(' ').indexOf(say2(say).toLowerCase().split(' ')[0]); // the word of the line it is on: it fires on that word's onset (kit/line-graphics onsetAt)
    b.fires.push({ id: it.id, say, ...(at >= 0 ? { at, snap: 'onset' } : {}), why: mk ? mk.why : it.from ? it.from.why : sn ? senseReason(it.id, sn) : WHY[m] || WHY.story, ...(st ? { fields: { text: st.text }, seconds: +(Math.max(1, b.end - b.start) + LG.STICKY_HOLD).toFixed(2) } : sn && sn.fields && sn.fires[0] === it.id ? { fields: { ...sn.fields, ...(it.id === 'graphic:icon-badge' ? { glyph: sn.glyph } : {}) } } : it.id === 'graphic:icon-badge' && sn ? { fields: { glyph: sn.glyph || 'spark', text: sn.hero[0] } } : mk ? { fields: { icon: mk.icon } } : f && f.required.includes('text') ? { fields: { text: strongest(say) } } : g === 'stat-callout' && num[1] ? { fields: { text: num[0], sub: num[1] } } : {}) }); if (f && f.energy === 'high') last.high = b.start; };
  const calm = (b, it) => { const f = fxOf(it.id); return !f || f.energy !== 'high' || b.start - last.high >= 5; }, type = it => (it.learned || {}).type;
  const out = beats.map((b, i) => ({ n: b.n ?? i + 1, start: b.start, end: b.end, said: b.said, moments: b.moments || momentsOf(b.said, i, n), fires: [] }));
  // what each line is doing, its hero words and its treatment, with the rules across the edit (kit/script-sense)
  senseInto(s, out, o); for (const b of out) { b.type = typeOf(b.moments); const x = toolsOf(b, s); if (x.length) b.tools = x; }
  out.forEach((b, i) => {
    if (b.sense && b.sense.size === 'plain' && b.sense.quiet) { b.plain = b.sense.quiet; return; } // quiet before loud
    const strong = b.moments.some(m => ['hook', 'number', 'proof', 'name', 'reveal', 'objection', 'cta', 'list'].includes(m)) || !!(b.sense && b.sense.class !== 'plain');
    // one thing that puts words on screen, so no word is there twice; then maybe a move that puts none
    const t = strong && say2(b.said).includes(' ') && pick(b, it => calm(b, it) && kindOf(it.id) !== 'transition' && !['transition', 'technique'].includes(type(it)) && writes(it.id)); if (t) fire(b, t);
    const ex = b.start - last.extra >= (i ? 6 : 0), lg = !!b.sense && b.start >= 1.2; // effects and line graphics each keep 6 s apart, none in the hook's first 1.2 s
    if ((ex && (b.moments.some(m => ['hook', 'reveal', 'proof', 'cta'].includes(m)) || (b.sense && b.sense.fires.some(x => kindOf(x) === 'effect' && !writes(x))))) || (lg && b.sense.fires.some(x => overlay(x)))) { const x = pick(b, it => calm(b, it) && (fxOf(it.id) || overlay(it.id)) && !writes(it.id) && (overlay(it.id) ? lg : ex)); if (x) { fire(b, x); if (!overlay(x.id)) last.extra = b.start; } }
    if (!copies && i && b.moments[0] !== out[i - 1].moments[0] && strong && b.start - last.cut >= 6) { const c = pick(b, it => kindOf(it.id) === 'transition' || type(it) === 'transition', 'transition'); if (c) { fire(b, c, say2(b.said).split(' ')[0]); last.cut = b.start; } }
    if (!s.noBroll && i && !b.moments.includes('cta') && b.start - last.broll >= 6 && contentWords(b.said).length > 1) { const route = !copies && !s.videoPlan?.content?.repoFeature && RouteMap.fromLine(b.said);
      b.broll = route ? 'the journey from ' + route.stops.map(p => p.label).join(' to ') : 'what you talk about'; last.broll = b.start; }
    if (!b.fires.length) b.plain = copies ? 'captions only, like the style it copies' : 'just you, so the parts around it stand out';
  });
  // the end card: an ad that ends on its ask ends on the card, in on the ask and its button on the last word (kit/end-card.cjs); the person can say no
  const z = out[out.length - 1]; if (z && z.sense && z.sense.piece === 'end-card' && (s.output || {}).goal === 'ad' && items.has('graphic:end-card') && !z.fires.some(f => f.id === 'graphic:end-card')) { z.fires = z.fires.filter(f => kindOf(f.id) !== 'graphic'); /* the card is the ask's one graphic: a CTA card under it was a second ask */ z.fires.push({ id: 'graphic:end-card', say: say2(z.said), at: 0, snap: 'onset', why: senseReason('graphic:end-card', z.sense) }); delete z.plain; }
  return { beats: out, refs };
}
// the lines as script sense reads them, kept on each beat for the plan, its text and the storyboard cards
// a focus zoom the rules allowed is the push-in with the room going soft (effect slow-push)
function senseInto(s, out, o) {
  const S = SS.sense(out, { brand: (s.brands || []).filter(b => !BF.fetched(b)).map(b => (b && (b.word || b.name)) || b).filter(x => typeof x === 'string'), /* their own brands: a logo Studio fetched is a product named, so "millions on Meta ads" stays a credential */ names: [...new Set([...out.map(b => named(b.said)).filter(Boolean), ...products(s)])], broll: o.broll, classes: o.classes, heroes: o.heroes, ad: (s.output || {}).goal === 'ad' });
  out.forEach((b, i) => { const L = S.lines[i]; b.sense = { class: L.class, label: L.label, how: L.how, hero: L.hero.words, kind: L.hero.kind, tone: L.tone, size: L.size, ...(L.piece ? { piece: L.piece } : {}), fires: [...L.fires, ...(L.fx.includes('focus-zoom') ? ['effect:slow-push'] : [])], ...(L.fields ? { fields: L.fields } : {}), ...(L.fx.length ? { fx: L.fx } : {}), ...(L.later ? { later: L.later } : {}), ...(L.quiet ? { quiet: L.quiet } : {}), rules: L.rules, why: L.why, ...(L.glyph ? { glyph: L.glyph } : {}), ...(L.desires ? { desires: L.desires } : {}) }; });
}
// the video's own names that are a product or a brand ("aigent-os", "The AIgent Academy"; lap1: aigent-os in small letters was no name to the planner): a name
// as they write it, but not a plain first name (Mike) or a word in capitals (SUCCESS, AI), which the person stresses
const products = s => { try { return NAMES.of(s).filter(n => !/^\p{Lu}\p{Ll}+$/u.test(n) && /\p{Ll}/u.test(n)); } catch { return []; } };
// a brush over bold title on one word: that word and the words after it up to one that says something ("aigent-os is their operating"), else a phrase
const STACKED = /^titleStyle:(italic-over|slash)$/;
function pair(said, word) { const w = say2(said).split(' '), k = w.findIndex(x => x.toLowerCase() === String(word).toLowerCase()), j = k < 0 ? -1 : w.findIndex((x, i) => i > k && i <= k + 3 && !SS.words.SMALL.has(SS.words.norm(x))); return j > k ? w.slice(k, j + 1).join(' ') : phrase(said); }
// the hero words when they stand together in the line, as they are said
const heroSay = b => { const h = (b.sense || {}).hero || [], w = say2(b.said).split(' '), k = w.findIndex(x => x.toLowerCase() === say2(h[0] || '').toLowerCase()); return h.length && k >= 0 && h.every((x, j) => (w[k + j] || '').toLowerCase() === say2(x).toLowerCase()) ? w.slice(k, k + h.length).join(' ') : null; };
// a title on a line keeps the line's hero as its big word, a list line is the stacked list, words round the head have company (kit/script-sense guard, lap1:
// the agent moved the gold off the name, a list got one big word, small words floated round the head). The fires change where they are; what changed is
// said back to the agent (changed) and in the plan's own words (notes)
function senseGuard(b) {
  const tf = (b.fires || []).filter(f => isTitle(f.id)); if (!b.sense || !tf.length) return [];
  const says = [...new Set(tf.map(f => f.say))], g = SS.guard(says.map(say => { const fs = tf.filter(f => f.say === say); return { ...Object.assign({}, ...fs.map(f => f.fields || {})), say, effect: fs.map(f => f.id) }; }), [{ said: b.said, class: b.sense.class, hero: b.sense.hero, kind: b.sense.kind }]);
  const mine = k => g.titles[k].effect.map(id => { const fs = tf.filter(f => f.say === says[k]), { say, effect, ...fields } = g.titles[k]; return { ...(fs.find(f => f.id === id) || fs[0]), id, say, fields }; });
  b.fires = b.fires.flatMap(f => (!tf.includes(f) ? [f] : f === tf.find(x => x.say === f.say) ? mine(says.indexOf(f.say)) : []));
  if (g.notes.length) b.notes = [...new Set([...(b.notes || []), ...g.notes])]; return g.notes.map(x => `beat ${b.n}: ${x}`);
}
const WORD = { hook: 'opening', claim: 'bold line', proof: 'line that proves it', number: 'number', name: 'name', list: 'list', reveal: 'turn in the story', objection: '"but" line', story: 'story line', cta: 'closing ask', transition: 'change of part' };

// A cluster occupies the writing space on a beat. Keep picture transitions and other non-writing effects.
const FILLS = /^titleBuild:(pile|ring|card|cluster|arc)$/;
export function tidy(beats) {
  const gone = []; for (const b of beats) if (b.fires.some(f => FILLS.test(f.id))) b.fires = b.fires.filter(f => isTitle(f.id) || !writes(f.id) || (gone.push({ beat: b.n, id: f.id }), false));
  return gone;
}

// ---------- the agent's version, checked ----------
const MUST = ['hook', 'proof', 'number', 'cta'];
export function check(plan, s, few = CLUSTERS.short(plan.beats, s)) {
  const errs = [], { items } = shelf(s);
  for (const b of plan.beats) {
    const at = `beat ${b.n}`, words = say2(b.said).split(' ').map((w, i) => ({ start: i, end: i + 1, word: w }));
    for (const f of b.fires) {
      const it = items.get(f.id); if (!it) { errs.push(`${at}: ${f.id} is not something you can put on a line (studio_effect_catalog has the ids)`); continue; }
      if (!WE.find(words, f.say)) errs.push(`${at}: "${f.say}" is not said in "${b.said}"`); if (!String(f.why || '').trim()) errs.push(`${at}: say why ${f.id} fires there`);
      if (LOGO.test(f.id) && !(f.fields || {}).icon) { const mk = LG.logoFor(s.job, named(f.say) || f.say, C.brandFiles(s)); if (mk.icon) { f.fields = { ...(f.fields || {}), icon: mk.icon }; if (mk.standIn) f.why = mk.why; } else errs.push(`${at}: there is no real logo of "${named(f.say) || f.say}" yet, and a name label without one draws its first letter, not the logo. Call fetch_logo first, or tell them plainly you could not get it`); }
    }
    const need = b.moments.filter(m => MUST.includes(m)); if (need.length && !b.plain && !b.fires.some(f => ((items.get(f.id) || { use: {} }).use.moments || []).some(m => b.moments.includes(m)) || ((b.sense || {}).fires || []).includes(f.id) /* the line's own treatment fits it: a list as the hook */)) errs.push(`${at} is the ${need.join(' and ')}: nothing on it fits that. Choose something whose moments include it, or say plain: why it stays plain`);
  }
  return [...errs, ...(few ? [few] : []), ...WE.validate(editsOf(plan)).errs];
}
// the plan as word edits: each marked "plan"
export function editsOf(plan) {
  const out = WE.EMPTY();
  const preceding = [];
  for (const b of plan.beats) {
    const title = {}; // title things on the same words are one title
    for (const f of b.fires) {
      let nth = f.nth || 1;
      if (!f.nth) while (WE.find(preceding, f.say, nth)) nth++;
      const k = kindOf(f.id), base = { say: f.say, ...(nth > 1 ? { nth } : {}), plan: true }, sec = f.seconds ? { seconds: f.seconds } : {};
      if (k === 'learned') { const L = MEM.learnedBy(f.id); if (L) { const e = MEM.editsOf(L, { ...f, ...(f.fields || {}) }); for (const x of WE.KINDS) out[x].push(...(e[x] || []).map(y => ({ ...y, plan: true }))); } continue; }
      if (isTitle(f.id)) { const key = JSON.stringify([f.say,nth]), t = title[key] || (title[key] = { ...base, effect: [], ...sec, ...(f.fields || {}) }); Object.assign(t, f.fields || {},sec); if (!t.effect.includes(f.id)) t.effect.push(f.id); }
      else if (k === 'graphic') out.graphics.push({ ...base, graphic: nameOf(f.id), ...(f.fields ? { fields: f.fields } : {}), ...sec });
      else if (k === 'effect') out.effects.push({ ...base, effect: nameOf(f.id), ...(f.fields ? { fields: f.fields } : {}), ...sec });
      else if (k === 'transition') out.cuts.push({ ...base, transition: nameOf(f.id), ...f.fields, ...sec });
      else if (k === 'sfx') out.sounds.push({ ...base, id: nameOf(f.id) });
    }
    out.sounds.push(...Sounds.timedPlacements(b));
    out.titles.push(...Object.values(title));
    preceding.push(...String(b.said).split(' ').map((word,i) => ({word,start:i,end:i+1})));
  }
  return out;
}

// ---------- in plain words ----------
export function sayPlan(plan, s, changes = []) {
  const { items } = shelf(s), L = [];
  if (plan.whole) L.push(plan.whole); if (plan.fonts) L.push(`Titles in ${plan.fonts.fonts}. ${plan.fonts.why}`); if (L.length) L.push('');
  plan.beats.forEach((b, i) => {
    L.push(...(b.notes || []).filter(note => note.startsWith('I could not get the real ')));
    if (b.plain && !b.broll) return;
    const what = b.fires.map(f => { const it = items.get(f.id); return it ? plainWhat(it.learned ? it.what.replace(/^[^:]+: /, '') : it.what) : null; }).filter(Boolean), why = b.fires.find(f => f.why);
    L.push(`${b.sense ? b.sense.label : cap(WORD[b.moments[0]])}, ${clock(b.start)}, "${say2(b.said).split(' ').slice(0, 9).join(' ')}": ${[...what, ...(b.broll ? [`pictures of ${b.broll}`] : [])].join('; then ')}.${why ? ` Why: ${why.why.replace(/\.$/, '')}.` : ''}`);
  });
  const plain = plan.beats.filter(b => b.plain && !b.broll).length; if (plain) L.push(C.copiesLook(s) ? 'Every other line has captions only, in the style you are copying: no title that is not in this plan comes up.' : `${plain === 1 ? 'One line stays' : `${plain} lines stay`} just you, so the rest stands out.`);
  if (plan.missing.length) L.push('', `Your references also do this, and I can't yet: ${plan.missing.map(m => m.description).join('; ')}.`);
  if (changes.length) L.push('', ...changes);
  L.push('', 'Anything you want different?');
  return L.join('\n');
}
const cap = t => t.replace(/^"?./, c => c.toUpperCase());
const keyOf = beats => createHash('sha1').update(beats.map(b => say2(b.said).toLowerCase()).join('|')).digest('hex').slice(0, 12);

// ---------- the one call behind the tool ----------
// beats: the script as it is now (server.mjs beatsNow). o.beats: the agent's own choices per beat number, o.whole: one line
// on the look, o.message: the person's yes
export async function prepareLogos(s, beats, o = {}, fetch = fetchLogo) {
  if (BF.off() || (o.books && !o.beats) || (o.message !== undefined && !o.beats && !o.books && o.whole === undefined)) return;
  const names = beats.flatMap(b => [...MARKS.mentioned(b.said), ...logosToFetch(String(b.said).split(/\s+/).map(w => [0, 0, w])).filter(n => !MARKS.mentioned(n).length)]);
  await BF.fetchNamed(s, names, { fetch });
}
export function plan(s, beats, o = {}, saveSession = true) {
  if (!s.job) throw bad('name the job first'); if (!beats.length) throw bad('There are no words yet: add a take and wait until it is transcribed.', 409);
  if (!gated()) {
    const saved = NOTES.read(s.job).plan;
    if (o.suggest) return {suggestions:suggest(s,beats).beats};
    if (!o.beats && o.whole === undefined && !o.books && !o.skills) return { lines: beats, plan: saved, next: 'For every beat and choice include skill, source (reference id@time or library effect id) and why. An empty fires list keeps a line plain.' };
    const P = author(beats, saved, o, editsOf);
    P.books = o.books || saved?.books;
    const sameEdits = saved?.authored && JSON.stringify(editsOf(saved)) === JSON.stringify(editsOf(P));
    P.drawAt = sameEdits ? (saved.drawAt ?? saved.at) : P.at;
    P.put = sameEdits ? saved.put : apply(s.job, P); if (sameEdits && saved.soundsIn) P.soundsIn = true;
    NOTES.setPlan(s.job, P);
    // the lines come back with every answer, so a loop that rebuilds its decisions from the reply keeps them after the first round
    return { lines: beats, plan: P, next: 'Draft the storyboard and review its stills with the person.' };
  }
  let eyes;
  try { eyes = planEyes(join(C.ROOT, 'jobs', s.job), s, beats); }
  catch (e) { eyes = { eyeRefs: [], eyeNote: 'the trained eye was not loaded: ' + e.message }; }
  const result = makePlan(s,beats,o,eyes.eyeRefs,saveSession);
  const bookRules = result.bookRules ?? GateRules.load();
  const moves = (result.plan?.beats || []).flatMap(b => (b.fires || []).filter(f => fxOf(f.id)?.camera)
    .map(f => ({beat:b.n, on:f.say, move:nameOf(f.id)})));
  const previous = s.drafted && savedPreviews(join(C.ROOT,'jobs',s.job,'build'))?.cameraStrips || [];
  const review = moves.length || previous.length ? {cameraReview:{moves, previousDraft:previous.map(s => ({file:s.file,label:s.label,times:s.times,findings:reviewRows([s]).filter(r => !r.ok)})),
    next:'Inspect the available strips before the next draft. Read the new camera strips in get_storyboard_previews before showing it.'}} : {};
  return {...review,bookRules, missingDecisions:result.missingDecisions ?? GateRules.inspect(NOTES.read(s.job).plan,[],bookRules), ...result, ...eyes};
}
function makePlan(s, beats, o, studies, saveSession) {
  const saved = NOTES.read(s.job).plan;
    if (o.suggest) return {suggestions:suggest(s,beats).beats};
  // A decision-only correction must preserve the signed edit, including the fires on every word.
  if (o.books && saved && !o.beats && o.whole === undefined) {
    const next = {...saved,at:Date.now(),ok:null,timeline:BookTimeline.locations(join(C.ROOT,'jobs',s.job),saved.beats)};
    const rubric = Books.compose(next,s,studies?.[0],o.books,saved.books);
    if (o.message !== undefined) C.personSaid(s,o.message,saved.at,'this plan');
    NOTES.setPlan(s.job,next);
    return {...rubric,plan:{beats:next.beats,books:next.books},tellThem:next.say,
      ...(o.message !== undefined ? agree(s,next,o.message,saved.at) : {})};
  }
  // their yes alone; with a change it is a yes to that change (lap4a: "yes drop the big name" sent with the drop lost the drop), checked before anything is saved
  if (o.message !== undefined) { if (!o.beats && !o.books && o.whole === undefined) return agree(s, saved, o.message); if (!saved) throw bad('there is no plan yet'); C.personSaid(s, o.message, saved.at, 'this plan'); }
  // a change to some beats is made on the plan there is, so the others stay as they were agreed
  // the agent's own reading (class, hero): what it sends now over what it sent for the plan there is, so a reading sent after the first plan is not lost
  const key = keyOf(beats), on = (o.beats || o.books) && saved && saved.for === key ? saved : null, read = { classes: {}, heroes: {} };
  for (const b of on ? on.beats : []) { const x = b.sense || {}; if (x.how === 'the agent read it so') read.classes[b.n] = x.class; if (x.kind === 'agent') read.heroes[b.n] = x.hero; }
  for (const c of o.beats || []) { if (c.class !== undefined) { if (!SS.classes.includes(c.class)) throw bad(`beat ${c.n}: class "${c.class}" is none of ${SS.classes.join(', ')}`); read.classes[+c.n] = c.class; } if (c.hero !== undefined) read.heroes[+c.n] = [].concat(c.hero).flatMap(h => String(h).split(/\s+/)).filter(Boolean); } // "ask it" is two words
  const base = suggest(s, beats, { ...read, studies }), P = { at: Date.now(), for: key, whole: o.whole || (on && on.whole) || wholeOf(s), beats: on ? on.beats : base.beats };
  const { items } = shelf(s), moved = !on && C.copiesStyle(s.reference) ? [...MOTION.carry(P.beats, base.refs, id => (items.get(id) ? items.get(id).use.moments : null), phrase), ...CLUSTERS.carry(P.beats, s)] : [];
  const pile = CLUSTERS.coverage(s); if (!on && pile) require('../pile-coverage.cjs').plan(P.beats, pile.maxWords);
  for (const c of o.beats || []) { const b = P.beats.find(x => x.n === +c.n); if (!b) throw bad(`no beat ${c.n}`);
    const nb = on && (c.class !== undefined || c.hero !== undefined) && base.beats.find(x => x.n === b.n); if (nb) { b.sense = nb.sense; if (c.fires === undefined && c.plain === undefined) { b.fires = nb.fires; if (nb.plain) b.plain = nb.plain; else delete b.plain; } } // a new reading of a line brings its treatment
    for (const k of ['fires', 'broll', 'plain']) if (c[k] !== undefined) b[k] = c[k]; if (c.fires && c.fires.length) delete b.plain; else if (c.plain && c.fires === undefined) b.fires = []; b.fires = b.fires || []; } // plain is plain: its titles go too
  const gone = tidy(P.beats);
  const changed = P.beats.flatMap(senseGuard); // what each line is doing wins over a title put on it (kit/script-sense guard, lap1)
  SS.claims(P.beats); // words on screen that claim what the person never said: a warning on the beat (kit/script-sense pitch.cjs), nothing changed
  // the fonts of the titles: the reel's, the person's, or a pair that fits what is said (kit/font-pairs.mjs)
  const was = s.fontPair; P.fonts = FMT.fit(s, beats.map(b => b.said).join(' '), (studies || []).flatMap(card => card.fonts?.pair || [])); if (saveSession && s.fontPair !== was) C.save(s); if (P.fonts) P.fonts = { pair: P.fonts.id, fonts: P.fonts.fonts, roles: { ...P.fonts.roles, ...s.fontRoles }, why: P.fonts.why };
  P.missing = base.refs.flatMap(r => r.effects.filter(e => e.status === 'missing').map(e => ({ ref: r.ref, id: e.id, description: e.description, detail: e.missing_detail })));
  const short = CLUSTERS.short(P.beats, s);
  const errs = check(P, s, o.beats ? short : null); if (errs.length) throw bad('The plan was not saved: ' + errs.join('; ') + '.');
  // the references' own effects it uses: what its lines fire, and the lead reference's fonts, grade and captions (kit/studio/plan-use.mjs; lap5d)
  P.use = PU.useOf(base.refs, new Set(P.beats.flatMap(b => b.fires.map(f => f.id))), { plain: PU.plainCuts(s) });
  P.put = apply(s.job,P);
  P.timeline = BookTimeline.locations(join(C.ROOT,'jobs',s.job),P.beats);
  const rubric = Books.compose(P, s, studies?.[0], o.books, o.books && !o.beats && on ? on.books : null);
  P.say = sayPlan(P, s, changed); NOTES.setPlan(s.job, P); CLUSTERS.save(s, P.beats);
  const yes = o.message !== undefined ? agree(s, P, o.message, saved.at) : {}; // saved as it is now, before the to-do below rides on it
  const want = [...new Set(P.beats.flatMap(b => b.moments))], lessons = MEM.list('lessons').slice(0, 12).map(e => e.title);
  if (P.beats[0]) P.beats[0] = { ...P.beats[0], tools: [...FMT.toDo(s), ...(P.beats[0].tools || [])] }; // the fonts of their reels come first
  const toDo = P.beats.flatMap(b => (b.tools || []).map(x => ({ beat: b.n, ...x }))).filter((x, i, l) => l.findIndex(y => y.tool === x.tool && y.for === x.for) === i);
  const warnings = warnsOf(P.beats);
  if (short) warnings.push({rule:'reference clusters', why:short, fix:'Choose which occupied lines can carry clusters.'});
  return { ...rubric, plan: { beats: P.beats, books: P.books }, tellThem: P.say, ...(changed.length ? { changed } : {}), ...(moved.length ? { carried: moved.map(m => `${m.id} on beat ${m.beat}: their reference does this, so the plan has it once. To leave it out, the person unpicks it (studio_effect_pick)`) } : {}), ...(gone.length ? { leftOut: gone.map(g => `${g.id} on beat ${g.beat}: the title there fills the room round the person, so nothing else writes words on that line`) } : {}), ...(P.fonts ? { fonts: P.fonts } : {}), ...(warnings.length ? { warnings } : {}), ...(toDo.length ? { toDo } : {}), read: ['skills/aigent-studio/topics/font-pairing.md', 'skills/aigent-studio/topics/script-sense.md', ...(toDo.length ? [...new Set(P.beats.map(b => b.type).filter(Boolean))].map(t => `skills/aigent-studio/beats/${t}.md`) : [])], ...(P.missing.length ? { canYouBuild: P.missing } : {}), ...(lessons.length ? { lessons } : {}), put: P.put,
    others: Object.fromEntries(want.map(m => [m, ['learned', 'title', 'graphic', 'effect', 'transition'].flatMap(k => [...shelf(s).items.values()].filter(x => x.use.moments.includes(m) && kindOf(x.id).startsWith(k)).slice(0, 5).map(x => x.id))])),
    next: 'Fill missingDecisions with books and revise each measured bookFinding before approval. Read the lessons. Do what toDo lists, without asking. Each beat has sense: what the line is doing, its hero words and why; read the script yourself with topics/script-sense.md and send your own class and hero per beat where you read it better. Change what you know better (beats), then show tellThem to the person in your own words, with no tool or effect names, keeping for each line what it is doing, its big word and why (lap1 showed none), and wait. changed lists the titles Studio changed to keep what their line does: do not move them back. warnings lists what the Cashvertising and Made to Stick rules (video-ai-skills/cashvertising, video-ai-skills/made-to-stick) found in the hook, the ask and the words on screen: fix what Studio draws and ask for the needed line when a spoken rule still fails; never change what they said. Their yes: call this again with message. A pushback: note it, save the lesson, plan again.', ...yes };
}
// the warnings on the beats (kit/script-sense: the hook, the ask, claims on screen), never a reason to refuse the plan
const warnsOf = beats => beats.flatMap(b => ((b.sense || {}).rules || []).filter(r => r.result === 'warning').map(r => ({ beat: b.n, rule: r.rule, why: r.why, fix: r.fix })));
// what the whole video looks like, in one line
function wholeOf(s) {
  const r = s.reference || {}, style = MEM.list('styles').find(x => MEM.alike(`${x.title} ${x.when} ${x.tags.join(' ')}`, s.point || '') >= 0.5);
  if (C.copiesStyle(r)) return 'The references guide the cuts, how the words enter, and which titles go behind your head.';
  return style ? `I would use your saved style "${style.title}".` : '';
}
// the plan's edits on the words: they take the place of the last plan's. What the agent or the person set apart from a plan stays (the density, the
// phrases kept together in one caption), and so does a locked card, and what a plan has no word for: that a graphic holds its last frame, and its layer
function apply(job, P) {
  const dir = join(C.ROOT, 'jobs', job), old = WE.read(dir) || WE.EMPTY(), mine = editsOf(P); mkdirSync(dir, { recursive: true });
  const same = (a, b) => a.graphic === b.graphic && (a.nth || 1) === (b.nth || 1) && a.say.trim().toLowerCase() === b.say.trim().toLowerCase();
  mine.graphics = mine.graphics.map(e => { const { hold, layer } = old.graphics.find(o => o.plan && same(o, e)) || {}; return { ...e, ...(hold != null ? { hold } : {}), ...(layer && !(e.fields || {}).layer ? { layer } : {}) }; });
  let words = []; try { words = SP.timeline(JSON.parse(readFileSync(join(dir, 'build', 'cut.json'), 'utf8')).segs, join(dir, 'build')); } catch {}
  const locked = e => { const w = e.at != null ? {start:e.at, end:e.at+1/24} : words.length ? WE.find(words, e.say, e.nth || 1) : null; return !!(w && PINS.lockedIn(dir, w.start, w.end).length); }, next = { ...WE.EMPTY(), ...(old.density ? { density: old.density } : {}), ...(old.together ? { together: old.together } : {}) }; let n = 0;
  for (const k of WE.KINDS) { const keep = old[k].filter(e => !e.plan || locked(e)), add = mine[k].filter(e => !locked(e)); next[k] = WE.merge({ ...WE.EMPTY(), [k]: add }, { ...WE.EMPTY(), [k]: keep })[k]; n += add.length; }
  P.soundsIn = true; // its timed sounds are word edits now: one taken out there stays out (kit/word-edits.cjs applyToBuild)
  WE.write(dir, next); return `${n} put on their words; the next draft shows them`;
}
// the person said yes: the references' effects count as chosen with that message, and the notes keep it
function agree(s, P, message, since = P && P.at) {
  if (!P) throw bad('there is no plan yet'); const m = C.personSaid(s, message, since, 'this plan');
  // what they picked from the references holds; the plan only says where it goes
  if (!RFX.pickOf(s) && (P.use.length || C.copiesStyle(s.reference))) { const r = C.applyPatch(s, { reference: { effects: { use: P.use }, message: m.id }, from: 'agent' }); if (r.errs.length) throw bad(r.errs.join('; ')); C.save(s); }
  NOTES.setPlan(s.job, { ...P, ok: m.id }); NOTES.add(s.job, { kind: 'signoff', text: 'The plan is fine', message: m.id }, { chat: s.chat });
  return { agreed: m.id, effects: P.use, warnings: RFX.warnings(s), next: 'studio_run draft' };
}
// why a draft the agent starts has to wait: no plan for what is said now, or null
export function waiting(s, beats) {
  if (!beats.length) return null; // nobody talks in it: there is nothing to plan on
  const P = s.job && NOTES.read(s.job).plan; if (P && (P.for === keyOf(beats) || existsSync(join(C.ROOT, 'jobs', s.job, 'build', 'cut.json')))) return null;
  return 'Waiting for the plan: before a draft, call studio_plan_video, change what you know better, and tell the person in plain words what happens on each part of their video and why.';
}

// The page may draft without a chat turn. Preserve a reviewed plan for the same lines.
export function automatic(s, beats) {
  if (!s.job) return;
  const saved = NOTES.read(s.job).plan;
  if (beats.length && saved?.for !== keyOf(beats)) return plan(s, beats);
  if (!beats.length && !saved) {
    const p = {at:Date.now(), beats:[], for:keyOf([])};
    Books.compose(p,s); NOTES.setPlan(s.job,p);
  }
}
