// How loud a sound effect plays, as a share of its own level (kit/sfx/sfx.json, kit/rules.cjs SFX): 0.5 is half as loud, 1 is as it is. The owner wanted the
// whooshes of an ad at half volume, and there was nothing to set.
// In:  the sounds of set_word_edits: { say, id, volume } for one cue, { all: 'whoosh' or an id, volume } for every one of them
// Out: into() writes cut.json sfxVolume { "<kind or id>": share } and says so; level() the gain of one cue in the mix (kit/assemble.cjs): its own share
//      first, then its id's, then its kind's. With none set the gain comes back as it was
const SM = require('./sfx-map.cjs'), SP = require('./sfx-plan.cjs'), R = require('./rules.cjs');
const ids = () => [...Object.keys(R.SFX), ...SP.loadManifest().sounds.map(s => s.id)], kinds = () => [...new Set(ids().map(SM.kindOf))].sort();
const known = x => typeof x === 'string' && (kinds().includes(x) || ids().includes(x));
function into(cut, sounds = []) {
  const to = Object.fromEntries((sounds || []).filter(e => e.all != null).map(e => [e.all, e.volume])), was = JSON.stringify(cut.sfxVolume);
  if (Object.keys(to).length) cut.sfxVolume = to; else delete cut.sfxVolume;
  return JSON.stringify(cut.sfxVolume) === was ? [] : [Object.keys(to).length ? `sounds: ${Object.entries(to).map(([k, v]) => `every ${k} at ${Math.round(v * 100)}% of its own level`).join(', ')}` : 'sounds: every kind at its own level again'];
}
function level(gain, cut, cue) {
  const all = (cut && cut.sfxVolume) || {}, v = cue.volume ?? all[cue.id] ?? all[SM.kindOf(cue.id)];
  return v === undefined ? gain : +(gain * v).toFixed(4);
}
module.exports = { kinds, known, into, level };
