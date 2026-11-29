// How drawn cards move (kit/studio/card-motion.cjs, kit/brain.json "motion"), and the sounds on what they do.
// - no kind uses the browser's default ease or a constant speed (type-on and the slow move on a still are the two allowed cases)
// - springs: the calm one never passes 1, the punchy one overshoots under 10 percent, no kind on the no-overshoot list gets one
// - steps: "at" sets when each part arrives, the rest keep the kind's own order; events are those same times
// - a content swap: the new part starts after the old has left
// - a card's key: the same card always has the same key, and anything that changes its frames changes it
// - sounds: at most 3 a card, quieter, none on a question line, quiet after the biggest reveal, yours still win, the cap holds
// - the living hold: a card over 1.5 s is pushed slowly to 1.007 after its frames are taken, every frame a little further
// - with Chrome: "at" lands a part on its time, any time gives the same bytes in any order,
//   the shell moves no kind's layout, and a card that reaches outside itself fails with a clear message
// Run: node tests/card-motion.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { existsSync, rmSync } from 'fs';
import { spawnSync, execFileSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const CM = require('../kit/studio/card-motion.cjs'), SM = require('../kit/sfx-map.cjs'), SFX = require('../kit/sfx-plan.cjs'), M = CM.MOTION;
const MAKE = await import('../kit/studio/broll-make.mjs'), { SAMPLES } = await import('../kit/card-sheet.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const KINDS = Object.keys(SAMPLES), kindCss = h => h.split('/*kind*/')[1].split('</style>')[0];
const noSprings = css => css.replace(/@keyframes sp\w*\{(?:[^{}]*\{[^{}]*\})*\}/g, ''); // a spring's stops are joined by straight runs, by design

await t('a sample of every card kind but html and still', () => { assert.deepStrictEqual(KINDS.slice().sort(), MAKE.KINDS.filter(k => k !== 'html' && k !== 'still').sort()); });

await t('no kind uses the default ease or a constant speed; type-on steps', () => {
  for (const k of KINDS) for (const energy of CM.ENERGIES) {
    const h = MAKE.html({ kind: k, ...SAMPLES[k], energy }), css = kindCss(h);
    assert.ok(!/\bease(-in|-out|-in-out)?\b/.test(h), `${k}: no ease anywhere on the page`);
    assert.ok(!/\blinear\b(?!-gradient)/.test(noSprings(css)), `${k}: no linear in the kind's own CSS`);
    for (const decl of css.match(/animation:[^;}]+/g) || []) for (const one of decl.slice(10).split(/,(?![^(]*\))/)) assert.ok(/^sp\w*\b/.test(one.trim()) || /var\(--(enter|exit|move|drift|snap)\)|steps\(/.test(one), `${k}: "${one.trim()}" names its curve`);
  }
  assert.ok(/steps\(/.test(kindCss(MAKE.html({ kind: 'terminal', ...SAMPLES.terminal }))) && /steps\(/.test(kindCss(MAKE.html({ kind: 'kinetic', words: ['Go'], style: 'type' }))), 'type-on steps');
  for (const bad of [{ energy: 'wild' }, { plate: 'lava' }]) assert.throws(() => MAKE.html({ kind: 'quote', text: 'x', ...bad }), e => e.code === 400);
});

await t('springs: calm never passes 1, punchy overshoots under 10 percent, the no-overshoot kinds get none', () => {
  const peak = name => Math.max(...CM.springStops(name).map(([, v]) => v)), fine = name => Math.max(...Array.from({ length: 300 }, (_, i) => CM.springAt(M.spring[name], i / 200)));
  assert.strictEqual(M.spring.settle.ratio, 0.95); assert.ok(peak('settle') <= 1, 'ratio 0.95: ' + peak('settle'));
  assert.strictEqual(M.spring.impact.ratio, 0.65); assert.ok(peak('impact') > 1 && fine('impact') < 1.1, 'ratio 0.65: ' + fine('impact'));
  for (const name of Object.keys(M.spring)) { const st = CM.springStops(name); assert.ok(M.spring[name].ratio >= 0.55); assert.strictEqual(st.length, 13); assert.deepStrictEqual([st[0], st[12]], [[0, 0], [100, 1]]); }
  assert.ok(Math.abs(CM.springAt({ hz: 2, ratio: 1 }, 2) - 1) < 0.001, 'a ratio of 1 does not break it');
  for (const k of KINDS) for (const energy of CM.ENERGIES) { const h = MAKE.html({ kind: k, ...SAMPLES[k], energy }); if (M.noOvershoot.includes(k)) assert.ok(!/@keyframes sp|animation:sp/.test(h), k + ': no spring'); }
  for (const k of ['list', 'diagram', 'versus', 'mockup', 'emoji']) assert.ok(/@keyframes sp\w*\{0%\{transform:/.test(MAKE.html({ kind: k, ...SAMPLES[k] })), k + ': a spring, as stops on the transform');
  assert.ok(/scale\(1\.0\d+\)/.test(MAKE.html({ kind: 'diagram', ...SAMPLES.diagram, energy: 'punchy' })) && !/scale\(1\.0\d+\)/.test(MAKE.html({ kind: 'diagram', ...SAMPLES.diagram, energy: 'calm' })), 'punchy overshoots, calm does not');
  for (const k of ['counter', 'chart', 'quote', 'headline']) assert.ok(M.noOvershoot.includes(k), k);
});

await t('entrances: scaled by the energy, never over 40 percent of the card', () => {
  const [c, s, p] = CM.ENERGIES.map(e => CM.timing(e, 8)); assert.ok(c.item > s.item && s.item > p.item); assert.strictEqual(s.item, M.enter.item);
  for (const e of CM.ENERGIES) for (const secs of [1, 1.5, 3, 8]) { const tm = CM.timing(e, secs); for (const k of ['accent', 'item', 'hero']) assert.ok(tm[k] <= secs * 0.4 + 0.001, `${e} ${secs} ${k}`); assert.ok(tm.count >= 0.6 && tm.count <= 1.5); }
});

await t('steps: "at" sets a part, the rest keep their order; events are the same times', () => {
  const list = { kind: 'list', items: ['a', 'b', 'c', 'd'], seconds: 4 };
  assert.deepStrictEqual(CM.stepsOf({ ...list, at: [0.5, 1.2, 2, 3.1] }), [0.5, 1.2, 2, 3.1]);
  const mixed = CM.stepsOf({ ...list, at: [null, 2.5] }); assert.strictEqual(mixed[1], 2.5); assert.ok(mixed[2] > 2.5 && mixed[3] > mixed[2], 'a part with no time waits for the one before: ' + mixed);
  assert.ok(CM.stepsOf({ ...list, at: [9, 9, 9, 9] }).every(x => x === 3.7), 'held inside the card');
  for (const k of KINDS) { const st = CM.stepsOf({ kind: k, ...SAMPLES[k], seconds: 3 }); assert.ok(st.length >= 2, k + ': 2 or more parts'); st.forEach((x, i) => assert.ok(x >= 0 && x <= 2.7 && (!i || x >= st[i - 1]), `${k}: ${st}`)); }
  const ev = CM.eventsOf({ ...list, at: [0.5, 1.2, 2, 3.1] }); assert.deepStrictEqual(ev.map(e => e.at), [0.5, 1.2, 2, 3.1]); assert.ok(ev.every(e => e.kind === 'step'));
  assert.deepStrictEqual(CM.eventsOf({ kind: 'counter', to: 40, seconds: 3 }).map(e => e.kind), ['count', 'land']);
  assert.deepStrictEqual(CM.eventsOf({ kind: 'code', code: 'a\nb' }), [], 'code is silent');
  for (const k of KINDS) for (const e of CM.eventsOf({ kind: k, ...SAMPLES[k] })) assert.ok(['step', 'count', 'land', 'reveal'].includes(e.kind) && M.sfx.sounds[e.kind], k);
  const c = CM.stepsOf({ kind: 'counter', to: 5, seconds: 4 }); assert.ok(c[1] >= c[0] + 0.6, 'the label waits for the count');
});

await t('the sheet tool: the words said between two frames', async () => {
  const { wordsIn } = await import('../kit/card-sheet.mjs'), W = [{ start: 1, end: 1.2, word: 'Block' }, { start: 1.3, end: 1.6, word: 'mornings.' }, { start: 2.4, end: 2.7, word: ' Second,' }];
  assert.deepStrictEqual([wordsIn(W, 0.8, 1.5), wordsIn(W, 1.5, 2.4), wordsIn(W, 2.4, 3)], ['Block mornings.', 'Second,', '']);
});

await t('a swap: the old part has left before the new one starts', () => {
  const w = CM.swap(1); assert.ok(w.inAt >= w.outAt + M.swap.out + M.swap.delay - 0.001); assert.ok(/var\(--exit\)/.test(w.out) && /var\(--enter\)/.test(w.in));
});

await t('a card key: the same card has the same key, and what changes its frames changes the key', () => {
  const a = { kind: 'list', items: ['a', 'b'], accent: '#5ad1ff' }, key = MAKE.keyOf(a);
  assert.ok(/^card-[0-9a-f]{12}$/.test(key));
  assert.strictEqual(MAKE.keyOf({ accent: '#5ad1ff', items: ['a', 'b'], kind: 'list' }), key, 'field order');
  assert.strictEqual(MAKE.keyOf({ ...a, seconds: 3, aspect: '9:16', theme: 'dark', energy: 'standard' }), key, 'the defaults, spelled out');
  for (const ch of [{ accent: '#ff0000' }, { seconds: 4 }, { aspect: '1:1' }, { theme: 'light' }, { energy: 'calm' }, { items: ['a', 'c'] }, { at: [0.5, 1] }]) assert.notStrictEqual(MAKE.keyOf({ ...a, ...ch }), key, JSON.stringify(ch));
});

await t('card sounds: at most 3 a card, quieter, none on a question, quiet after the biggest reveal', () => {
  const ev = (...ks) => ks.map((kind, i) => ({ at: 0.2 + i * 0.5, kind }));
  const placed = [{ at: 4, slot: { cls: 'list', score: 0.6, events: ev('step', 'step', 'step', 'step', 'step') } }, { at: 12, slot: { cls: 'question', score: 0.9, events: ev('land') } },
    { at: 16, slot: { cls: 'number', takeover: true, score: 0.5, events: ev('count', 'land') } }, { at: 22, slot: { cls: 'hook', takeover: true, score: 0.2, events: ev('land') } }, { at: 30, slot: { cls: 'story' } }];
  const hits = SM.cardHits(placed);
  assert.deepStrictEqual(hits.map(h => h.t), [4.2, 4.7, 5.2, 16.2, 16.7, 22.2], 'three from the list, none from the question');
  for (const h of hits) { const s = SFX.lookup(h.id); assert.ok(s && h.auto && h.card, h.id); assert.ok(h.gain < s.gain, 'quieter than the sound as shipped'); assert.ok(h.gain < SFX.lookup(SM.MAP.transition).gain, 'quieter than a transition'); }
  assert.deepStrictEqual(hits.filter(h => h.quiet).map(h => [h.t, h.quiet]), [[16.7, 1.5]], 'only the strongest takeover asks for quiet, from its last sound');
  assert.deepStrictEqual(SM.capHits(hits.map(h => ({ t: h.t, kind: 'card', p: h })), { minGap: 0, per10: 99 }).filter(e => !e.keep), [], 'the quiet never drops the big card\'s own sounds');
  assert.deepStrictEqual(SM.cardHits([{ ...placed[0], dur: 1 }]).map(h => h.t), [4.2, 4.7], 'a trimmed card: no sound after it has left');
  assert.deepStrictEqual(SM.cardHits([]), []);
});

await t('the cap: quiet after the reveal drops auto sounds and keeps yours; minGap and per10 hold', () => {
  const E = (t, o = {}) => ({ t, kind: 'pop', manual: false, p: {}, ...o });
  const kept = evs => SM.capHits(evs).filter(e => e.keep).map(e => e.t);
  assert.deepStrictEqual(kept([E(10, { p: { quiet: 1.5 } }), E(10.7), E(11.4, { manual: true }), E(11.2, { kind: 'whoosh' }), E(12)]), [10, 11.4, 12], 'auto sounds wait 1.5 s, a placed one plays');
  assert.deepStrictEqual(kept([E(1), E(1.1), E(1.4)]), [1, 1.4], 'minGap');
  assert.strictEqual(kept(Array.from({ length: 12 }, (_, i) => E(1 + i * 0.5))).length, 6, 'per10');
  assert.deepStrictEqual(kept([E(5), E(5.1, { manual: true })]), [5.1], 'a sound you placed beats a card sound');
  assert.strictEqual(SM.kindOf(M.sfx.sounds.step), 'pop');
});

const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
await t('the living hold: only on a card over 1.5 s, and it never steps or freezes', () => {
  assert.strictEqual(CM.holdFilter(1.5, 36), null); assert.strictEqual(CM.holdFilter(1, 24), null); assert.ok(/^perspective=/.test(CM.holdFilter(2, 48)));
  if (!ffmpeg) return console.log('  (the frames of the hold need ffmpeg)');
  const md5 = String(spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=540x960:r=24', '-vf', `trim=end_frame=1,loop=47:1:0,setpts=N/24/TB,${CM.holdFilter(2, 48)}`, '-frames:v', '48', '-f', 'framemd5', '-']).stdout).split('\n').filter(l => /^0,/.test(l)).map(l => l.split(',').pop().trim());
  assert.strictEqual(md5.length, 48); assert.strictEqual(new Set(md5).size, 48, 'every frame of one held picture is a little further in');
  assert.notStrictEqual(md5[33], md5[47], 'the frame at 70 percent is not the last frame');
});

let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome on this computer */ }
if (chrome && existsSync(chrome)) {
  const browser = await MAKE.launch(), frames = (spec, times) => MAKE.frames(spec, times, { chrome: browser });
  // a small seeded random, so the times are the same on every run
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  try {
    await t('with Chrome: "at" lands the second part on its time (hidden at 1.0 s, there at 1.4 s)', async () => {
      for (const k of KINDS) {
        const spec = { kind: k, ...SAMPLES[k], seconds: 3 };
        const a = await frames({ ...spec, at: [0.5, 1.2] }, [1.0, 1.4]), b = await frames({ ...spec, at: [0.5, 2.7] }, [1.0, 1.4]);
        assert.ok(a[0].equals(b[0]), `${k}: at 1.0 s the second part is as hidden as one that comes at 2.7 s`);
        assert.ok(!a[1].equals(b[1]), `${k}: at 1.4 s the second part shows`);
      }
    });
    await t('with Chrome: any time gives the same bytes, in any order', async () => {
      for (const k of KINDS) {
        const times = Array.from({ length: 6 }, () => +(rnd() * 2.9).toFixed(3)), order = [3, 0, 5, 1, 4, 2];
        const a = await frames({ kind: k, ...SAMPLES[k], seconds: 3 }, [...times, ...order.map(i => times[i])]);
        order.forEach((i, j) => assert.ok(a[i].equals(a[6 + j]), `${k}: the frame at ${times[i]} s is the same after seeking away and back`));
      }
    });
    await t('with Chrome: the shell moves no kind\'s layout (every box within 2 px of the plain page)', async () => {
      const OLD = 'html,body{margin:0;width:100%;height:100%;overflow:hidden;font-family:Inter,\'Helvetica Neue\',Arial,sans-serif}body{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 8vmin;box-sizing:border-box}';
      const ctx = await browser.newContext({ viewport: { width: 540, height: 960 }, javaScriptEnabled: false, offline: true }), page = await ctx.newPage();
      const boxes = async h => { await page.setContent(h, { waitUntil: 'load' }); return page.evaluate(() => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = 990; } return [...document.querySelectorAll('body *:not(svg.gr):not(svg.gr *)')].map(e => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }); }); };
      for (const k of KINDS) {
        const h = MAKE.html({ kind: k, ...SAMPLES[k], seconds: 1 }), shell = h.split('/*shell*/')[1].split('/*kind*/')[0];
        const plain = h.replace(shell, OLD + (shell.match(/:root\{[^}]*\}/) || [''])[0] + (shell.match(/@property[\s\S]*$/) || [''])[0]).replace(/<svg class="gr"[\s\S]*?<\/svg>/, '');
        const a = await boxes(h), b = await boxes(plain);
        assert.ok(a.length > 0 && a.length === b.length, k);
        a.forEach((r, i) => r.forEach((v, j) => assert.ok(Math.abs(v - b[i][j]) <= 2, `${k}: box ${i} moved ${Math.abs(v - b[i][j]).toFixed(1)} px`)));
      }
      await ctx.close();
    });
    if (ffmpeg) await t('with Chrome: a 2 s card renders with the hold on, and comes back with its events and its key', async () => {
      const spec = { kind: 'list', ...SAMPLES.list, seconds: 2, at: [0.3, 0.9, 1.4] }, r = await MAKE.make(spec);
      const count = parseInt(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', r.file]).toString(), 10); rmSync(r.file, { force: true });
      assert.strictEqual(count, 48); assert.deepStrictEqual(r.events.map(e => e.at), [0.3, 0.9, 1.4]); assert.strictEqual(r.key, MAKE.keyOf(spec));
    });
    await t('with Chrome: a card that reaches outside itself fails with a clear message', async () => {
      await assert.rejects(() => frames({ kind: 'html', html: '<img src="https://example.invalid/a.png"><p>hi</p>' }, [0.5]), e => e.code === 400 && /did not draw cleanly: it tried to load https:\/\/example\.invalid/.test(e.message));
      assert.strictEqual((await frames({ kind: 'html', html: '<p>hi</p>' }, [0.5])).length, 1, 'a clean scene still draws');
    });
  } finally { await browser.close(); }
} else console.log('skip the frame tests (need Chrome)');

console.log(`\ncard-motion: ${n} tests passed`);
