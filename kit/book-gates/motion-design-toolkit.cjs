// Applies motion-design-toolkit to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"ease-depth": ["title motion", "transitions"]}),
  validate: {'ease-depth': s => /ease|easing|accelerat|slow|spring|smooth|linear|bezier|decelerat|hold|settle/i.test(s) && /plane|depth|foreground|background|behind|flat|front|parallax|perspective|layer/i.test(s)},
  'ease-depth': ({fire,move,plan}) => {
    const ease = /camera|push|pull/i.test(move) ? 'ease in and out' : /exit|transition/i.test(move) ? 'accelerate into the seam' : 'ease out into the hold';
    const placement = plan.study?.placement;
    const depth = fire.fields?.layer || (placement === 'mixed' ? 'front' : placement) || 'front';
    return move+' on “'+fire.say+'”: '+ease+' on the '+depth+' plane.'+(plan.study?.easing ? ' Reference timing: '+plan.study.easing : '');
  },
};
