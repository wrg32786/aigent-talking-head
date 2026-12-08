// In: an installed book id
// Out: exercises the default decision, missing and invalid coverage and each measured failure
import test from 'node:test';
import assert from 'node:assert/strict';
import {bookPlan} from './fixtures/book-plan.mjs';
import Gates from '../kit/book-gates/index.cjs';
function checkBook(id) {
  const p = bookPlan(), book = Gates.load().find(x => x.id === id);
  assert.deepEqual(Gates.inspect(p),[]);
  for (const r of book.rules) {
    const decisions = p.books[id].decisions.filter(d => d.rule === r.rule);
    assert.ok(decisions.length);
    for (const d of decisions) {
      const copy = structuredClone(p), others = copy.books[id].decisions;
      others.splice(others.findIndex(x => x.rule === d.rule && x.at === d.at),1);
      assert.deepEqual(Gates.inspect(copy).map(x => [x.book,x.rule,x.at]),[[id,d.rule,d.at]]);
      for (const choice of [' ', 'Looks good.', 'Everything seems appropriate.']) {
        others.push({...d,choice});
        assert.equal(Gates.inspect(copy)[0].rule,d.rule);
        others.pop();
      }
      others.push({...d,why:'Looks good.'});
      assert.equal(Gates.inspect(copy)[0].book,id);
    }
    const [check,drifts] = r.check.split(':');
    for (const drift of drifts?.split(',') || ['measured']) {
      const flags = Gates.inspect(p,[{check,drift,at:1.25,what:'Measured difference'}]);
      assert.ok(flags.some(f => f.book === id && f.rule === r.rule && f.at === 1.25 && f.fix));
    }
  }
  const empty = structuredClone(p); delete empty.books[id];
  assert.deepEqual(Gates.inspect(empty).map(f => [f.rule,f.at]),p.books[id].decisions.map(d => [d.rule,d.at]));
  p.books[id].decisions.push({rule:'unknown-rule',at:'reel',choice:'Keep it',why:'because'});
  assert.match(Gates.inspect(p)[0].what,/Unknown/);
  p.books[id].version = 'outdated';
  assert.match(Gates.inspect(p)[0].what,/version/);
}

// Keep each shipped book named so a missing skill fails its own case.
for (const id of [
  'cashvertising', 'designing-with-type', 'edit-better',
  'grammar-of-the-edit', 'graphic-design-bible', 'in-the-blink-of-an-eye',
  'made-to-stick', 'motion-design-toolkit', 'reel-craft',
  'the-visual-story', 'typography-principle', 'visual-design',
]) test(id, () => checkBook(id));
