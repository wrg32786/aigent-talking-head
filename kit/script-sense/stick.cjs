// Script sense, sticky hooks: after Chip Heath and Dan Heath's Made to Stick (the agent's side, every rule with its why:
// video-ai-skills/made-to-stick/SKILL.md). A first line that is abstract jargon, with no thing you can picture and no curiosity
// gap, is hard to remember; a concrete noun, a number, a name or an open question already gives the hook something to stick to.
// The finding is a warning on the first line (result 'warning'), never a block, and nothing here writes or changes a word.
//   no concrete or gap   the first line uses abstract jargon and opens neither a concrete noun, number or name, nor a curiosity gap
// In:  the first line's said text (stick(said)); optional hook { said } from the pitch, unused (the whole first line is what we read)
// Out: stick(said) { ok, concrete, gap, abstract, warning? }: warning is { rule, why, fix } when the line should be flagged, else absent
'use strict';
const W = require('./words.cjs');
const toks = s => String(s || '').split(/\s+/).filter(Boolean), q = s => `"${String(s).trim().split(/\s+/).slice(0, 8).join(' ')}"`;
// jargon that usually means the speaker has jumped to an abstraction (the curse of knowledge): tight on purpose, so a plain weak hook is not nagged
const ABSTRACT = new Set(('synergy leverage leveraged leveraging optimize optimized optimizing mindset paradigm stakeholder stakeholders '
  + 'world-class worldclass authentic authenticity unique uniqueness holistic scalable scalability ecosystem alignment aligned '
  + 'transformative transformation excellence maximize maximizing shareholder utilization ideate ideation '
  + 'innovate innovative innovation disrupt disruption bandwidth empower empowerment').split(/\s+/).filter(Boolean));
// a short list of things you can picture: the check only needs these when the line also has jargon; a story hook with no jargon is left alone
const THING = new Set(('bag popcorn apple razor plane moon radio packet salt sugar bucket baby phone pasta gym oven ticket shirt door car '
  + 'desk camera nurse teacher customer pants fabric sub sandwich coin pound pounds inch inches rock road hill bus train bike kitchen '
  + 'coffee dinner breakfast lunch tea table chair book paper pen box bag bottle glass water fire truck plane hospital patient '
  + 'ulcer bacteria fabric piano litter texas subway diet').split(/\s+/).filter(Boolean));
const GAP = /(?:\?|what (?:happens|if|will|do you)|can you guess|did you know|i used to think|nobody (?:tells|knows|expects|saw)|the (?:reason|secret|missing) |why (?:does|do|is|are|did|can't|won't))/i;
function gap(said) {
  const t = String(said || ''); if (GAP.test(t) || /\?/.test(t)) return true;
  const ws = toks(t).map(W.norm); return ws.slice(0, 4).some(w => W.QUESTION.has(w));
}
function concrete(said) {
  const raw = toks(said); return raw.some((w, i) => {
    const x = W.norm(w); if (!x) return false;
    if (W.isNumber(w)) return true;
    if (THING.has(x)) return true;
    // a name in the line: a capitalised word that is not the first word and not "I"
    if (i && /^[A-Z][\p{L}'-]+$/u.test(w.replace(/[.,!?:;]+$/, '')) && w !== 'I') return true;
    return false;
  });
}
function abstract(said) { return toks(said).some(w => ABSTRACT.has(W.norm(w))); }
const FIX = 'Offer a retake that opens on a thing you can picture, a number in human terms, or a question that opens a gap. Never rewrite their words. If the first line is already a real incident, keep it.';
function stick(said) {
  const text = String(said || ''), out = { ok: true, concrete: concrete(text), gap: gap(text), abstract: abstract(text) };
  if (out.concrete || out.gap || !out.abstract) return out;
  const why = `the hook, ${q(text)}, stays abstract (no thing you can picture, no number or name, and no question or gap that makes them want the answer)`;
  return { ...out, ok: false, warning: { rule: 'no concrete or gap', why, fix: FIX } };
}
module.exports = { stick, gap, concrete, abstract, RULE: 'no concrete or gap', FIX };
