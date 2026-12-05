// Point and say: the person clicks a spot on a storyboard picture or in the player and types what should change there. This
// says what is at that time and place (a word of a title or caption, a graphic, the B-roll, them, or the room behind them) and
// how it is changed, so the agent edits that one thing. (Editing by pointing at the live film is an idea from OpenFilm.)
// Read from the words and boxes the last pictures of this draft were drawn with (shown.json, layout.json).
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as BP from './board-preview.mjs';
import * as QR from './quick-render.mjs';
import { asRendered } from './as-rendered.mjs';

const require = createRequire(import.meta.url), SP = require('../spoken.cjs'), GFX = JSON.parse(readFileSync(join(C.KIT, 'graphics.json'), 'utf8')).graphics;
const read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } }, clean = t => String(t || '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
export const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
// the newest record of where everything is: the storyboard's pictures, or the quick render
function places(job, build) { const a = join(build, 'storyboard'), q = QR.dirOf(job); const d = BP.saved(build) && existsSync(join(a, 'shown.json')) ? a : QR.isFresh(job) ? q : existsSync(join(a, 'shown.json')) ? a : existsSync(join(q, 'shown.json')) ? q : null; return { ...(d ? { shown: read(join(d, 'shown.json')), layout: read(join(d, 'layout.json')) } : {}), face: (d && read(join(d, 'facezone.json'))) || read(join(build, 'facezone.json')) || read(join(q, 'facezone.json')) }; }
const inside = (b, x, y, m = 0.015) => x >= b[0] - m && x <= b[0] + b[2] + m && y >= b[1] - m && y <= b[1] + b[3] + m;

// what is at t seconds, x and y (shares of the frame): { t, x, y, card, said, hits, what }. The first hit is what they mean
export function whatIsAt(s, board, { t, x, y }) {
  const job = s.job, build = join(C.ROOT, 'jobs', job, 'build'), P = places(job, build), { cut, caps } = asRendered(build), flips = (caps && caps.flips) || [], card = board.cards.find(c => t >= c.start - 0.02 && t < c.end) || board.cards[board.cards.length - 1], hits = [];
  // the words on screen there, the smallest first: a word on a word is the one they see
  const f = Math.floor(t * ((P.shown || {}).fps || 24)), up = ((P.shown || {}).words || []).filter(w => f >= w.a - 1 && f < w.b + 1 && w.box && inside(w.box, x, y)).sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3]);
  for (const w of up) { const fl = flips.find(q => q.mode === w.mode && Math.abs(q.start - w.at) < 0.06), text = clean(fl ? fl.text : w.w), kind = w.kind === 'title' ? 'title' : w.kind === 'caption' ? 'caption' : 'graphic'; if (hits.some(h => h.start === (fl ? fl.start : w.at) && h.kind === kind)) continue;
    const say = fl && Array.isArray(fl.words) && fl.words.length ? clean(fl.words.map(q => q[2]).join(' ')) : text; hits.push({ kind, text, word: w.w, color: w.color, px: w.px, start: fl ? fl.start : w.at, end: fl ? Math.min(+fl.end, board.seconds) : null, change: kind === 'title' ? `set_word_edits titles { say: "${say}" }${say.split(' ').length > 1 ? `, or just this word: words: [{ word: "${w.w}", ... }]` : ''}` : kind === 'caption' ? 'correct_transcript when the word is wrong, studio_set_selections for how captions look' : 'set_word_edits graphics' }); }
  for (const e of ((P.layout || {}).elements || []).filter(e => e.kind === 'graphic' && t >= e.start && t < e.end && e.final && x * 1080 >= e.final.x0 && x * 1080 <= e.final.x1 && y * 1920 >= e.final.y0 && y * 1920 <= e.final.y1)) { const fl = flips.find(q => q.mode === e.mode && Math.abs(q.start - e.start) < 0.06) || {}, g = GFX.find(q => q.mode === e.mode); if (!hits.some(h => h.kind === 'graphic' && Math.abs(h.start - e.start) < 0.06)) hits.push({ kind: 'graphic', name: fl.name || (g && g.id) || 'graphic', text: clean(e.text), start: e.start, end: e.end, change: fl.wordEdit ? 'set_word_edits graphics' : 'set_card_edits, or set_word_edits graphics on that word' }); }
  const roll = ((cut && cut.inserts) || []).filter(i => !i.skip && t >= +i.at && t < +i.at + +i.dur).pop();
  if (roll && (!roll.place || roll.place === 'full' || (roll.place === 'top' && y < 0.5) || (roll.place === 'frame' && y < 0.55) || (roll.place === 'pip' && x > 0.5 && y < 0.3))) hits.push({ kind: 'B-roll', place: roll.place || 'full', name: String(roll.file).split(/[\\/]/).pop(), start: +roll.at, end: +(+roll.at + +roll.dur).toFixed(2), change: roll.beat != null ? `fill_slot { beat: ${roll.beat}, ... } to swap it, or clear: true to take it out` : 'set_word_edits cuts moves when it comes and goes' });
  else { const z = P.face && P.face.zones ? P.face.zones[Math.max(0, Math.min(P.face.zones.length - 1, Math.round(t * P.face.fps)))] : null, X = x * 1080, Y = y * 1920, head = z && X >= z[0] - 40 && X <= z[2] + 40 && Y >= (z[4] ?? z[1]) - 20 && Y <= z[3] + 30, body = z && Math.abs(X - (z[0] + z[2]) / 2) < (z[2] - z[0]) * 1.5 && Y > z[3]; hits.push(head || body ? { kind: 'person', part: head ? 'face' : 'body', start: card ? card.start : t, end: card ? card.end : t, change: 'the shot itself: zoom and framing with studio_set_selections pace, an effect on them with set_word_edits effects' } : { kind: 'background', start: card ? card.start : t, end: card ? card.end : t, change: 'the shot itself: the finish or look, or shade in set_word_edits' }); }
  const h = hits[0], what = h.kind === 'title' || h.kind === 'caption' ? `the ${h.kind} "${h.text}"${h.word && clean(h.text).split(' ').length > 1 ? `, on "${h.word}"` : ''}` : h.kind === 'graphic' ? `the ${h.name || 'graphic'}${h.text ? ` "${h.text}"` : ''}` : h.kind === 'B-roll' ? `the B-roll (${h.place}, ${h.name})` : h.kind === 'person' ? (h.part === 'face' ? 'your face' : 'you') : 'the picture behind you';
  return { t: +(+t).toFixed(2), x: +(+x).toFixed(3), y: +(+y).toFixed(3), card: card ? card.n : null, said: card ? card.said : '', hits, what, ...(P.shown ? {} : { note: 'The pictures of this draft are still being drawn, so only the B-roll and the person are known here.' }) };
}
// the message the agent gets. It reads well in the chat, and attach has the rest
export const lineOf = (p, text) => `[Point ${clock(p.t)}, card ${p.card}: ${p.what}] ${text}`;
export const SCOPE = 'They pointed at this one thing. Change it and nothing else.';
// cards the edit touched that they did not point at. changed: 'Card 3: titles' (versions.mjs)
export const outside = (changed, card) => [...new Set((changed || []).map(c => /^Card (\d+):/.exec(c)).filter(Boolean).map(m => +m[1]))].filter(n => n !== card);
