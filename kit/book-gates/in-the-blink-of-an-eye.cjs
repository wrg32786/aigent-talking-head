// Applies in-the-blink-of-an-eye to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"thought-end": ["cuts look right"]}),
  validate: {
    'thought-end': choice => /thought|phrase|sentence|emotion|reaction|breath|story|idea|pause|spoken|word|beat/i.test(choice),
  },
  'thought-end': t => t.time != null ? 'Align the '+t.kind+' seam at '+t.time+' s with the thought boundary at '+t.thought+' s after “'+t.before+'”.' : 'Hold through “'+t.previous.said+'” ('+t.previous.end+' s), then cut into “'+t.beat.said+'” at '+t.beat.start+' s for the change in thought.',
};
