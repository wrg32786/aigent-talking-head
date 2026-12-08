// Applies grammar-of-the-edit to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'motivate-cut': ({beat,previous}) => 'Leave “'+previous.said+'” at '+beat.start+' s to reveal “'+beat.said+'”.',
};
