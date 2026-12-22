// What three of the new Studio page's drawers show, as plain rules with no React and no DOM, so test/studio-drawers.test.mjs
// reads them: Effects and Music (the chat page's drawLib and drawMusic, with the board's own music and its player) and
// Teardowns (drawBank). Drawer.jsx and BankDrawer.jsx only draw what these return. Nothing here sends: a "use" puts a line
// in the chat box, unsent, as the chat page's data-ask did.
// In:  the catalog (GET /api/catalog), the board (GET /api/storyboard, its music), the bank (GET /api/teardowns/bank[/<slug>])
// Out: effectsOf, bedsOf, musicNow, bankImg, bankRows, bankOne, hasLine, noFiles, wordsAsk
import { fileUrl } from './board.js';

const secs = x => (x ? Math.round(+x) + ' s' : '');
const join = (...xs) => xs.filter(Boolean).join(', ');

// an effect's line in plain words: a sentence that names a setting only the agent sets (look=sparkle) is left out
const plain = s => { const keep = String(s || '').split(/(?<=[.!?])\s+/).filter(x => !/\b[a-z_]+=/i.test(x)).join(' '); return keep || String(s || ''); };

// the effects of the kit, those whose name or line has every word of the search
export function effectsOf(cat, q = '') {
  const words = String(q).toLowerCase().split(/\s+/).filter(Boolean);
  return Object.values((cat && cat.items) || {}).filter(x => x && x.kind === 'effect')
    .filter(x => { const t = (x.id + ' ' + plain(x.label)).toLowerCase(); return words.every(w => t.includes(w)); }) // the words shown, so a match can be seen
    .map(x => { const p = x.preview || {}; return { id: x.id, name: String(x.id).replace(/[-_]+/g, ' '), label: plain(x.label), src: fileUrl(p.src || p.still), still: fileUrl(p.still), ask: `Use the ${x.id} effect` }; });
}

// the music beds of the kit, with the one this video plays marked
export function bedsOf(cat, music) {
  const on = music && music.bed;
  return ((cat && cat.beds) || []).map(b => ({ id: b.id, title: b.title || b.id, line: join(b.energy && b.energy + ' energy', secs(b.seconds)), file: fileUrl(b.file), on: !!on && on === b.id, ask: `Use the ${b.title || b.id} music` }));
}

// this video's music as the board has it (the chat page's board Music row): a file to play, or what happens instead; a board
// not here yet, or one that could not be read, says so, never that the video has no music
export function musicNow(board) {
  if (!board) return { title: 'Loading this video\u2019s music', line: '', file: '' };
  if (board.failed) return { title: 'Could not read this video\u2019s music', line: 'Load the storyboard again', file: '' };
  const m = board.music || {};
  if (m.file) return { title: m.title || 'Your music', line: m.beatSync ? 'Cuts on the beat' : '', file: fileUrl(m.file) };
  return { title: m.bed === 'none' ? 'No music' : m.title || 'Studio picks when it drafts', line: '', file: '' };
}

// a picture of the bank: only a slug and a file name the server's route takes, nothing of a path
export const bankImg = (slug, f) => `/api/teardowns/bank/${encodeURIComponent(slug)}/file/${encodeURIComponent(String(f).split(/[\\/]/).pop())}`;

// the bank's list, newest first as the server keeps it: what each one has, and its first frame sheet as the picture
export function bankRows(r) {
  return ((r && r.teardowns) || []).map(x => ({
    slug: x.slug, title: x.title || x.slug, line: join(secs(x.seconds), x.shots ? x.shots + ' shots' : ''), url: x.url || '',
    has: hasLine([x.breakdown && 'a breakdown', x.script && 'a script', x.cues && 'cues'].filter(Boolean)), img: bankImg(x.slug, 'frames-01.jpg'),
  }));
}

// what a teardown has, as one line: "Has a breakdown, a script and cues"; nothing: ''
export function hasLine(parts) {
  if (!parts.length) return '';
  return 'Has ' + (parts.length < 3 ? parts.join(' and ') : parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1]);
}

// the agent's notes can name files on this computer: a path from a drive (its names can have spaces), one to a file (notes/method.md,
// frames/f-03.jpg) or to a folder (jobs/a/). A sentence that does is left out; a web address stays
const END = String.raw`\.(?:md|json|txt|srt|py|[cm]?js|jsx|jpe?g|png|webp|gif|svg|mp4|mov|webm|mp3|wav|m4a)\b`, NAME = String.raw`[^/\\:*?"<>|\n]`;
const PATH = String.raw`(?<![\w/\\:.-])(?:[a-z]:[/\\](?:(?:${NAME}+[/\\])*?${NAME}*?${END}|\S*)|[/\\]?(?:[\w.-]+[/\\])+[\w.-]+${END}|[/\\]?[\w-]+[/\\](?:[\w.-]+[/\\])+(?!\w))`;
const FILE = new RegExp(PATH, 'i');
export const noFiles = text => String(text || '').split('\n').map(l => (FILE.test(l) ? l.split(/(?<=[.!?])\s+/).filter(x => !FILE.test(x)).join(' ') : l)).join('\n');
// in the words to copy only the path goes, with the brackets round it: every line of a script or a cue list stays
const PATHS = new RegExp(String.raw`[ \t]*(?:\(${PATH}\)|\[${PATH}\]|${PATH})`, 'gi');
const noPaths = text => String(text || '').replace(PATHS, '');
// what the chat box gets to have the missing words written; the short name in brackets is the one the agent finds it by
export const wordsAsk = t => `Write the ${t.script ? '' : t.cues ? 'script' : 'script and '}${t.cues ? '' : 'cues'} for the teardown \u201c${t.title}\u201d${t.title === t.slug ? '' : ` (${t.slug})`} and save them with it.`;

// one teardown: its words to copy, the breakdown and its frame sheets
export function bankOne(t) {
  if (!t) return null;
  return {
    slug: t.slug, title: t.title || t.slug, url: t.url || '', line: join(secs(t.seconds), t.shots ? t.shots + ' shots' : ''),
    script: noPaths(t.script), cues: noPaths(t.cues), breakdown: noFiles(t.breakdown), frames: (t.frames || []).map(f => bankImg(t.slug, f)),
  };
}
