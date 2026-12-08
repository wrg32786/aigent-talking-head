// Applies designing-with-type to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'title-hierarchy': ({role,plan}) => (plan.fonts?.roles?.[role] || role)+' for '+role+': '+({hero:'largest word',accent:'contrasting emphasis',sub:'smaller supporting line',small:'open reading text'})[role]+'.',
  'pair-contrast': ({plan}) => (plan.fonts?.fonts || 'Display and reading faces')+'. '+(plan.fonts?.why || 'Contrast the display weight with the smaller open reading face.'),
};
