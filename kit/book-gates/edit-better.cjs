// Applies edit-better to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'pace': ({beat}) => 'Hold “'+beat.said+'” for '+(beat.end-beat.start).toFixed(2)+' s. '+(beat.plain ? 'Stay with the delivery.' : 'Time the emphasis to its stressed word.'),
};
