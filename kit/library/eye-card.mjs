// Distills frame observations into a compact study card for planning.
// In: a validated entry
// Out: measured design choices and four cited reasons
import { principles } from './eye.mjs';

function excerpt(text, limit) {
  if (!text || text.length <= limit) return text;
  // Prefer complete observations. A decimal in a frame time is not a sentence break.
  const prefix = text.slice(0,limit);
  const sentence = prefix.match(/^.*[.!?](?=\s)/u);
  if (sentence) return sentence[0];
  const clause = prefix.match(/^.*(?=[,;] )/u);
  return clause ? clause[0] : prefix.replace(/\s+\S*$/, '') + '…';
}

export function eyeCard(entry) {
  const rules = new Map(principles().map(p => [p.id,p]));
  const { fonts, motion, targets } = entry;
  const faces = Object.fromEntries(Object.entries(fonts.matched || {}).map(([role,m]) => [role,(m?.family || m?.face) + (m?.match === 'guess' ? ' (rough match)' : '')]));
  const family = id => Object.values(fonts.matched || {}).find(m => m?.face === id)?.family ||
    id.split('-').map(w => w.charAt(0).toUpperCase()+w.slice(1)).join(' ');
  const distinct = entry.why.filter((w,i,items) => items.findIndex(x=>x.principle===w.principle)===i);
  const choices = [...distinct,...entry.why.filter(w=>!distinct.includes(w))].slice(0,4);
  const card = {
    id:entry.id, fonts:{pair:fonts.pair?.map(family), faces, pairing:excerpt(fonts.pairing,140)},
    heroPercent:targets.title_cap_height_share == null ? null : +(100 * targets.title_cap_height_share).toFixed(1),
    placement:entry.placement.vs_head, palette:entry.palette.map(p => p.hex), cut:excerpt(entry.edit.cut_rule,145),
    effects:motion.effects?.slice(0,4).map(f => excerpt(f.name,45) + ' (' + f.count + ')'),
    ...(motion.effects?.some(f => f.studio_effect) ? {moves:[...new Set(motion.effects.map(f=>f.studio_effect).filter(Boolean))]} : {}),
    sparing:excerpt(motion.sparing,120), easing:excerpt(motion.easing,110),
    hook:excerpt(entry.hook.first_1_5s,150), close:excerpt(entry.close.ask,90),
    avoid:entry.avoid.slice(0,2).map(s => excerpt(s,85)), targets,
  };
  // Keep as much of the explanation as fits after the measured fields.
  for (const limit of [180,150,120,100,80,60]) {
    card.why = choices.map(w => {
      const p = rules.get(w.principle);
      return excerpt(w.choice,limit) + ' -> ' + p.name + ' (' + p.book + '): ' + excerpt(w.note,limit);
    });
    if (Buffer.byteLength(JSON.stringify(card)) <= 2500) break;
  }
  return card;
}
