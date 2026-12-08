// Applies graphic-design-bible to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"poster-lead": ["title size", "text on text"], "colour-system": ["colors"]}),
  validate: {
    'poster-lead': choice => /lead|support|dominant|first|focal|center|centre|attention|foreground|prominen|hierarchy|emphas/i.test(choice),
    'colour-system': choice => /colou?r|accent|palette|ground|ink|highlight|muted|lead|foreground|#[a-f0-9]/i.test(choice),
  },
  'poster-lead': ({beat}) => 'Lead with '+(beat.plain ? 'the speaker' : beat.fires?.[0]?.say || beat.sense?.hero?.join(' ') || beat.said)+'; place support around it.',
  'colour-system': ({plan}) => plan.colourRoles,
};
