// The recipe schema (version 1), checked in code. One recipe is one self-contained JSON file (library/recipe.schema.md says
// what each field means). validate(recipe) returns a list of plain problems; an empty list means the recipe can be stored.
// Imports nothing from the rest of the kit: the library is its own module.
export const SCHEMA_VERSION = 1;
export const TOP = ['schema', 'id', 'source', 'video', 'summary', 'topics', 'pacing', 'text_roles', 'font_pairs', 'effects_by_word_kind', 'placement', 'captions', 'outlines', 'palette', 'effect_inventory', 'transitions', 'confidence'];
export const SRC = ['account', 'shortcode', 'url', 'views', 'likes', 'date', 'caption', 'outlier_score', 'account_median_views'];
export const ROLE = ['role', 'font_class', 'weight', 'style', 'case', 'color_hex', 'size_pct_of_frame_height', 'placement', 'entrance', 'exit', 'hold_s'];
export const PACING = ['cuts', 'cuts_per_sec', 'avg_shot_s', 'longest_hold_s', 'text_beats_per_10s', 'notes'];
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const num = v => typeof v === 'number' && Number.isFinite(v);

export function validate(r) {
  if (!isObj(r)) return ['the recipe is not an object'];
  if (r.schema !== SCHEMA_VERSION) return [`schema ${JSON.stringify(r.schema)} is not supported (this store reads schema ${SCHEMA_VERSION})`];
  const e = TOP.filter(k => !(k in r)).map(k => `missing ${k}`);
  if (typeof r.id !== 'string' || !/^[a-z0-9._-]+\/[A-Za-z0-9_-]+$/i.test(r.id)) e.push('id must be <account>/<shortcode>');
  if (isObj(r.source)) {
    e.push(...SRC.filter(k => !(k in r.source)).map(k => `source.${k}`));
    if (typeof r.id === 'string' && r.source.account && r.source.shortcode && r.id !== `${r.source.account}/${r.source.shortcode}`) e.push('id does not match source.account/source.shortcode');
  } else if ('source' in r) e.push('source must be an object');
  if (isObj(r.video)) { for (const k of ['duration_s', 'width', 'height', 'fps']) if (!num(r.video[k])) e.push(`video.${k} must be a number`); } else if ('video' in r) e.push('video must be an object');
  if (isObj(r.pacing)) { for (const k of PACING.filter(k => k !== 'notes')) if (!num(r.pacing[k])) e.push(`pacing.${k} must be a number`); } else if ('pacing' in r) e.push('pacing must be an object');
  if (!r.summary || r.summary === 'TODO' || typeof r.summary !== 'string') e.push('summary is empty or TODO');
  if (!Array.isArray(r.topics) || !r.topics.length || r.topics.some(t => typeof t !== 'string')) e.push('topics must be a list of words');
  if (!Array.isArray(r.text_roles) || !r.text_roles.length) e.push('text_roles must be a list with at least one role');
  else r.text_roles.forEach((t, i) => ROLE.forEach(k => { if (!(k in t)) e.push(`text_roles[${i}].${k}`); }));
  if (!Array.isArray(r.font_pairs)) e.push('font_pairs must be a list');
  if (!isObj(r.effects_by_word_kind)) e.push('effects_by_word_kind must be an object');
  if (!Array.isArray(r.palette) || r.palette.some(p => !/^#[0-9a-f]{6}$/i.test(p && p.hex || ''))) e.push('palette must be a list of {role, hex}');
  if (!Array.isArray(r.effect_inventory) || !r.effect_inventory.length) e.push('empty effect_inventory');
  else r.effect_inventory.forEach((x, i) => { if (!num(x.t0) || !num(x.t1) || !x.kind || !x.what) e.push(`effect_inventory[${i}] needs t0, t1, kind and what`); });
  if (!Array.isArray(r.transitions)) e.push('transitions must be a list');
  if (isObj(r.confidence)) { for (const k of ['level', 'method']) if (!r.confidence[k]) e.push(`confidence.${k}`); } else if ('confidence' in r) e.push('confidence must be an object');
  if (r.motion_timeline !== undefined && !Array.isArray(r.motion_timeline)) e.push('motion_timeline must be a list');
  if (JSON.stringify(r).includes('\u2014')) e.push('the recipe has an em dash');
  return e;
}
