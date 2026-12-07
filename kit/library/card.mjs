// A recipe as a short card for an agent to read while it plans a storyboard: what the edit is like, the type and colors,
// where the words sit, what each kind of word gets, and where to read more. The full recipe is one get(id) away.
// In: a recipe
// Out: a short card of it, and its edit moment by moment
import { eyeOf } from './eye.mjs';
import { eyeCard } from './eye-card.mjs';
import { features } from './derive.mjs';

const keep = (o, ks) => Object.fromEntries(ks.filter(k => o && o[k] != null && o[k] !== '').map(k => [k, o[k]]));
const text = x => x.kind === 'text' || x.kind === 'card';

export function card(r, { why, score } = {}) {
  const f = features(r), p = r.pacing, eye = eyeOf(r.id);
  return {
    id: r.id, ...(eye ? { eye: eyeCard(eye) } : {}), ...(score != null ? { score } : {}), ...(why ? { why } : {}),
    summary: r.summary, creator: r.source.account, url: r.source.url, skill: `skills/${f.skill}/SKILL.md`,
    feel: { energy: f.energyLabel, textDensity: f.densityLabel, textBeatsPer10s: f.beats, cutsPer10s: Math.round(p.cuts_per_sec * 100) / 10, avgShotSeconds: p.avg_shot_s, notes: p.notes },
    type: r.text_roles.map(t => keep(t, ['role', 'font_class', 'weight', 'style', 'case', 'color_hex', 'size_pct_of_frame_height', 'placement', 'entrance', 'exit', 'hold_s'])),
    fontPairs: r.font_pairs.map(x => keep(x, ['display', 'partner', 'display_role', 'partner_role', 'closest_free_fonts', 'why_it_works'])),
    effectsByWordKind: r.effects_by_word_kind, placement: r.placement, captions: r.captions, outlines: r.outlines, palette: r.palette,
    transitions: [...new Set(r.transitions.map(t => t.type))],
    howToRead: `Call find_reference_recipes with id "${r.id}" for its full timeline, or read skills/${f.skill}/SKILL.md for the rules.`,
  };
}

// the timeline of one recipe: every text, card and effect moment in order, for matching beats to the reference
export function timeline(r) {
  return { id: r.id, confidence: r.confidence, text: r.effect_inventory.filter(text).map(x => ({ t0: x.t0, t1: x.t1, what: x.what })), other: r.effect_inventory.filter(x => !text(x)).map(x => ({ t0: x.t0, t1: x.t1, kind: x.kind, what: x.what })) };
}
