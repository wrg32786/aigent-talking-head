// Applies the-visual-story to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({"intensity": ["pace"], "reference-rhythm": ["cuts like the reference", "transitions"]}),
  validate: {'reference-rhythm': s => /rhythm|pace|scale|beat|intensity|contrast|cut|hold|timing|turn/i.test(s),
    'intensity': s => /\b(contrast|affinity|similar|repeat|match|oppos)/i.test(s) && /\d|\b(low|mid|medium|moderate|high|climax|rise|peak|calm|quiet|intense|steady|cool|build|subdued)/i.test(s)},
  'intensity': ({beat,i,plan}) => {
    const level = plan.beats.length === 1 ? 2 : i === plan.beats.length-1 ? 1 : i === plan.beats.length-2 ? 4 : i === 0 ? 3 : beat.plain ? 1 : 2;
    return 'Intensity '+level+'/4 on “'+beat.said+'”. '+(level >= 3 ? 'Contrast the scale of the lead with its surroundings.' : 'Use affinity of framing and palette.');
  },
  'reference-rhythm': ({plan}) => plan.study ? 'Follow '+plan.study.id+' for the rhythm of cuts and changes of scale. '+(plan.study.cut || '') : 'Follow the intensity of the spoken turns for the rhythm of the picture.',
};
