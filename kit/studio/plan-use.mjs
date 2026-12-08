// Select the supported measured moves of both references and the lead reference’s overall look.
// In:  refs [{ ref, lead, effects: [{ id, studio_effect, status }] }] (kit/studio/beat-plan.mjs refsOf), fired: the ids the plan's lines fire;
//      a session (its transition pick); a line the person wrote
// Out: useOf(refs, fired, { plain }) [{ ref, id }]; plainCuts(s) true when every transition picked is a hard cut; hearsPlainCuts(text); hearCuts(s, text)
//      the plain cut picked from a chat line, with a line for the log, or null
import R from '../rules.cjs';

// the kinds that set the whole video's look: fonts, grade, captions
export const WHOLE = ['fontFace', 'finish', 'captionStyle', 'captionEntrance', 'look'];
// the kinds that play at a cut
const AT_CUT = ['transition', 'titleExit'];
const kindOf = id => String(id || '').split(':')[0];

export function useOf(refs, fired, { plain = false } = {}) {
  const lead = (refs || []).find(r => r.lead) || (refs || [])[0];
  return (refs || []).flatMap(r => (r.effects || []).filter(e => {
    const k = kindOf(e.studio_effect); if (e.status === 'missing' || !e.studio_effect || (plain && AT_CUT.includes(k))) return false;
    if (e.studio_effect === 'transition:cut') return false; // an ordinary seam in a reference cannot lock the entire reel
    return fired.has(e.studio_effect) || ['entrance', 'titleEffect', 'titleExit', 'transition', 'titleBuild'].includes(k) || e.studio_effect === 'titleLayer:behind' || (r === lead && WHOLE.includes(k));
  }).map(e => ({ ref: r.ref, id: e.id })));
}

export const plainCuts = s => { const a = ((s && s.picks && s.picks.transition) || {}).allow || []; return a.length > 0 && R.plainCuts({ locks: { transitions: a } }); };

// an ask for plain cuts: a clause of what they wrote that is the ask itself ("plain cuts", "just hard cuts please", "no transitions"). A no, a complaint or a
// remark about some cuts ("the hard cuts at 0:05 feel jumpy") is no ask
const LEAD = String.raw`(?:(?:and|but|also|so|please|pls|just|only|all|use|using|want|i\s+want|i'?d\s+like|keep(?:\s+(?:it|them))?|go\s+with|stick\s+(?:to|with)|with|make\s+(?:it|them)|all\s+the\s+cuts)\s+)*`;
const ASK = new RegExp(String.raw`^\s*${LEAD}(?:(?:plain|hard|straight|simple|clean|basic)\s+cuts?|cuts?\s+only|just\s+cuts|no\s+(?:fancy\s+|other\s+)?transitions?)(?:\s+(?:only|please|pls|throughout|everywhere|between\s+(?:shots|clips|scenes)))*\s*$`, 'i');
export const hearsPlainCuts = text => String(text || '').replace(/’/g, "'").split(/[.,;:!?\n]+/).some(c => ASK.test(c));

export function hearCuts(s, text) {
  if (!hearsPlainCuts(text) || plainCuts(s)) return null;
  const slot = s.picks.transition || (s.picks.transition = { allow: [], deny: [] }); slot.allow = ['cut'];
  return 'plain cuts only, as you said';
}
