// Applies visual-design to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({attention:['text on the face','text on text','camera move visibility'], 'colour-contrast':['text you can read','colors']}),
  validate: {
    'attention': choice => /attention|first|lead|foc(us|al)|dominant|foreground|hierarchy|eye|emphas|support/i.test(choice),
    'colour-contrast': choice => /contrast|light|dark|separat|read|ink|foreground|background|luminance|#[a-f0-9]/i.test(choice),
  },
  'attention': ({beat}) => 'Give '+(beat.broll || beat.fires?.[0]?.say || 'the speaker')+' first attention on “'+beat.said+'”. Bring supporting detail in second.',
  'colour-contrast': ({plan}) => plan.colourRoles+' Separate touching colours by lightness.',
};
