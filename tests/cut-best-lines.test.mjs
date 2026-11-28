// The default clip on the Cut step comes from the Best lines (user test, finding 7): a 3 s hook, a 21 s list and a
// trailing "Uh..." gave a 4 s full edit of the hook plus "Uh...", while "What to make" said "~23 s".
//   node tests/cut-best-lines.test.mjs
import assert from 'assert';
import * as CUT from '../kit/studio/cut.mjs';
import * as PZ from '../kit/studio/pieces.mjs';

let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
// words as [start, end, text], spoken back to back from t0
const say = (text, t0, t1) => { const ws = text.split(' '), d = (t1 - t0) / ws.length; return ws.map((w, i) => [+(t0 + i * d).toFixed(2), +(t0 + (i + 1) * d - 0.04).toFixed(2), w]); };
const L1 = 'Every effect in this reel lands the second I say its name.';
const L2 = 'Zoom punch, glass card, light leak, whip pan, film grain, split screen, title behind my head, beat sync, speed ramp, colour pop, number pop, lower third, news strap, and that is all of them, so follow for the repo.';
const words = [...say(L1, 0.4, 3.5), ...say(L2, 4.2, 25.1), [26.4, 26.9, 'Uh...']];
const DUR = 27.5, o = CUT.defaultsFor(DUR);
const inside = (c, a, b) => c.ranges.some(([x, y]) => x <= a + 0.01 && y >= b - 0.01);

t('the full edit is the Best lines, in order: both spoken lines, no "Uh..."', () => {
  assert.strictEqual(o.kind, 'full');
  const full = CUT.candidates(words, o, { duration: DUR }).find(c => c.id === 'full');
  assert.ok(inside(full, 0.4, 3.46) && inside(full, 4.2, 25.06), JSON.stringify(full.ranges));
  assert.ok(full.ranges.every(([, y]) => y < 26.4), 'the trailing filler is out: ' + JSON.stringify(full.ranges));
  assert.ok(full.seconds > 23 && full.seconds < 26, 'seconds ' + full.seconds);
  // the same lines the Best marks show
  const lines = CUT.lines(words), r = CUT.range(o), best = PZ.choose(PZ.build(lines, { goal: o.goal }).pieces, { min: r[0], max: r[1] });
  assert.deepStrictEqual(best.ids, ['l1', 'l2']);
  assert.ok(Math.abs(best.seconds - full.seconds) < 1.5, `${best.seconds} vs ${full.seconds}`);
});
t('"What to make" says the length of the clip we found', () => {
  const full = CUT.candidates(words, o, { duration: DUR }).find(c => c.id === 'full');
  assert.strictEqual(CUT.summary(o, DUR, full.seconds), `Full edit: 1 short video (~${Math.round(full.seconds)} s), for organic`);
  assert.strictEqual(CUT.summary(o, DUR), 'Full edit: 1 short video (~23 s), for organic'); // before the clips are found: the target
});
t('no clip starts or ends on a filler, and every edge sits between words', () => {
  const w = [[0.1, 0.4, 'Um,'], ...say('this is the one trick that doubled my views.', 0.8, 3.2), [3.5, 3.8, 'uh'], ...say('Here is how you set it up in two minutes flat.', 4.8, 8), [8.6, 8.9, 'Um.'], ...say('Follow for the next one.', 9.6, 11)];
  for (const out of [{ kind: 'full' }, { kind: 'clips', clips: 3, clipSeconds: 6 }, { kind: 'full', split: true, seconds: 5 }, { kind: 'full', goal: 'ad', adCuts: true }]) {
    const cs = CUT.candidates(w, { ...CUT.defaultsFor(11.5), ...out }, { duration: 11.5 }); assert.ok(cs.length, JSON.stringify(out));
    for (const c of cs) for (const [a, b] of c.ranges) {
      const inR = w.filter(x => x[1] > a && x[0] < b);
      assert.ok(inR.every(x => x[0] >= a && x[1] <= b), `${c.id}: a word is cut by ${a}-${b}`);
      assert.ok(!/^u[hm]\W*$/i.test(inR[0][2]) && !/^u[hm]\W*$/i.test(inR[inR.length - 1][2]), `${c.id} ${a}-${b}: ${inR[0][2]} ... ${inR[inR.length - 1][2]}`);
    }
  }
  const full = CUT.candidates(w, CUT.defaultsFor(11.5), { duration: 11.5 }).find(c => c.id === 'full');
  assert.ok(inside(full, 4.8, 7.96) && inside(full, 9.6, 10.96), 'whole sentences stay: ' + JSON.stringify(full.ranges));
});
t('a line you moved to Aside on Best lines leaves the full edit', () => {
  const full = CUT.candidates(words, o, { duration: DUR, cats: { l2: 'aside' } }).find(c => c.id === 'full');
  assert.ok(full.ranges.every(([, y]) => y < 4.2), JSON.stringify(full.ranges));
});
console.log(`\ncut-best-lines: ${n} tests passed`);
