// Applies reel-craft to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
const {brollHold} = require('./broll-hold.cjs');
const holdChoice = ({shot}) => 'Hold this '+(shot.beatType === 'hero-broll' ? 'payoff' : 'supporting')+' insert for at least '+brollHold(shot).need+' seconds.';
const timed = (choice,{shot}) => {
  const stated = /(?:^|[^\d.])(\d+(?:\.\d+)?)\s*(?:seconds?|s)\b/i.exec(choice);
  return /hold|retime|sustain/i.test(choice) && stated && Number(stated[1]) >= brollHold(shot).need;
};
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"reading-hold": ["key words", "text you can read"]}),
  'broll-min-hold': holdChoice,
  'broll-payoff-hold': holdChoice,
  validate: {
    'broll-min-hold': timed, 'broll-payoff-hold': timed,
    'reading-hold': choice => /hold|read|pause|seconds?|word|linger|sustain|\d/i.test(choice),
  },
  'reading-hold': ({beat,plan,i}) => {
    const titles = (beat.fires || []).map(f => f.fields?.text || f.say || '').join(' ');
    const heard = new Set(beat.said.toLowerCase().split(/\W+/));
    const extra = titles.toLowerCase().split(/\W+/).filter(w => w && !heard.has(w)).length;
    const hold = Math.max(require('../craft-sense/index.cjs').need(extra),i === plan.beats.length-1 ? 2 : 0.4);
    return 'Allow '+hold+' s for reading ('+extra+' unspoken words) and 0.4 s after the last word lands.';
  },
};
