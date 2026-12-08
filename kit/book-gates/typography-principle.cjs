// Applies typography-principle to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'voice-by-role': ({role,plan}) => 'Use '+(plan.fonts?.roles?.[role] || role)+' for the '+role+' voice throughout the reel, '+({hero:'dominant',accent:'expressive',sub:'supporting',small:'quiet and legible'})[role]+'.',
  'consistent-pair': ({plan}) => 'Repeat '+(plan.fonts?.pair || 'the title pair')+' across beats. '+(plan.fonts?.why || 'Distinct roles preserve the reading order.'),
};
