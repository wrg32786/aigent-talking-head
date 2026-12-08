// Applies typography-principle to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"voice-by-role": ["title size", "text on text"]}),
  validate: {
    'voice-by-role': choice => /voice|hero|accent|sub|small|legible|dominant|support|read|quiet|type|display|caption/i.test(choice),
    'consistent-pair': choice => /repeat|role|pair|consistent|family|faces?|weight|serif|sans|font|condensed|italic|display/i.test(choice),
  },
  'voice-by-role': ({role,plan}) => 'Use '+(plan.fonts?.roles?.[role] || role)+' for the '+role+' voice throughout the reel, '+({hero:'dominant',accent:'expressive',sub:'supporting',small:'quiet and legible'})[role]+'.',
  'consistent-pair': ({plan}) => 'Repeat '+(plan.fonts?.pair || 'the title pair')+' across beats. '+(plan.fonts?.why || 'Distinct roles preserve the reading order.'),
};
