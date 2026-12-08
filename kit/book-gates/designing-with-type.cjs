// Applies designing-with-type to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"title-hierarchy": ["title size", "clean letters"]}),
  validate: {
    'title-hierarchy': choice => /hero|accent|sub|small|large|dominant|support|companion|caption|read|size|weight|pt|px/i.test(choice),
    'pair-contrast': choice => /contrast|weight|read|width|serif|stroke|slant|family|faces?|pair|letter|brush|texture|condensed|italic|bold|regular/i.test(choice),
  },
  'title-hierarchy': ({role,plan}) => (plan.fonts?.roles?.[role] || role)+' for '+role+': '+({hero:'largest word',accent:'contrasting emphasis',sub:'smaller supporting line',small:'open reading text'})[role]+'.',
  'pair-contrast': ({plan}) => 'Pair '+(plan.fonts?.fonts || 'the display and reading faces')+'. '+(plan.fonts?.why || 'Contrast the display weight with the smaller open reading face.'),
};
