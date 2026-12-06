// What a yes to the plan switches on from the references, and the plain cuts the person asks for (lap5d item 1: the yes switched on every effect both reels
// had, and the first reel's shrink-to-card exit took the place of the plain cuts the person had asked for, at 0:03 and 0:07).
// A yes switches on what the plan's lines fire, and what sets the look of the whole video from the lead reference: its fonts, its grade and its captions.
// Nothing else of a reference goes on by itself (a title's exit, a transition, an entrance, a card between shots, B-roll): the person picks those, or a line
// of the plan fires them. With plain cuts, nothing that plays at a cut goes on, even where a line fires it.
// "plain cuts", "just hard cuts", "no transitions" in the chat are heard as the person's pick: the plain cut is the one transition of this video.
// In:  refs [{ ref, lead, effects: [{ id, studio_effect, status }] }] (kit/studio/beat-plan.mjs refsOf), fired: the ids the plan's lines fire;
//      a session (its transition pick); a line the person wrote
// Out: useOf(refs, fired, { plain }) [{ ref, id }]; plainCuts(s) true when every transition picked is a hard cut; hearsPlainCuts(text); hearCuts(s, text)
//      the plain cut picked from a chat line, with a line for the log, or null
import { createRequire } from 'module';
const require = createRequire(import.meta.url), R = require('../rules.cjs');

// the kinds that set the whole video's look: fonts, grade, captions
export const WHOLE = ['fontFace', 'finish', 'captionStyle', 'captionEntrance', 'look'];
// the kinds that play at a cut
const AT_CUT = ['transition', 'titleExit'];
const kindOf = id => String(id || '').split(':')[0];

export function useOf(refs, fired, { plain = false } = {}) {
  const lead = (refs || []).find(r => r.lead) || (refs || [])[0];
  return (refs || []).flatMap(r => (r.effects || []).filter(e => {
    const k = kindOf(e.studio_effect); if (e.status === 'missing' || !e.studio_effect || (plain && AT_CUT.includes(k))) return false;
    return fired.has(e.studio_effect) || (r === lead && WHOLE.includes(k));
  }).map(e => ({ ref: r.ref, id: e.id })));
}

export const plainCuts = s => { const a = ((s && s.picks && s.picks.transition) || {}).allow || []; return a.length > 0 && a.every(t => R.xfadeMode(t) === null); };

// an ask for plain cuts in one clause of what they wrote; a no, or a complaint about them, is no ask
const ASK = /\b(?:plain|hard|straight|simple|clean)\s+cuts?\b|\bcuts?\s+only\b|\bjust\s+cuts\b|\bno\s+(?:fancy\s+|other\s+)?transitions?\b/i;
const NOT = /\b(?:no|not|don'?t|dont|never|without|instead|less|fewer|boring|dull|too\s+many|more)\b/i;
export const hearsPlainCuts = text => String(text || '').replace(/’/g, "'").split(/[.,;:!?\n]+/).some(c => ASK.test(c) && !NOT.test(c.replace(/\bno\s+(?:fancy\s+|other\s+)?transitions?\b/i, ' ')));

export function hearCuts(s, text) {
  if (!hearsPlainCuts(text) || plainCuts(s)) return null;
  const slot = s.picks.transition || (s.picks.transition = { allow: [], deny: [] }); slot.allow = ['cut'];
  return 'plain cuts only, as you said';
}
