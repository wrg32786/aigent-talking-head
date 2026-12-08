// Describes the gate outcome and the evidence to revisit in a revision.
// In: a contract scorecard and, after self-review, the edits attempted
// Out: a plain-language report and the individual rules that need work
'use strict';
const show = n => +n.toFixed(2);
function work(card) {
  if (card.pass) return [];
  const rows = [];
  for (const book of Object.values(card.books)) {
    if (book.pass && card.overall >= card.bar) continue;
    const goal = book.pass ? card.bar : book.threshold;
    for (const row of book.rules) if (book.hardFails.includes(row.rule) || row.score < goal)
      rows.push({book:book.book, version:book.version, ...row});
  }
  return rows;
}
function describe(card, attempts) {
  const books = Object.values(card.books);
  const lines = [books.filter(b => b.pass).length + ' of ' + books.length + ' books pass. Overall ' +
    show(card.overall) + '/10 against a bar of ' + card.bar + '.'];
  for (const b of books) lines.push(b.book + ' scored ' + show(b.score) + '/10 (needs ' + b.threshold + ')' +
    (b.hardFails.length ? '. Required rules still open include ' + b.hardFails.join(', ') : '') + '.');
  for (const r of work(card)) lines.push(r.book + '/' + r.rule + ' scored ' + show(r.score) + '/10. ' + r.evidence + ' ' + r.fix);
  if (!card.pass && attempts) lines.push(attempts.length ? 'The editor tried these changes. ' + attempts.join(' ') : 'No automatic edit was applicable.');
  return lines.join('\n');
}
module.exports = {work,describe};
