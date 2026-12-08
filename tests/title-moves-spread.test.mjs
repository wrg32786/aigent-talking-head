// When no title can take an entrance (every one but the last already has one), give() leaves the titles as they were instead of throwing on can[0].
// Run: node tests/title-moves-spread.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { createRequire } from 'module';

const TM = createRequire(import.meta.url)('../kit/title-moves.cjs');
const title = (text, at, o = {}) => ({ start: at, end: at + 1.6, mode: 7, text, build: 'word', words: [[at, at + 0.2, text]], ...o });
const caps = () => ({ flips: [title('one', 0.2, { entrance: 'drop' }), title('two', 3, { entrance: 'drop' }), title('three', 6, { entrance: 'drop' }), title('last', 9)] });

const c = caps(), before = JSON.stringify(c);
assert.deepStrictEqual(TM.give(c, { moves: 0.5, low: 0 }), [], 'nothing given');
assert.strictEqual(JSON.stringify(c), before, 'titles as they were');
// room for one title only, asked for two: one moves, no NaN index
const one = caps(); one.flips[3].entrance = 'drop'; delete one.flips[1].entrance;
assert.deepStrictEqual(TM.give(one, { moves: 1, low: 0 }).map(f => f.text), ['two']);
console.log('ok title-moves: no candidate title, or room for one, never throws');
