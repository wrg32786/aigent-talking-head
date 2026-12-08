// Applies graphic-design-bible to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  'poster-lead': ({beat}) => 'Lead with '+(beat.plain ? 'the speaker' : beat.fires?.[0]?.say || beat.sense?.hero?.join(' ') || beat.said)+'; place support around it.',
  'colour-system': ({plan}) => plan.colourRoles,
};
