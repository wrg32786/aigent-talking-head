// Checks the frame observations that retrieval and comparison can use.
// In: one decoded entry, its relative id and the known principle ids
// Out: field-level validation problems
export function validate(entry, id, principles) {
  const errors = [];
  function keys(obj, path, fields) {
    for (const k of fields.split(' ')) if (!Object.hasOwn(obj || {}, k)) errors.push(path + k + ' missing');
  }
  function fraction(v, key) {
    if (v !== null && !(Number.isFinite(v) && v >= 0 && v <= 1)) errors.push(key + ' must be a fraction');
  }
  function vector(v, n, key) {
    if (v === null) return;
    if (!Array.isArray(v) || v.length !== n || v.some(x=>x==null)) errors.push(key + ' has the wrong shape');
    else v.forEach(x => fraction(x, key));
  }
  function hex(v) { if (v !== null && !/^#[0-9a-f]{6}$/i.test(v)) errors.push('invalid color ' + v); }
  keys(entry, '', 'schema id source built measured titles fonts placement palette edit motion hook close why avoid targets');
  if (entry?.schema !== 1 || entry.id !== id) errors.push('schema or path id mismatch');
  if (/\u2014/.test(JSON.stringify(entry))) errors.push('contains an em dash');
  for (const [group, fields] of Object.entries({
    source: 'url account', built: 'from frames by date', measured: 'duration_s head words_per_s first_word_s cuts_per_10s cut_alignment cuts',
    fonts: 'pair pairing case weights matched', placement: 'title_zone vs_head captions_zone note', edit: 'cut_rule text_sync pace',
    motion: 'effects sparing easing', hook: 'first_1_5s structure first_text_s why_it_stops_the_scroll', close: 'ask type how_shown',
    targets: 'title_cap_height_share title_vs_head title_zone max_title_colors effects_per_10s first_text_s caption_cap_height_share',
  })) keys(entry?.[group], group + '.', fields);
  const e = entry || {};
  if (typeof e.source?.account !== 'string' || !e.source.account.trim() || typeof e.source?.url !== 'string') errors.push('expected creator and source URL');
  if (e.built?.from !== 'frames') errors.push('expected frame observations');
  for (const key of ['why','titles','palette','avoid']) if (!Array.isArray(e[key])) errors.push(key + ' must be a list');
  for (const w of Array.isArray(e.why) ? e.why : []) {
    keys(w, 'why.', 'choice principle note');
    if (!principles.has(w?.principle)) errors.push('unknown principle ' + w?.principle);
  }
  for (const t of Array.isArray(e.titles) ? e.titles : []) {
    keys(t, 'titles.', 't text role box cap_height_share fill font_look best_face vs_head');
    vector(t?.box, 4, 'title box'); fraction(t?.cap_height_share, 'title height'); hex(t?.fill);
  }
  for (const p of Array.isArray(e.palette) ? e.palette : []) { keys(p, 'palette.', 'hex role'); hex(p?.hex); }
  for (const k of ['title_cap_height_share','caption_cap_height_share']) fraction(e.targets?.[k], k);
  for (const zone of [e.targets?.title_zone,e.placement?.title_zone]) vector(zone, 2, 'title zone');
  vector(e.placement?.captions_zone, 2, 'caption zone');
  if (e.measured?.head) for (const k of 'present_share x_center crown_y chin_y width_share'.split(' ')) fraction(e.measured.head[k], k);
  for (const [field, list] of [['built.frames',e.built?.frames],['measured.cuts',e.measured?.cuts],['motion.effects',e.motion?.effects],['fonts.pair',e.fonts?.pair]]) {
    if (list != null && !Array.isArray(list)) errors.push(field + ' must be a list');
  }
  if (Array.isArray(e.fonts?.pair) && !e.fonts.pair.every(f=>typeof f==='string')) errors.push('expected font face names');
  for (const m of Object.values(e.fonts?.matched || {})) {
    if (!m) continue;
    keys(m, 'fonts.matched.', 'face family score match next');
    fraction(m.score, 'font match score');
  }
  if (Array.isArray(e.motion?.effects)) for (const effect of e.motion.effects) keys(effect, 'effect.', 'name count when');
  if (Array.isArray(e.measured?.cuts)) for (const cut of e.measured.cuts) keys(cut, 'cut.', 't at');
  if (e.measured?.cut_alignment) keys(e.measured.cut_alignment, 'cut_alignment.', 'mid-word on-boundary in-pause');
  for (const [name,value] of Object.entries(e.targets || {})) {
    if (['first_text_s','max_title_colors','effects_per_10s'].includes(name) && value !== null &&
      !(Number.isFinite(value) && value >= 0)) errors.push(name+' must be nonnegative');
  }
  return errors;
}
