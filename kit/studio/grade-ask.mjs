// The grade in plain words (lap5f item 1): "darker, stronger teal and orange", "moodier", "a bit lighter", "softer", "as the reference". Studio keeps
// a level of darkness and one of strength (s.grade), and every draft and render passes them on (--grade), where kit/grade-pick.cjs tunes each shot's
// own finish to them: the plain reel, the effects copy and the quick preview all have it. A darker grade is never an effect laid over the picture:
// in lap5f the moody effect over the whole video was drawn only in the effects copy, after the plain reel, with two sparkle sounds of its own. So a
// mood effect over most of the reel is refused, with this tool to use instead.
// In: the session and what they asked; word edits with the words of the cut and its length
// Out: the level (set, say), the reel's arguments (args), the guard of set_word_edits (guardMood, cutWords), the MCP tool set_grade (tools)
import { readFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), GP = require('../grade-pick.cjs'), WE = require('../word-edits.cjs'), SP = require('../spoken.cjs'), R = require('../rules.cjs');

const ZERO = { dark: 0, strength: 0 };
export const say = g => GP.say(g || ZERO);
// one ask, a step from where the grade is now ({ reset } goes back to the reference); the steps are held to -2 to 3
export function set(s, ask) {
  const w = ask && typeof ask === 'object' ? ask : GP.words(ask);
  if (!w) throw new Error('say how the grade should change: darker, lighter, stronger, softer, moodier, much darker, or as the reference');
  const now = { ...ZERO, ...(s.grade || {}) };
  s.grade = w.reset ? { ...ZERO } : GP.parsePush(GP.pushArg({ dark: now.dark + (w.dark || 0), strength: now.strength + (w.strength || 0) }));
  return { grade: s.grade, say: say(s.grade) };
}
// what the reel is told, on a draft and on a render (once set, also back at 0, so a render undoes a darker draft)
export const args = s => (s.grade ? ['--grade', GP.pushArg(s.grade)] : []);

// the effect that is a grade over the whole frame (effects/catalog.json moody): over more than half of the reel it is the grade, asked the wrong way
const MOOD = new Set(['moody']);
export function guardMood(edits, words, len) {
  const fx = WE.fxOf({ effects: ((edits || {}).effects || []).filter(e => MOOD.has(e.effect)) }, words || [], len), on = fx.reduce((a, e) => a + e.end - e.start, 0);
  if (len > 0 && on > len / 2) throw new Error(`moody over ${Math.round((on / len) * 100)}% of the video would make it darker only in the effects copy, drawn after the plain reel, with sounds of its own. For a darker, stronger or moodier picture use set_grade: it changes the grade of every shot, in every copy. Keep moody for a low point of a few seconds.`);
}
// the words of a draft's cut and its length, for the guard
export function cutWords(build) { const cut = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8')); return [SP.timeline(cut.segs, build), R.timeline(cut).total]; }

export const tools = ({ seen = () => {}, load, save } = {}) => [{
  name: 'set_grade',
  description: 'The colour grade of the whole video, in plain words: darker, lighter, stronger, softer, moodier, much darker, or as the reference. Use it for every ask about how dark, strong or moody the picture is ("darker, stronger teal and orange", "moodier", "a bit lighter"): it changes the grade of every shot itself, so the plain reel and every copy have it, from the next draft and on the render. Never lay an effect over the picture for that (moody or any other): an effect is drawn only in the effects copy, after the plain reel, and brings sounds of its own. Studio already takes a grade they picked to the reference\'s darkness by itself; use this when they ask for more or less. Each ask is a step from where the grade is now; "as the reference" goes back. Without words: the grade as it is. Then draft again and show them.',
  inputSchema: { type: 'object', properties: { words: { type: 'string', description: 'what they asked, e.g. "darker, stronger teal and orange", "a bit lighter", "as the reference"' } }, additionalProperties: false },
  direct: a => {
    seen(); const s = load(); if (a.words == null) return { grade: s.grade || ZERO, say: say(s.grade) };
    if (s.task && s.task.status === 'running') throw new Error('wait for the draft or render to finish first');
    const r = set(s, a.words); save(s);
    return { ...r, next: 'Draft again (studio_run) and show them: the grade of every shot changes, in the plain reel and in every copy.' };
  },
}];
