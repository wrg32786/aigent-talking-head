// Applies edit-better to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"pace": ["pace", "word timing", "sounds"]}),
  validate: {
    'pace': choice => /hold|pause|beat|pace|cut|stress|rhythm|sustain|linger|timing|seconds?|\d/i.test(choice),
  },
  'pace': ({beat}) => 'Hold “'+beat.said+'” for '+(beat.end-beat.start).toFixed(2)+' s. '+(beat.plain ? 'Stay with the delivery.' : 'Time the emphasis to its stressed word.'),
};
