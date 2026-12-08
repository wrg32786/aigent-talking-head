// Applies cashvertising to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"desire-hook": ["key words"], "one-ask": ["key words"]}),
  validate: {
    'desire-hook': choice => /open|hook|start|lead|first|1[.,]5|question|benefit|desire/i.test(choice),
    'one-ask': choice => /ask|action|close|foreground|invite|takeaway|tap|click|order|book|subscribe|follow|comment|send|save|download|visit|sign up|try/i.test(choice),
    'backed-claim': choice => /evidence|said|says|spoken|source|demonstrat|claim|quote|transcript|show|support|verif/i.test(choice),
  },
  'desire-hook': ({plan}) => 'Open in the first 1.5 s on “'+plan.pitch.hook?.said+'”. Emphasize '+(plan.pitch.hook?.strong[0]?.word || 'the first spoken phrase')+'.',
  'one-ask': ({plan,beat}) => plan.pitch.ask ? 'On “'+(plan.endCard || beat.said)+'”, foreground '+(plan.pitch.ask.keyword || plan.pitch.ask.actions.join(', '))+'.' : 'Close on “'+beat.said+'” as the takeaway. Use an explicit request only if the speaker supplies one.',
  'backed-claim': ({beat}) => 'Use “'+beat.said+'” as the evidence for words on this beat.',
};
