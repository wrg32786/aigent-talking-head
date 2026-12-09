// The pacing engine of the B-roll brain (kit/brain.cjs) and what Studio sets before a draft
// (kit/studio/brain-defaults.mjs). No network, no key, no Chrome.
// - for every content type in the three energies: no still stretch over the ceiling plus 1 s wherever a word gap
//   exists, the B-roll share under the band, takeovers inside the budget and apart, punch-ins spaced
// - the ceiling takes a graphic that fits a line before it takes a punch-in
// - pattern interrupts, the sound effect count and the music level follow the energy
// - a reference Look: Copy the look brings its numbers, an energy chosen by hand wins, Borrow changes nothing,
//   Recreate changes nothing yet
// - brainDefaults: fills only what you have not set, follows a new energy, and is off unless asked for
// Run: node tests/brain-pacing.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { readFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), FIX = join(ROOT, 'tests', 'fixtures', 'brain');
const require = createRequire(import.meta.url);
const B = require('../kit/brain.cjs'), SEC = require('../kit/sections.cjs'), CFG = require('../kit/brain.json');
const { brainDefaults } = await import('../kit/studio/brain-defaults.mjs'), C = await import('../kit/studio/core.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const OFFLINE = { network: false, agent: false, keys: {}, gen: { on: false } }, COVER = ['cutaway', 'takeover'];
const fixtures = Object.fromEntries(readdirSync(FIX).filter(f => f !== 'snapshots.json').map(f => { const x = JSON.parse(readFileSync(join(FIX, f), 'utf8')); const words = x.words.map(([start, end, word]) => ({ start, end, word })); return [x.id, { ...x, words, len: +(words[words.length - 1].end + 0.3).toFixed(3) }]; }));
const inputOf = (f, extra = {}) => ({ job: f.id, words: f.words, len: f.len, bounds: SEC.bounds(f.words, f.len), point: f.point, repo: { on: f.id === 'repo' }, can: OFFLINE, ...extra });
const shotsOf = p => [...p.overs, ...p.slots.map(s => ({ ...s.extra, start: s.start, end: s.end }))].sort((a, b) => a.start - b.start);
const rowOf = (p, f, id, cut = null) => B.check(p, cut, null, { words: f.words }).find(r => r.id === id);

await t('every type in the three energies: ceiling, share, takeovers and punch-in spacing hold', () => {
  for (const f of Object.values(fixtures)) for (const energy of B.ENERGIES) {
    const p = B.plan(inputOf(f, { energy })), sh = shotsOf(p), tag = `${f.id} ${energy}`, pace = p.pace;
    // the ceiling, worked out here by hand: every change on screen, then every word gap a punch-in could have used
    const ch = [0, ...sh.flatMap(s => (s.layout === 'over' ? [s.start] : [s.start, s.end])), ...p.punches.map(x => x.at), f.len].sort((a, b) => a - b);
    const gaps = f.words.slice(1).map((w, i) => (w.start - f.words[i].end >= B.MIN_QUIET ? (w.start + f.words[i].end) / 2 : null)).filter(x => x != null);
    ch.slice(1).forEach((e, i) => { const a = ch[i]; if (e - a <= pace.ceiling + 1 || sh.some(s => s.layout !== 'over' && s.start <= a + 0.001 && s.end >= e - 0.001)) return;
      const open = gaps.filter(g => g > a + 1.5 && g < e - 1.5 && g > 1 && g < f.len - 1 && !sh.some(s => COVER.includes(s.layout) && g > s.start - 0.3 && g < s.end + 0.3));
      assert.deepStrictEqual(open, [], `${tag}: ${a} to ${e} s is still for ${(e - a).toFixed(2)} s with a word gap free (ceiling ${pace.ceiling})`); });
    assert.ok(rowOf(p, f, 'brain-ceiling').ok && rowOf(p, f, 'brain-share').ok && rowOf(p, f, 'brain-takeovers').ok, tag + ': the check rows agree');
    assert.ok(p.stats.share <= Math.min(0.6, pace.share[1]) + 0.001, `${tag}: share ${p.stats.share} over ${pace.share[1]}`);
    const tk = sh.filter(s => s.takeover), max = pace.takeovers30[1] > 0 ? Math.max(1, Math.round(pace.takeovers30[1] * f.len / 30)) : 0;
    assert.ok(tk.length <= max, `${tag}: ${tk.length} takeovers, budget ${max}`); tk.forEach((s, i) => { if (i) assert.ok(s.start - tk[i - 1].end >= 4, `${tag}: takeovers 4 s apart`); });
    if (CFG.types[p.type].takeovers30[1] === 0) assert.strictEqual(tk.length, 0, tag + ': this type never takes the full screen');
    // punch-ins: 1.5 s clear of every other change, and the ones placed by meaning spaced by the energy's row
    for (const x of p.punches) assert.ok(ch.filter(c => c !== x.at && c > 0 && c < f.len).every(c => Math.abs(c - x.at) >= 1.499), `${tag}: the punch-in at ${x.at} holds 1.5 s`);
    const meant = p.punches.filter(x => x.why !== 'ceiling'); meant.forEach((x, i) => { if (i) assert.ok(x.at - meant[i - 1].at >= pace.punchEvery[0] - 0.001, `${tag}: punch-ins by meaning ${pace.punchEvery[0]} s apart`); });
    assert.strictEqual(p.punches.every(x => x.scale === pace.punchScale), true);
    assert.strictEqual(p.stats.interrupts, sh.filter(s => s.layout !== 'over').length); assert.ok(p.stats.sfx <= Math.round(pace.sfx30[1] * f.len / 30), tag + ': sounds inside the cap');
  }
});

await t('the ceiling takes a graphic that fits a line before a punch-in, and a faster energy changes the picture more often', () => {
  // the first 14 s: under 20 s no floor of shots runs first, so the ceiling is what places the graphic
  const words = fixtures.opinion.words.filter(w => w.end < 14), f = { ...fixtures.opinion, words, len: +(words[words.length - 1].end + 0.3).toFixed(3) }, p = B.plan(inputOf(f)), g = p.guards.filter(x => x.id === 'ceiling');
  assert.ok(g.length, 'a still stretch got a graphic: ' + JSON.stringify(p.guards));
  for (const x of g) { const s = shotsOf(p).find(y => y.beat === x.beat); assert.ok(s && s.layout === 'over' && s.score > 0.2, JSON.stringify(s)); }
  for (const id of ['educational', 'opinion', 'repo']) { const [calm, , punchy] = B.ENERGIES.map(energy => B.plan(inputOf(fixtures[id], { energy })));
    assert.ok(punchy.pace.ceiling < calm.pace.ceiling && punchy.stats.punches + punchy.stats.shots >= calm.stats.punches + calm.stats.shots, id); }
});

await t('pattern interrupts, sound effects and the music level follow the energy', () => {
  const [calm, std, punchy] = B.ENERGIES.map(e => B.paceOf('educational', e));
  assert.deepStrictEqual([calm, std, punchy].map(x => x.musicDb), [20, 18, 14]); assert.deepStrictEqual([calm, std, punchy].map(x => x.bedVol), [0.1, 0.126, 0.2]);
  assert.deepStrictEqual([calm, std, punchy].map(x => x.sfxCap.per10), [1, 2, 4]); assert.deepStrictEqual([calm, std, punchy].map(x => x.interrupts30), [[1, 1], [2, 3], [4, 6]]);
  // punchy wants 4 layout changes in 30 s: graphics over you that have a card become panels, with Chrome only
  const f = fixtures.educational, chrome = { ...OFFLINE, chrome: true }, a = B.plan(inputOf(f, { can: chrome })), b = B.plan(inputOf(f, { energy: 'punchy', can: chrome })), none = B.plan(inputOf(f, { energy: 'punchy', can: { ...OFFLINE, chrome: false } }));
  assert.ok(b.guards.some(x => x.id === 'interrupts') && b.stats.interrupts > a.stats.interrupts, JSON.stringify([a.stats, b.stats]));
  assert.ok(!none.guards.some(x => x.id === 'interrupts') && none.slots.length === 0, 'no Chrome, no card to trade up to');
  for (const s of b.slots) assert.ok(s.extra.fill.card && s.end - s.start >= 0.8 && (b.bounds.ctaStart == null || s.end <= b.bounds.ctaStart + 0.001));
  // too many: a key words panel goes back to a graphic over you; a list, a counter or a mockup never does
  const h = B.plan(inputOf(fixtures.howto, { energy: 'calm', can: chrome })); assert.ok(h.slots.length >= 1 && h.slots.every(s => ['counter', 'chart', 'list', 'versus', 'mockup', 'diagram'].includes(s.extra.type) || p0(h, s)), JSON.stringify(h.slots.map(s => s.extra.type)));
  function p0(p, s) { return p.beats[s.extra.beat - 1] && ['number', 'list', 'howto', 'contrast'].includes(p.beats[s.extra.beat - 1].cls) || s.extra.takeover || !!s.extra.fill.clip; }
});

await t('a reference Look: Copy brings its numbers, a chosen energy wins, Borrow and Recreate change nothing', () => {
  const f = fixtures.promo, chrome = { ...OFFLINE, chrome: true }, base = B.plan(inputOf(f, { can: chrome }));
  const look = { mode: 'copy', perMin: 6, share: 0.2, slots: [{ kind: 'full', dur: 2 }, { kind: 'panel', dur: 3 }], takeovers30: 0, punchEvery: 6 };
  const p = B.plan(inputOf(f, { can: chrome, look }));
  assert.strictEqual(p.energyBy, 'look'); assert.deepStrictEqual([p.pace.gap, p.pace.shotLen, p.pace.share, p.pace.takeovers30, p.pace.punchEvery], [10, 2.5, [0.1, 0.3], [0, 0], [6, 9]]);
  assert.strictEqual(p.stats.takeovers, 0, 'the look has no takeovers, so we add none'); assert.ok(base.stats.takeovers >= 1);
  const big = shotsOf(p).filter(s => s.layout !== 'over'); big.forEach((s, i) => { if (i) assert.ok(s.start - big[i - 1].start >= 6 - 0.001, 'B-roll as far apart as the look'); });
  assert.ok(big.length < shotsOf(base).filter(s => s.layout !== 'over').length, 'fewer than our own plan');
  // the hard rules are never the Look's to change
  assert.strictEqual(p.pace.faceOpen, base.pace.faceOpen); assert.deepStrictEqual(B.check(p, null, null, { words: f.words }).filter(r => !r.ok && r.id !== 'brain-count').map(r => r.id), []);
  assert.strictEqual(B.paceOf('promo', 'standard', { mode: 'copy', share: 0.9 }).share[1], 0.6, '60 percent at most, whatever the look does');
  // an energy you chose by hand wins over the Look
  const mine = B.plan(inputOf(f, { can: chrome, look, energy: 'punchy' })); assert.strictEqual(mine.energyBy, 'user'); assert.deepStrictEqual(mine.pace, B.paceOf('promo', 'punchy'));
  // Borrow a few parts: our numbers stand
  assert.strictEqual(JSON.stringify(B.plan(inputOf(f, { can: chrome, look: { ...look, mode: 'influence' } }))), JSON.stringify(base));
  // Recreate is not the brain's yet: it changes nothing until the PR that wires a Look, and then with the hard rules
  assert.strictEqual(JSON.stringify(B.plan(inputOf(f, { can: chrome, look: { mode: 'recreate', slots: [{ start: 0.2, end: 12, kind: 'full' }] } }))), JSON.stringify(base));
});

process.env.STUDIO_MODE = 'gated'; // Legacy drafts automatically apply the brain pace.
await t('brainDefaults: only what you have not set, it follows a new energy, and nothing with the brain turned off', () => {
  const was = process.env.STUDIO_BRAIN; process.env.STUDIO_BRAIN = '0'; // on by default since v2.0: off here to test Auto
  try {
    const fresh = () => C.defaultState(), set = s => [s.pace.tighten, s.music.energy, s.sound.cap];
    { const s = fresh(); assert.deepStrictEqual(brainDefaults(s), fresh(), 'no energy picked and the brain off: nothing changes'); }
    { const s = fresh(); assert.deepStrictEqual(C.applyPatch(s, { pace: { energy: 'punchy' } }).errs, []); assert.strictEqual(s.pace.energy, 'punchy');
      assert.ok(C.applyPatch(fresh(), { pace: { energy: 'loud' } }).errs.length, 'an unknown energy is refused');
      assert.deepStrictEqual(set(brainDefaults(s)), [0.25, 'high', 'off']);
      const a = C.compose(s).args; assert.strictEqual(a[a.indexOf('--energy') + 1], 'punchy'); assert.strictEqual(a[a.indexOf('--tighten') + 1], '0.25'); assert.ok(a.includes('--no-sfx-cap'));
      C.applyPatch(s, { pace: { energy: 'calm' } }); assert.deepStrictEqual(set(brainDefaults(s)), ['off', 'low', 'on'], 'what we filled follows the new energy');
      C.applyPatch(s, { pace: { energy: null } }); assert.ok(!('energy' in s.pace) && !C.compose(s).args.includes('--energy')); }
    // what you set yourself is never overwritten, in any energy
    for (const energy of B.ENERGIES) { const s = fresh(); C.applyPatch(s, { pace: { energy, tighten: 0.6, punch: 'off' }, music: { energy: 'mid' }, sound: { cap: 'off', sfx: 'off' } });
      brainDefaults(s); brainDefaults(s); assert.deepStrictEqual([s.pace.tighten, s.pace.punch, s.music.energy, s.sound.cap, s.sound.sfx], [0.6, 'off', 'mid', 'off', 'off'], energy); }
    { const s = fresh(); C.applyPatch(s, { pace: { energy: 'punchy' } }); brainDefaults(s); C.applyPatch(s, { pace: { tighten: 'off' } }); C.applyPatch(s, { pace: { energy: 'standard' } });
      assert.deepStrictEqual(set(brainDefaults(s)), ['off', 'auto', 'on'], 'a pacing you chose after our fill stays; the rest follows'); }
    { const s = fresh(); C.applyPatch(s, { pace: { energy: 'punchy' } }); brainDefaults(s); C.applyPatch(s, { sound: { cap: 'on' }, music: { energy: 'auto' } });
      brainDefaults(s); assert.deepStrictEqual(set(brainDefaults(s)), [0.25, 'auto', 'on'], 'a setting you put back after our fill is yours, on every later draft'); }
    { const s = fresh(); C.applyPatch(s, { pace: { energy: 'calm' } }); brainDefaults(s); C.applyPatch(s, { pace: { energy: null } });
      assert.deepStrictEqual(brainDefaults(s), fresh(), 'back to Auto: what Energy filled goes back, as if it was never picked'); }
    { const s = fresh(); C.applyPatch(s, { pace: { energy: 'calm' } }); brainDefaults(s); C.applyPatch(s, { music: { energy: 'high' }, pace: { energy: null } });
      assert.deepStrictEqual(set(brainDefaults(s)), [null, 'high', 'on'], 'back to Auto keeps what you changed after the fill'); }
    { const s = fresh(); s.pace.energy = 'punchy'; brainDefaults(s); C.resetEdit(s, { keepLook: false }); s.pace.energy = 'calm'; assert.deepStrictEqual(set(brainDefaults(s)), ['off', 'low', 'on'], 'a full reset is not your choice: the next energy fills again'); }
    { const s = fresh(); s.pace.energy = 'standard'; s.output = { goal: 'ad' }; assert.strictEqual(brainDefaults(s).pace.tighten, null, 'an ad with no pacing chosen stays Very tight'); }
    { const s = fresh(); s.pace.energy = 'punchy'; s.videoPlan = { content: { repoFeature: true, repos: ['https://github.com/demo/tool'] } }; assert.deepStrictEqual(set(brainDefaults(s)), [null, 'auto', 'on'], 'repo mode keeps its own pace'); }
    process.env.STUDIO_BRAIN = '1';
    { const s = fresh(); assert.deepStrictEqual(set(brainDefaults(s)), [0.45, 'auto', 'on'], 'the brain on, nothing picked: standard'); }
    { const s = fresh(); s.contentType = 'story'; assert.deepStrictEqual(set(brainDefaults(s)), ['off', 'low', 'on'], 'a story is calm'); }
  } finally { if (was === undefined) delete process.env.STUDIO_BRAIN; else process.env.STUDIO_BRAIN = was; }
});

console.log(`\nbrain pacing: ${n} tests passed`);
