// Applies visual-design to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'attention': ({beat}) => 'Give '+(beat.broll || beat.fires?.[0]?.say || 'the speaker')+' first attention on “'+beat.said+'”. Bring supporting detail in second.',
  'colour-contrast': ({plan}) => plan.colourRoles+' Separate touching colours by lightness.',
};
