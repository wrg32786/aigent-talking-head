// The names in a video as the person writes them: from their messages ("words I use: aigent-os, Mike"), their word list (Words and brands) and the fixes of the
// transcript. They are kept in jobs/<job>/names.json, and every draft and render writes them letter for letter (kit/names.cjs). One that was learned wrongly can be
// taken back (change, the agent's studio_names): it stays out, wherever it was learned, until the person writes it again or it is added.
// In: the session
// Out: the names, names.json before a draft or a render, and the agent's tool to read them, take one back or add one
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import { ROOT, load } from './core.mjs';
import * as MEDIA from './media.mjs';
import * as TXR from './tx-review.mjs';
const N = createRequire(import.meta.url)('../names.cjs'), R = createRequire(import.meta.url)('../rules.cjs'), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

const letters = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), own = w => /\p{L}/u.test(w) && (/\p{Ll}\p{Lu}|\p{Lu}\p{Lu}\p{Ll}/u.test(w) || /[\p{L}\p{N}][-.][\p{L}\p{N}]/u.test(w)); // letters of its own: AIgent, ChatGPT, aigent-os, claude.ai
const SMALL = new Set('a an and are as at be but by for from he her his i if in is it its my no not of on or our she so that the their there they this to up us was we what when who will with you your'.split(' '));
const tidy = w => String(w).trim().replace(/^["'“‘(]+|["'”’).,;:!?]+$/g, '').trim();
// what people talk about when they look at a video: "the title is all caps" and "everything is written twice" name nothing
const THING = new Set('title titles text texts caption captions subtitle subtitles word words name names font fonts logo line lines letter letters headline card cards video reel hook sentence part bit rest thing stuff everything nothing something anything all one first second third last'.split(' '));
// words people stress in a message ("the music is TOO loud", "make the hook BIG"): said in the take, such a word would stand in capitals all through the video
// shortcut: a list of the usual ones, not every word; upgrade to a word-frequency list if the kit ever has one
const STRESS = new Set('really very so too super way much more most less least only just even still also never ever always any every each both now today asap please pls plz stop wait yes yeah yep nope ok okay sure must should need want love like hate big bigger biggest small smaller tiny huge large long longer short shorter loud louder quiet quieter fast faster slow slower bright brighter dark darker bold bolder good better best bad worse worst great nice cool awesome amazing perfect wrong right same different new old next again here there these those them me you him one two three don can won do does did make keep take put use add remove cut move change fix lot lots totally actually literally definitely seriously exactly'.split(' '));

// what one message of theirs says about names: a list after "words I use:", "X is always lowercase", "it is called X"
// shown: the words the titles of the draft show (titlesOf), in small letters
export function fromText(text, o = {}) {
  const T = String(text || ''), out = [], add = (w, any) => { const n = tidy(w); if (n && (any || /\p{Lu}/u.test(n) || own(n)) && n.length <= 60 && n.split(/\s+/).length <= 6 && !/^https?:|^www\./i.test(n)) out.push(n); }; // a plain word in small letters is only a word
  for (const m of T.matchAll(/\b(?:words?|names?|terms?|brands?|products?|spellings?)\b[^:.!?\n]{0,40}:\s*([^\n]+)/gi)) { const l = m[1].split(/[.!?;](?=\s|$)/)[0].split(/\s*,\s*/); const last = l.pop(); for (const w of [...l, ...(l.length ? last.replace(/^and\s+/i, '').split(/\s+and\s+/i) : [last])]) add(w); }
  for (const m of T.matchAll(/([^\s,;:!?"“”]+)["”]?\s+is\s+(?:always\s+|just\s+)?(?:all\s+)?(?:lower ?case|upper ?case|caps|written|spelled|spelt|one word)\b/gi)) if (!SMALL.has(m[1].toLowerCase()) && !THING.has(tidy(m[1]).toLowerCase())) add(m[1], true);
  for (const m of T.matchAll(/\b(?:spelled|spelt|spell it|written|called|named)\s+(?:as\s+|like\s+)?(["“])?([^\s,;:!?"”]+)/gi)) if (m[1] || own(tidy(m[2])) || /^\p{Lu}\p{Ll}/u.test(m[2])) add(m[2]);
  // a word in capitals where the rest is in small letters ("end on Comment FREEDOM") keeps them, in the transcript and on screen. A message in capitals shouts: it names nothing. A word on a dash (AIGENT-OS) is how a name should not look
  // A message whose words are mostly in capitals shouts (its ask word aside: "DM me GUIDE" is no shout), and a word they stress (STRESS) names nothing, but for the word
  // they ask people to comment (kit/rules.cjs ctaWord: Comment FREEDOM, also Comment YES)
  const shown = (o && o.shown) || new Set(), ws = T.split(/\s+/).filter(w => /\p{L}/u.test(w)), k = R.ctaWord(ws), ask = k >= 0 ? tidy(ws[k]) : null, loud = ws.filter((w, i) => i !== k && !/\p{Ll}/u.test(w) && (w.match(/\p{Lu}/gu) || []).length > 1).length;
  if (loud * 2 <= ws.length - (k >= 0 ? 1 : 0)) for (const [w] of T.matchAll(/(?<![\p{L}\p{N}@#/.\p{Pd}])\p{Lu}{2,}(?![\p{L}\p{N}\p{Pd}])/gu)) { const l = w.toLowerCase(); if (!out.includes(w) && (w === ask || (!SMALL.has(l) && !THING.has(l) && !STRESS.has(l) && !shown.has(l)))) add(w); } // a title the draft shows in capitals, quoted (lap4d: "keep AWAY as is"), names nothing: else every caption says AWAY
  return out;
}
// the fixes of a transcript: a spelling of its own, or one the person has in their messages too. A comma, a time or an ordinary word is no name
export function fromFixes(changes, theirs = '') {
  return (changes || []).filter(c => !c.whole).map(c => [tidy(c.to), tidy(c.from)]).filter(([to, from]) => to && to !== from && to.split(/\s+/).length <= 6 && !SMALL.has(to.toLowerCase()) && (/\s/.test(to) ? theirs.includes(to) : own(to) || (/\p{Lu}/u.test(to) && theirs.includes(to)))).map(x => x[0]);
}
const fileOf = s => join(ROOT, 'jobs', s.job, 'names.json');
const titlesOf = s => { try { return new Set(R.readCaptions(join(ROOT, 'jobs', s.job, 'build', 'captions.js')).flips.filter(f => f.mode === 7).flatMap(f => String(f.text || '').split(/[\s|]+/)).map(letters)); } catch { return new Set(); } };
export function of(s) {
  const shown = s.job ? titlesOf(s) : new Set(), mine = (s.chat || []).filter(m => m.role === 'user'), theirs = mine.map(m => String(m.text || '')), was = (s.job && read(fileOf(s))) || {}, gone = was.removed || {};
  // removed: { letters: the newest message there was when it was taken back }. Only a later message of theirs brings it back
  const out = n => Object.hasOwn(gone, letters(n)), back = (m, n) => !out(n) || m.id > gone[letters(n)];
  const fixes = (s.footage || []).flatMap(f => { try { return (TXR.read(MEDIA.txFile(f)) || {}).changes || []; } catch { return []; } }), all = [...[...(was.names || []), ...(s.glossary || []).map(e => e.say).filter(w => /\p{Lu}/u.test(w) || own(w)), ...fromFixes(fixes, theirs.join('\n'))].filter(n => !out(n)), ...mine.flatMap(m => fromText(m.text, { shown }).filter(n => back(m, n)))];
  return N.list([...new Map(all.map(n => [letters(n), n])).values()]); // written in two ways: the last one counts, and what they type in the chat goes over the rest
}
const write = (s, names, removed) => { mkdirSync(join(ROOT, 'jobs', s.job), { recursive: true }); writeFileSync(fileOf(s), JSON.stringify({ version: 1, names, ...(removed && Object.keys(removed).length ? { removed } : {}) }, null, 1) + '\n'); };
// the words of a take with every name as they write it (FREEDOM, not freedom): what get_transcript shows and what a draft is made from. A case of their own needs no new sign-off
export const cased = (s, words) => N.cased(words, of(s));
export function casedView(s, v) { if (!v || !Array.isArray(v.words)) return v; const words = cased(s, v.words); return { ...v, words, text: words.map(w => w[2]).join(' ').replace(/\s+/g, ' ').trim() }; }
// before a draft and a render
export function save(s) { const names = of(s), was = read(fileOf(s)) || {}; if (!names.length || JSON.stringify(names) === JSON.stringify(was.names)) return names; write(s, names, was.removed); return names; }
// a name that was learned wrongly is taken back (remove), or one that was not found is given (add). Returns the names as they are now
export function change(s, { remove, add } = {}) {
  if (!s.job) throw new Error('no video is open yet'); const gone = { ...(read(fileOf(s)) || {}).removed }; let names = of(s);
  if (remove != null) { const k = letters(remove); if (!k || !names.some(n => letters(n) === k)) throw new Error(`"${remove}" is not a name of this video. Its names: ${names.join(', ') || 'none'}`); gone[k] = Math.max(0, ...(s.chat || []).map(m => +m.id || 0)); names = names.filter(n => letters(n) !== k); }
  if (add != null) { const n = tidy(add), k = letters(n); if (!k || n.length > 60) throw new Error('add: the name as they write it, 60 letters at most'); delete gone[k]; names = [...names.filter(x => letters(x) !== k), n]; }
  write(s, N.list(names), gone); return of(s);
}
// the agent's tool for it (kit/mcp.mjs spreads it into its list)
export const tools = () => [{ name: 'studio_names', description: 'The names of this video. Studio writes each one on screen letter for letter, the way the person writes it, also where a style sets everything else in capitals. It learns them from what they wrote in the chat, their word list and the fixes of the transcript. With nothing: the list. remove: one that was learned wrongly, such as an ordinary word that now keeps its small letters in every title. It stays out, wherever it was learned, until they write it again or you add it. add: a name they use that is not in the list, as they write it. After a change, draft again: captions and titles are written anew.',
  inputSchema: { type: 'object', properties: { remove: { type: 'string', description: 'one name from the list' }, add: { type: 'string', description: 'the name, letter for letter' } }, additionalProperties: false },
  direct: a => { const s = load(), edit = a.remove != null || a.add != null; if (edit && s.task && s.task.status === 'running') throw new Error('wait for the draft or render to finish first'); return edit ? { names: change(s, a), next: 'Draft again: captions and titles are written anew.' } : { names: of(s) }; } }];
