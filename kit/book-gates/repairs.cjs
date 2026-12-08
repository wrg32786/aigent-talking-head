// Translates measurements into revisions that preserve the elements in the edit.
// In: a measured check and drift
// Out: a specific additive, positional or timing instruction
'use strict';
const hints = {
  'mid-thought':'Move the seam to a phrase end, after the final spoken word.',
  scale:'Resize the incoming shot to make the change of scale intentional.',
  flat:'Add a change of scale or a reference entrance on the stressed word.',
  busy:'Move a picture change to the next turn of the argument.',
  'more with less':'Retime picture changes across a longer hold. Report a timing conflict if the take has no room.',
  transitions:'Move the transitions to section changes. Report the count conflict if every transition already has a motivated seam.',
  'no reason':'Move the transition to the word that introduces the next idea.',
  grade:'Move the grade change to the next section boundary.',
  'music level':'Resize the music level under the spoken line.',
  'two leads':'Resize the supporting element or stagger its entrance.',
  'too many faces':'Re-pair existing faces with recurring title roles. Report the family-count conflict if every face is required.',
  'many colours':'Re-pair existing colours by foreground, support and accent role.',
  'title-colors':'Re-pair the existing colours by role and lightness.',
  'effects-density':'Retime the effects over a longer passage. Report the density conflict if the duration is fixed.',
  'cut-on-word':'Move the cut to the nearest complete spoken phrase.',
  'title-vs-head':'Move the title to the measured plane beside, above or behind the head.',
  'title-zone':'Move the title to the measured vertical zone.',
  'first-text':'Move the opening text to the first spoken beat.',
  'brand-icon':'Add the named mark on its spoken cue.',
  behind:'Move a hero title behind the head on a masked shot.',
  kinetic:'Add a reference entrance to the spoken phrase.',
  families:'Re-pair a supporting word with the reference companion face.',
  unread:'Retime the title so its unspoken words can be read.',
  'last line':'Move the last line earlier to give it a two-second hold.',
  'last word':'Retime the exit to hold the last word for 0.4 seconds.',
  still:'Add a picture change on a stressed word inside this hold.',
  'read over talk':'Move the extra reading to the pause after the spoken phrase.',
  'caption lines':'Resize the caption block and stagger its lines.',
  'warm-up':'Move the first substantive phrase to the opening.',
  'late start':'Move the first spoken word to the opening.',
  'on the beat':'Retime picture changes to the spoken turns.',
  'title at cut':'Retime the title exit to coincide with the seam.',
  even:'Retime the calm and heated beats to give the payoff a different duration.'
};
const fallback = {
  'type-sense':'Resize or re-pair the letters and their spacing at this location using the measured values.',
  'eye':'Resize or move the element to the measured reference target.',
  'cut-sense':'Move the cut to the change of thought.',
  'edit-sense':'Retime the edit to the spoken turn.',
  'craft-sense':'Retime the hold to give the words room to land.'
};
function hint(check, drift) {
  if (check === 'eye' && drift === 'transitions') return 'Add a reference transition at a motivated change of shot.';
  return hints[drift] || fallback[check];
}
function judgeRow(check, findings, note) {
  if (!findings.length) return [];
  const drifts = [...new Set(findings.map(f => f.drift))].join(', ');
  const ours = `${findings.length} warning${findings.length === 1 ? '' : 's'}: ${drifts}`;
  const at = findings.slice(0,12).map(({at,end,what,drift}) => ({at,end,what,fix:hint(check,drift)}));
  return [{id:check.replace('-', ' '),ok:false,ours,note,at}];
}
module.exports = {hint,judgeRow,all:() => [...Object.values(hints),...Object.values(fallback),hint('eye','transitions')]};
