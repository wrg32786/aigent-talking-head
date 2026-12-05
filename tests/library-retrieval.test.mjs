// Retrieval of the creator library: closest(brief) is stable, explains itself and follows what the person asked for.
// Run: node tests/library-retrieval.test.mjs   (npm run check runs it too)
import assert from 'assert';
import * as LIB from '../kit/library/index.mjs';
const t = (name, fn) => { fn(); console.log('ok ' + name); };
const ids = (b, n) => LIB.closest(b, { n }).map(x => x.id);

t('closest returns n results, best first, each with a score and reasons', () => {
  const r = LIB.closest({ topics: 'gear review', energy: 'calm' }, { n: 3 });
  assert.strictEqual(r.length, 3);
  for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].score >= r[i].score);
  for (const x of r) { assert.ok(x.score >= 0 && x.score <= 1); assert.ok(Array.isArray(x.why) && x.why.length); assert.ok(x.recipe.id === x.id); }
});

t('the same brief gives the same answer every time', () => {
  const b = { topics: ['AI tools', 'list'], text: 'five tools that save an hour', density: 'dense' };
  assert.deepStrictEqual(ids(b, 5), ids(b, 5));
  assert.deepStrictEqual(ids(b, 5), ids({ ...b }, 5));
});

t('n is clamped to 1..8 and a missing n gives 3', () => {
  assert.strictEqual(LIB.closest({ topics: 'ai' }, { n: 0 }).length, 3);
  assert.strictEqual(LIB.closest({ topics: 'ai' }, { n: 99 }).length, 8);
  assert.strictEqual(LIB.closest({ topics: 'ai' }).length, 3);
  assert.strictEqual(LIB.closest({ topics: 'ai' }, { n: 1 }).length, 1);
});

t('asking for a creator style puts that creator first', () => {
  const r = LIB.closest({ topics: 'advice talk', style: 'kalyl' }, { n: 3 });
  assert.ok(r.every(x => x.recipe.source.account === 'kalylsfilms'), 'all three are kalylsfilms');
  assert.ok(LIB.closest({ topics: 'ai', style: 'sebintel' }, { n: 1 })[0].recipe.source.account === 'sebintel');
});

t('what the person asked for moves the result', () => {
  assert.strictEqual(ids({ topics: 'dense kinetic text', asks: 'lime' }, 1)[0], 'seed-david-garcia/DfcnXbpOozx');
  const quiet = LIB.closest({ topics: 'quiet cinematic training video', asks: 'no text' }, { n: 1 })[0];
  assert.strictEqual(quiet.id, 'kalylsfilms/DfiRoIMP3D5');
  assert.ok(quiet.why.length);
});

t('with no style asked, the top results do not all come from one creator', () => {
  const r = LIB.closest({ topics: 'ai tools' }, { n: 5 });
  assert.ok(new Set(r.map(x => x.recipe.source.account)).size >= 2);
});

t('an empty brief still answers, and list() describes every recipe', () => {
  assert.strictEqual(LIB.closest({}, { n: 2 }).length, 2);
  const l = LIB.list();
  assert.strictEqual(l.length, 27);
  for (const x of l) assert.ok(x.id && x.skill && x.summary && ['calm', 'medium', 'fast'].includes(x.energy) && ['sparse', 'medium', 'dense'].includes(x.density));
});
