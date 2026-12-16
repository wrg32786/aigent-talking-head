// A sound ask covers every sound that goes into a reel (lap5f item 2). "No whooshes" (Studio's sounds off) held the cut and word sounds of the reel,
// but the effects pass planned cues of its own (two sparkles of the moody effect, at 0:00 and 0:07) and mixed them into the effects copy. The ask is
// in the edit (cut.json: locks.sfx false is no sounds, sfxClicks false is sounds on cuts only), kit/assemble.cjs, which mixes every copy of a reel
// (the plain one, the effects copy, the sizes, the cloud's sound), asks this module about each cue before it goes in, and what it mixed is kept
// beside the video. The render check reads that record of the mix: a cue the ask does not allow is flagged before the video is handed over.
//   rule(cut)       'none', 'cuts' or 'all'; ofAsk(s.sound) the same from Studio's choice
//   allows(r, cue)  none takes every added sound out but one the person named (a word-edits sound, kit/word-edits.cjs named: take 3A, 12-13: Will's
//                   click on JOIN went with the rest); the voice, the music and a clip's own sound stay. cuts takes the clicks, pops and typing
//                   on phrases out, but the ones they placed
//   fromOf(event)   where a cue came from, in words: cut, look, reference, sound map, effect <name>, placed
//   record(...)     <video>.sounds.json: the rule, what was mixed, what was left out and why
//   rows(...)       the judge's "sounds" row
// In: cut.json, the cue events of a mix ({ t, kind, mine, k | p }), Studio's sound choice; a video
// Out: the rule, whether a cue may go in, the record of a mix, the judge's row
'use strict';
const fs = require('fs');
const SFXMAP = require('./sfx-map.cjs');

const ORDER = ['all', 'cuts', 'none'], { CLICKS } = SFXMAP; // the sounds on phrases, as kit/sfx-map.cjs noClicks takes them out
const SAY = { none: 'no sounds', cuts: 'sounds on cuts only', all: 'sounds on' };
const stricter = (a, b) => ORDER[Math.max(ORDER.indexOf(a), ORDER.indexOf(b))];
const rule = cut => (cut && cut.locks && cut.locks.sfx === false ? 'none' : cut && cut.sfxClicks === false ? 'cuts' : 'all');
const ofAsk = snd => ({ off: 'none', cuts: 'cuts' }[(snd || {}).sfx] || 'all');
const named = c => !!(c.named || (c.p && c.p.named));
const allows = (r, c) => r === 'all' || (r === 'none' ? named(c) : (!!c.mine || !CLICKS.has(c.kind)));
// a cue event of kit/assemble.cjs: a sound of the locked set on a cut or word (k), or a pack sound (p) with where it came from
const fromOf = e => (e.k ? 'cut' : e.p.fx ? `effect ${typeof e.p.fx === 'string' ? e.p.fx : ''}`.trim() : e.p.look ? 'look' : e.p.ref ? 'reference' : e.p.auto ? 'sound map' : 'placed');
const cueOf = (e, why) => ({ t: +(+e.t).toFixed(3), id: e.k || e.p.id, kind: e.kind, from: fromOf(e), ...(e.mine ? { mine: true } : {}), ...(named(e) ? { named: true } : {}), ...(why ? { why } : {}) });
const fileOf = video => String(video).replace(/\.[^./\\]+$/, '') + '.sounds.json';
// the record of a mix, beside the video it made. left: [[events, why]]
function record(video, r, mixed, left = []) {
  try { fs.writeFileSync(fileOf(video), JSON.stringify({ rule: r, mixed: mixed.map(e => cueOf(e)), left: left.flatMap(([l, why]) => l.map(e => cueOf(e, why))) }, null, 1)); } catch { /* a mix that cannot keep its record is still the mix */ }
}
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const name = id => String(id).replace(/^\d+-/, '').replace(/-/g, ' ');
// the judge's row: every added sound of the video's mix that the ask (the stricter of the edit's and Studio's) does not allow
function rows({ video, cut, ask }) {
  let rec; try { rec = JSON.parse(fs.readFileSync(fileOf(video), 'utf8')); } catch { return []; }
  const r = stricter(rule(cut), ofAsk(ask)), bad = (rec.mixed || []).filter(c => !allows(r, c));
  return [{ id: 'sounds', ok: !bad.length, ours: `${(rec.mixed || []).length} added sound${(rec.mixed || []).length === 1 ? '' : 's'} in the mix${(rec.mixed || []).length ? `: ${rec.mixed.slice(0, 12).map(c => `${name(c.id)} at ${mmss(c.t)}`).join(', ')}${rec.mixed.length > 12 ? `, and ${rec.mixed.length - 12} more` : ''}` : ''}`, theirs: SAY[r],
    at: bad.map(c => ({ t: c.t, what: `a ${name(c.id)} sound (${c.kind}, from ${c.from}) at ${mmss(c.t)}` })),
    fix: bad.length ? `They asked for ${SAY[r]}, and the mix has ${bad.length} sound${bad.length === 1 ? '' : 's'} it does not allow: ${bad.map(c => `${name(c.id)} at ${mmss(c.t)} (from ${c.from})`).join(', ')}. Render again: Studio leaves them out now. Do not hand this one over.` : undefined }];
}

module.exports = { rule, ofAsk, allows, fromOf, record, rows, fileOf, SAY };
