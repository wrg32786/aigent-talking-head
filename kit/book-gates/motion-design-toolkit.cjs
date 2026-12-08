// Applies motion-design-toolkit to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'ease-depth': ({fire,move,plan}) => {
    const ease = /camera|push|pull/i.test(move) ? 'ease in and out' : /exit|transition/i.test(move) ? 'accelerate into the seam' : 'ease out into the hold';
    return move+' on “'+fire.say+'”: '+ease+' on the '+(fire.fields?.layer || plan.study?.placement || 'front')+' plane.';
  },
};
