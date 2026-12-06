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
  // the hook opens on "Um,": the "Um," goes, the hook stays, on the page's Best marks and in the full edit
  assert.ok(inside(full, 0.8, 3.16) && full.ranges[0][0] >= 0.4, 'the opening hook stays: ' + JSON.stringify(full.ranges));
  assert.strictEqual(PZ.build(CUT.lines(w)).pieces[0].category, 'hook');
  assert.strictEqual(PZ.categoryOf({ text: 'Um, stop scrolling if your videos get no views.', start: 0, end: 3 }, 0, 3), 'hook');
  assert.strictEqual(PZ.categoryOf({ text: 'Uh...', start: 0, end: 1 }, 2, 3), 'aside', 'a line that is only a filler is still an aside');
});
t('real words that look like fillers are never trimmed: "ER.", "35mm.", "M&M", "mm"', () => {
  for (const [line, last] of [['Last year I ended up in the ER.', 'ER.'], ['I shot this whole reel on a 35mm.', '35mm.'], ['I really love M&M', 'M&M'], ['The lens on this one is 35 mm', 'mm'], ['Er, that was the day I ended up in the ER.', 'ER.']]) {
    const w = say(line, 0.4, 2.6), end = w[w.length - 1][1];
    for (const c of CUT.candidates(w, CUT.defaultsFor(3), { duration: 3 })) {
      assert.ok(c.ranges[0][0] <= 0.4 && c.ranges[c.ranges.length - 1][1] >= end, `${line}: ${JSON.stringify(c.ranges)} cuts a word`);
      assert.ok(c.text.endsWith(last) && c.text.startsWith(line.split(' ')[0]), c.text);
    }
    assert.ok(!CUT.marks(w).some(m => m.type === 'filler'), line);
  }
  for (const f of ['um', 'Uh...', 'Umm,', 'erm', 'Hmm.', 'ah']) assert.ok(CUT.isFiller(f), f);
  for (const f of ['ER', 'er', 'mm', '35mm', 'M&M', 'a.h', 'uh-oh', 'hmm2']) assert.ok(!CUT.isFiller(f), f);
});
t('fillers spoken back to back with the next word: the clip opens after the "Um" and ends before the "uh"', () => {
  // word times as Whisper gives them: 30 ms between "Um" and "this", 20 ms before the "uh."
  const w = [[0.5, 0.9, 'Um'], ...say('this is the one trick that doubled my views', 0.93, 3.3), [3.28, 3.6, 'uh.'], ...say('Follow for the next one.', 4.4, 5.8)];
  const body = w[9][1]; // the end of "views"
  for (const out of [{ kind: 'full' }, { kind: 'clips', clips: 2, clipSeconds: 3 }, { kind: 'full', goal: 'ad', adCuts: true }]) {
    const cs = CUT.candidates(w, { ...CUT.defaultsFor(6), ...out }, { duration: 6 }); assert.ok(cs.length, JSON.stringify(out));
    for (const c of cs) for (const [a, b] of c.ranges) for (const f of [w[0], w[10]])
      assert.ok(b <= f[0] || a >= f[1], `${c.id} ${a}-${b} plays part of "${f[2]}" (${f[0]}-${f[1]})`);
  }
  const full = CUT.candidates(w, CUT.defaultsFor(6), { duration: 6 }).find(c => c.id === 'full');
  assert.ok(inside(full, 0.93, body), 'the line itself is whole: ' + JSON.stringify(full.ranges));
});
t('a middle line longer than the length still gets in when it is the first one: a clip needs a body', () => {
  // a 3 s hook, a 28 s list and a call to action in a 36 s take
  const L3 = 'Follow for the repo.', w = [...say(L1, 0.4, 3.5), ...say(L2.replace(', so follow for the repo', ''), 4.2, 32.2), ...say(L3, 33, 34.6)], o36 = CUT.defaultsFor(36);
  const best = PZ.choose(PZ.build(CUT.lines(w), { goal: o36.goal }).pieces, CUT.bestRange(o36));
  assert.deepStrictEqual(best.ids, ['l1', 'l2', 'l3']);
  const full = CUT.candidates(w, o36, { duration: 36 }).find(c => c.id === 'full');
  assert.ok(inside(full, 0.4, 3.46) && inside(full, 4.2, 32.16) && inside(full, 33, 34.56) && full.seconds > 30, JSON.stringify(full.ranges));
});
t('bestRange: the one length rule for the Best lines', () => {
  assert.deepStrictEqual(CUT.bestRange({ ...CUT.defaultOutput(), format: 'short', length: 'medium' }), { min: 30, max: 60 });
  assert.deepStrictEqual(CUT.bestRange({ ...CUT.defaultOutput(), format: 'long', length: 'long' }), { min: 900, max: 900 * 1.33 });
});
t('a line you moved to Aside on Best lines leaves the full edit', () => {
  const full = CUT.candidates(words, o, { duration: DUR, cats: { l2: 'aside' } }).find(c => c.id === 'full');
  assert.ok(full.ranges.every(([, y]) => y < 4.2), JSON.stringify(full.ranges));
});
// lap4a and lap5c: the planned ending "Comment FREEDOM" is 0.52 s long, and the Best lines left out every line under 0.8 s, so the first cut stopped at 13.3 s.
// Replayed on a bakery script: a planned line and the last line said are always in what a draft is made from
const B1 = 'We bake every loaf by hand before the sun comes up.', B2 = 'The crust takes three slow hours in a stone oven.', B3 = 'Rosa and I just set the recipe.', B4 = 'Want bread like this at home?', B5 = 'Comment LOAF.';
const bake = [...say(B1, 0.1, 3.2), ...say(B2, 3.7, 6.6), ...say(B3, 7.1, 9.2), ...say(B4, 9.7, 11.4), ...say(B5, 11.9, 12.42)], BD = 12.9;
t('lap5c: the ask that ends the take is in the Best lines and the full edit, however short it is', () => {
  const o2 = CUT.defaultsFor(BD), full = CUT.candidates(bake, o2, { duration: BD }).find(c => c.id === 'full');
  assert.ok(inside(full, 11.9, 12.38), 'Comment LOAF is kept: ' + JSON.stringify(full.ranges));
  const L = CUT.lines(bake), r = CUT.range(o2); assert.ok(PZ.choose(PZ.build(L, { goal: o2.goal }).pieces, { min: r[0], max: r[1] }).ids.includes('l5'), 'and in the Best lines');
});
const KL = await import('../kit/studio/kept-lines.mjs').catch(() => null), { readFileSync } = await import('fs');
t('lap5c: a planned line and the last line said are added back to the pieces of a draft when the kept part left them out', () => {
  assert.ok(KL, 'kit/studio/kept-lines.mjs');
  const pieces = [{ kind: 'cut', id: 'full', ranges: [[0, 6.7]] }], plan = [{ said: B1 }, { said: 'Rosa and I just set the recipe.' }];
  const r = KL.keep(pieces, { words: bake, dur: BD, plan });
  assert.deepStrictEqual(r.added.map(x => x.said), [B3, B5], JSON.stringify(r.added));
  assert.ok(inside(pieces[0], 7.1, 9.16) && inside(pieces[0], 11.9, 12.38), 'in its place in the take: ' + JSON.stringify(pieces[0].ranges));
  assert.ok(pieces[0].ranges.every(([a, b], i, R) => b > a && (!i || a > R[i - 1][1])), 'in order, each range on its own');
  assert.deepStrictEqual(KL.keep(pieces, { words: bake, dur: BD, plan }).added, [], 'once is enough');
  const lines = readFileSync(new URL('../kit/studio/server.mjs', import.meta.url), 'utf8');
  assert.match(lines, /KEPT\.keep\(/, 'the pieces of every draft go through it (kit/studio/server.mjs comboOf)');
});
console.log(`\ncut-best-lines: ${n} tests passed`);
