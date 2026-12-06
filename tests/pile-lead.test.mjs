// In: the spoken words and timings of short piles and clusters on a pottery lesson.
// Out: checks at every title frame through the shared exit, including individually timed words.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { findChrome } from '../kit/chrome.mjs';
import onset from '../kit/word-onset/index.cjs';

const {group, shareExit} = (await import('../kit/pile-lead.cjs')).default;
const hero = {a: 1, z: 2, size: 200, key: true};
const first = {a: 0, z: 2, size: 65};
assert.deepEqual(group([first, {a:.25, z:.6, size:70}, hero], 2), [[0,.25],[.6,1]]);
assert.equal(first.a, .25);
assert.equal(hero.a, 1);
assert.deepEqual(group([{a:0, z:2, size:200}, hero], 2), [], 'a full-sized first item still leads');
const placed = [
  {a:0, z:.3, size:65, e:{stay:.3, place:'left'}},
  {a:.2, z:1e9, size:70, e:{at:[.3,.3]}},
  {a:.3, z:.8, size:180, e:{stay:.5}},
  {a:.5, z:1.4, size:200, key:true}
];
shareExit(placed, 2, w => w.size);
assert.deepEqual(placed.map(w => w.z), [1.4, 1.4, .8, 1.4], 'placed partners share the hero hold and another large word keeps its exit');
console.log('ok the lead keeps company even when a word has its own exit');
for (const build of ['cluster', 'pile']) {
  const words = [[.4, .6, 'the'], [.75, 1, 'wheel']];
  const flip = {mode: 7, start: .4, end: 2, text: 'the wheel', words, build, key: 'wheel'};
  assert.deepEqual(onset.hookFirst({flips: [flip]}), [], 'the opening hook preserves the small lead');
  assert.equal(onset.hookFirst({flips: [{...flip, key: 'the'}]}).length, 1, 'a hero-first hook still opens the reel');
}

try { findChrome(); } catch { console.log('no Chrome to draw pile onsets'); process.exit(0); }
const dir = mkdtempSync(join(tmpdir(), 'pile-lead-'));
try {
  const cases = [
    ['cluster', ['the', 'wheel'], 1],
    ['pile', ['the', 'wheel'], 1],
    ['cluster', ['on', 'the', 'wheel'], 2],
    ['pile', ['on', 'the', 'wheel'], 2],
    ['cluster', ['wheel', 'at', 'rest'], 0]
  ];
  const flips = cases.map(([build, phrase, key], i) => {
    const start = 2.5*i, words = phrase.map((w,j) => [start + .5*j, start + .5*j + .25, w]);
    const each = phrase.map((_, j) => ({i:j, stay:j === key ? 1 : .25 + j * .15}));
    return { mode: 7, phrase: true, start, end: start + 2.25, build, key: phrase[key], words, each, text: phrase.join(' ') };
  });
  writeFileSync(join(dir,'cut.json'), '{"segs":[]}');
  writeFileSync(join(dir,'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ fonts:'anton', titleEntrance:'none', titleFlicker:false, flips }));
  execFileSync(process.execPath, [fileURLToPath(new URL('../kit/render.mjs', import.meta.url)), String(flips.at(-1).end)], {
    cwd: dir, env: { ...process.env, SHOWN:'only', THEME:'neutral', TEXTCHECK:'0', FACECHECK:'0', WORDCHECK:'0' }
  });
  const {words, fps} = JSON.parse(readFileSync(join(dir,'shown.json')));
  for (const [i, flip] of flips.entries()) {
    const title = words.filter(w => w.kind === 'title' && w.at === flip.start);
    assert.deepEqual(title.map(w => w.w.toLowerCase()).sort(), flip.words.map(w => w[2]).sort(), 'every word appears');
    const big = title.find(w => w.w.toLowerCase() === flip.key);
    const onset = flip.words[cases[i][2]][0];
    assert.ok(Math.abs(big.a/fps - onset) <= 2/fps, 'the big word stays on its own onset');
    for (let f = Math.ceil(flip.start*fps); f < big.a; f++) {
      const up = title.filter(q => q.a <= f && f < q.b);
      assert.notEqual(up.length, 1, flip.build + ' shows ' + up.map(w => w.w) + ' alone at ' + f/fps);
    }
    if (cases[i][2] === 2) assert.ok(title.filter(q => q.a < big.a).length === 2, 'the two-word lead still builds before the hero');
    assert.ok(title.every(w => w.b === big.b), flip.build + ' clears the whole phrase on one frame');
    const clear = Math.max(...flip.each.map((e, j) => flip.words[j][0] + e.stay));
    assert.ok(Math.abs(clear - big.b/fps) <= 2/fps, 'the group honors the longest hold');
  }
  console.log('ok every frame keeps the little words together, with the hero on its spoken word');
} finally { rmSync(dir, {recursive:true,force:true}); }
