// The kind of video (the content types of kit/brain.cjs): the one you picked, else our guess from your words and the
// point. It sets the B-roll mix and the pace of a draft the brain plans. A GitHub repo video is always "repo".
import { createRequire } from 'module';
const B = createRequire(import.meta.url)('../brain.cjs');

export const LABELS = { educational: 'Explainer', entertainment: 'Entertainment', story: 'Story', howto: 'How-to', opinion: 'Opinion', news: 'News', promo: 'Promo', vlog: 'Vlog', repo: 'GitHub repo' };
// repo is never picked by hand: the "A GitHub repo" choice on Start sets it
export const PICKABLE = Object.keys(LABELS).filter(t => t !== 'repo' && B.TYPES.includes(t));
// your pick: the chip, else the one a template's plan carries (videoPlan.content.type). Null: we guess.
export const pickedType = s => [s.contentType, s.videoPlan && s.videoPlan.content && s.videoPlan.content.type].find(t => PICKABLE.includes(t)) || null;
// what the page shows. by: repo | you | guess. drafted: the kind a current brain draft used (it guesses from the cut's
// words, not the whole take), so the page names the same kind as the draft
export function typeOf(s, words = [], drafted = null) {
  const guess = PICKABLE.includes(drafted) ? drafted : B.guessType(words || [], s.point || '').type, mine = pickedType(s);
  const repo = !!(s.videoPlan && s.videoPlan.content && s.videoPlan.content.repoFeature);
  return { id: repo ? 'repo' : mine || guess, by: repo ? 'repo' : mine ? 'you' : 'guess', guess, list: [...PICKABLE, 'repo'].map(id => ({ id, label: LABELS[id] })) };
}
