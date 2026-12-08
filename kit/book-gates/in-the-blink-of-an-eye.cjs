// Applies in-the-blink-of-an-eye to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'thought-end': ({beat,previous}) => 'Hold through “'+previous.said+'” ('+previous.end+' s), then cut into “'+beat.said+'” at '+beat.start+' s for the change in thought.',
};
