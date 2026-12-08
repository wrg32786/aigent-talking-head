// Applies made-to-stick to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({}),
  validate: {
    'concrete-opening': choice => /anchor|open|detail|concrete|question|gap|example|image|show|picture|object|specific|first|lead/i.test(choice),
    'one-core': choice => /land|takeaway|close|core|remind|remember|return|repeat|leave|ending|end on|finish|reinforce|ask/i.test(choice),
  },
  'concrete-opening': ({plan}) => 'Anchor the first 1.5 s in “'+plan.pitch.hook?.said+'” ('+(plan.concrete.concrete ? 'concrete detail' : plan.concrete.gap ? 'curiosity gap' : 'show the subject in a picture')+').',
  'one-core': ({beat,plan}) => 'Land on “'+(plan.pitch.ask?.keyword || beat.sense?.hero?.join(' ') || beat.said)+'” as the closing reminder.',
};
