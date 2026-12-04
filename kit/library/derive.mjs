// What a recipe is like, worked out from the recipe itself (nothing is stored twice): the creator's style and its skill, the
// energy of the cutting, how much text there is, the color words, and the words a person might ask for ("script", "gold").
// Pure functions, no files, no imports from the rest of the kit.

const STOP = new Set('a an and are as at be but by for from has have i in is it its of on or so that the their there this to was were with you your into over under then than more most very just not no yes can will my me our we about around'.split(' '));
export const stem = w => w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
export const tokens = text => [...new Set(String(text || '').toLowerCase().replace(/['\u2019]/g, '').split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w) && (w.length > 1 || /\d/.test(w))).map(stem))];

// a hex color to a plain color word (gold, red, lime, blue, ...), or '' for near-grey shades
export function colorWord(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return '';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16) / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (d < 0.08) return l > 0.85 ? 'white' : l < 0.18 ? 'black' : 'grey';
  const s = d / (1 - Math.abs(2 * l - 1)); if (s < 0.2) return l > 0.85 ? 'white' : l < 0.18 ? 'black' : 'grey';
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360;
  return h < 15 || h >= 345 ? 'red' : h < 38 ? 'orange' : h < 62 ? (l > 0.45 ? 'gold' : 'brown') : h < 95 ? 'lime' : h < 160 ? 'green' : h < 200 ? 'teal' : h < 255 ? 'blue' : h < 290 ? 'purple' : 'pink';
}

export const styleOf = r => r.source.account.startsWith('seed-') ? 'kinetic-room-light' : r.source.account.replace(/[_.]/g, '-');
export const skillOf = r => 'style-' + styleOf(r);

// energy 0..1 from the cutting and the text; density in text beats per 10 s (a beat is any word or phrase that lands)
export function energyOf(r) { const p = r.pacing; return Math.max(0, Math.min(1, 0.5 * Math.min(p.cuts_per_sec / 0.6, 1) + 0.5 * Math.min(p.text_beats_per_10s / 20, 1))); }
export const energyLabel = e => e < 0.3 ? 'calm' : e < 0.6 ? 'medium' : 'fast';
export const densityLabel = b => b < 5 ? 'sparse' : b < 14 ? 'medium' : 'dense';
export const ENERGY = { calm: 0.15, medium: 0.45, fast: 0.85 };
export const DENSITY = { sparse: 2, medium: 9, dense: 20 };

// the words of a recipe, by how much a match on them counts: topics, then the summary and the look, then the detail
export function features(r) {
  const colors = [...new Set([...r.text_roles.map(t => colorWord(t.color_hex)), ...r.palette.map(p => colorWord(p.hex)), ...(r.captions && r.captions.color_hex ? [colorWord(r.captions.color_hex)] : [])].filter(Boolean))];
  const look = [r.summary, ...r.text_roles.flatMap(t => [t.role, t.font_class, t.style, t.case, t.placement, t.entrance]), ...r.font_pairs.flatMap(f => [f.display, f.partner, f.display_role, f.partner_role]),
    r.captions && r.captions.style, r.captions && r.captions.position, r.placement && r.placement.vs_face, r.outlines && (r.outlines.used ? 'outline outlined' : 'no outline'), colors.join(' ')].join(' ');
  const detail = [...Object.entries(r.effects_by_word_kind).flatMap(([k, v]) => [k, v && v.effect]), ...r.transitions.map(t => t.type), ...r.effect_inventory.map(x => x.kind + ' ' + x.what), r.pacing.notes].join(' ');
  const e = energyOf(r), beats = r.pacing.text_beats_per_10s;
  return { style: styleOf(r), skill: skillOf(r), energy: e, energyLabel: energyLabel(e), beats, densityLabel: densityLabel(beats), colors,
    topics: new Set(r.topics.flatMap(tokens)), look: new Set(tokens(look)), detail: new Set(tokens(detail)),
    lowText: r.pacing.text_beats_per_10s < 1, outlined: !!(r.outlines && r.outlines.used), account: r.source.account };
}
