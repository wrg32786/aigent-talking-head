// Applies grammar-of-the-edit to the current edit.
// In: a scoped location in a beat plan
// Out: concrete choices for this book's compiled rules
'use strict';
module.exports = {
  score: require('./score-evidence.cjs').fromRows({}),
  validate: {'motivate-cut': s => /\b(to reveal|to move|because|motivated|reaction|introduc|respond|cut to|reveal|change|show|answer|shift|emphas|land|contrast|match|continue|turn|reaction|punctuat|follow|accent)/i.test(s)},
  'motivate-cut': t => t.time != null ? 'At '+t.time+' s, use the '+t.kind+' seam to move from “'+t.before+'” to “'+t.after+'”.' : 'Leave “'+t.previous.said+'” at '+t.beat.start+' s to reveal “'+t.beat.said+'”.',
};
