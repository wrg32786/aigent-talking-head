// The names in a video as the person writes them: from their messages ("words I use: aigent-os, Mike"), their word list (Words and brands) and the fixes of the
// transcript. They are kept in jobs/<job>/names.json, and every draft and render writes them letter for letter (kit/names.cjs).
// In: the session
// Out: the names, and names.json before a draft or a render
import { mkdirSync, readFileSync, writeFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import { ROOT } from './core.mjs';
import * as MEDIA from './media.mjs';
import * as TXR from './tx-review.mjs';
const N = createRequire(import.meta.url)('../names.cjs'), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

const letters = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''), own = w => /\p{L}/u.test(w) && (/\p{Ll}\p{Lu}|\p{Lu}\p{Lu}\p{Ll}/u.test(w) || /[\p{L}\p{N}][-.][\p{L}\p{N}]/u.test(w)); // letters of its own: AIgent, ChatGPT, aigent-os, claude.ai
const SMALL = new Set('a an and are as at be but by for from he her his i if in is it its my no not of on or our she so that the their there they this to up us was we what when who will with you your'.split(' '));
const tidy = w => String(w).trim().replace(/^["'“‘(]+|["'”’).,;:!?]+$/g, '').trim();
// what people talk about when they look at a video: "the title is all caps" and "everything is written twice" name nothing
const THING = new Set('title titles text texts caption captions subtitle subtitles word words name names font fonts logo line lines letter letters headline card cards video reel hook sentence part bit rest thing stuff everything nothing something anything all one first second third last'.split(' '));

// what one message of theirs says about names: a list after "words I use:", "X is always lowercase", "it is called X"
export function fromText(text) {
  const T = String(text || ''), out = [], add = (w, any) => { const n = tidy(w); if (n && (any || /\p{Lu}/u.test(n) || own(n)) && n.length <= 60 && n.split(/\s+/).length <= 6 && !/^https?:|^www\./i.test(n)) out.push(n); }; // a plain word in small letters is only a word
  for (const m of T.matchAll(/\b(?:words?|names?|terms?|brands?|products?|spellings?)\b[^:.!?\n]{0,40}:\s*([^\n]+)/gi)) { const l = m[1].split(/[.!?;](?=\s|$)/)[0].split(/\s*,\s*/); const last = l.pop(); for (const w of [...l, ...(l.length ? last.replace(/^and\s+/i, '').split(/\s+and\s+/i) : [last])]) add(w); }
  for (const m of T.matchAll(/([^\s,;:!?"“”]+)["”]?\s+is\s+(?:always\s+|just\s+)?(?:all\s+)?(?:lower ?case|upper ?case|caps|written|spelled|spelt|one word)\b/gi)) if (!SMALL.has(m[1].toLowerCase()) && !THING.has(tidy(m[1]).toLowerCase())) add(m[1], true);
  for (const m of T.matchAll(/\b(?:spelled|spelt|spell it|written|called|named)\s+(?:as\s+|like\s+)?(["“])?([^\s,;:!?"”]+)/gi)) if (m[1] || own(tidy(m[2])) || /^\p{Lu}\p{Ll}/u.test(m[2])) add(m[2]);
  return out;
}
// the fixes of a transcript: a spelling of its own, or one the person has in their messages too. A comma, a time or an ordinary word is no name
export function fromFixes(changes, theirs = '') {
  return (changes || []).filter(c => !c.whole).map(c => [tidy(c.to), tidy(c.from)]).filter(([to, from]) => to && to !== from && to.split(/\s+/).length <= 6 && !SMALL.has(to.toLowerCase()) && (/\s/.test(to) ? theirs.includes(to) : own(to) || (/\p{Lu}/u.test(to) && theirs.includes(to)))).map(x => x[0]);
}
export function of(s) {
  const theirs = (s.chat || []).filter(m => m.role === 'user').map(m => String(m.text || '')), was = s.job && read(join(ROOT, 'jobs', s.job, 'names.json'));
  const fixes = (s.footage || []).flatMap(f => { try { return (TXR.read(MEDIA.txFile(f)) || {}).changes || []; } catch { return []; } }), all = [...((was || {}).names || []), ...(s.glossary || []).map(e => e.say).filter(w => /\p{Lu}/u.test(w) || own(w)), ...fromFixes(fixes, theirs.join('\n')), ...theirs.flatMap(fromText)];
  return N.list([...new Map(all.map(n => [letters(n), n])).values()]); // written in two ways: the last one counts, and what they type in the chat goes over the rest
}
// before a draft and a render
export function save(s) { const names = of(s), f = join(ROOT, 'jobs', s.job, 'names.json'); if (!names.length || JSON.stringify(names) === JSON.stringify((read(f) || {}).names)) return names; mkdirSync(join(ROOT, 'jobs', s.job), { recursive: true }); writeFileSync(f, JSON.stringify({ version: 1, names }, null, 1) + '\n'); return names; }
