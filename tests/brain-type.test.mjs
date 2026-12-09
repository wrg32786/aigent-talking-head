// The kind of video as a choice of its own (kit/studio/brain-type.mjs, kit/studio/core.mjs): the guess per fixture, your
// pick over the guess, repo mode, the plan's mix by kind, and what a pick does to the session. No server, no Chrome.
//   node tests/brain-type.test.mjs
import assert from 'assert';
import { readFileSync, readdirSync, mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const TMP = mkdtempSync(join(tmpdir(), 'brain-type-')); process.env.STUDIO_DIR = TMP; delete process.env.STUDIO_BRAIN;
const B = require('../kit/brain.cjs'), SEC = require('../kit/sections.cjs');
const { typeOf, pickedType, PICKABLE, LABELS } = await import('../kit/studio/brain-type.mjs');
const C = await import('../kit/studio/core.mjs');
const PLAN = await import('../kit/studio/wizard/plan.mjs');
const BD = await import('../kit/studio/brain-defaults.mjs');

const FIX = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'brain');
const fixtures = Object.fromEntries(readdirSync(FIX).filter(f => f !== 'snapshots.json').map(f => { const x = JSON.parse(readFileSync(join(FIX, f), 'utf8')); const words = x.words.map(([start, end, word]) => ({ start, end, word })); return [x.id, { ...x, words, len: +(words[words.length - 1].end + 0.3).toFixed(3) }]; }));
const planOf = (f, extra = {}) => B.plan({ job: f.id, words: f.words, len: f.len, bounds: SEC.bounds(f.words, f.len), point: f.point, can: { chrome: true }, ...extra });
const fresh = (extra = {}) => ({ ...C.defaultState(), job: 'kind-test', ...extra });
const patch = (s, p) => C.applyPatch(s, p);
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok ' + name); };

try {
  ok('nine kinds, eight you can pick, each with a plain label', () => {
    assert.deepStrictEqual([...PICKABLE, 'repo'].sort(), [...B.TYPES].sort());
    assert.ok(!PICKABLE.includes('repo'));
    for (const t of B.TYPES) assert.ok(LABELS[t] && !LABELS[t].includes(String.fromCharCode(0x2014)), t);
    assert.strictEqual(typeOf(fresh()).list.length, 9);
  });

  ok('each fixture guesses its own kind (8 of 8; repo is never guessed)', () => {
    for (const f of Object.values(fixtures)) {
      if (f.id === 'repo') continue;
      const T = typeOf(fresh({ point: f.point || '' }), f.words);
      assert.deepStrictEqual([T.id, T.by, T.guess], [f.id, 'guess', f.id], f.id);
    }
    assert.notStrictEqual(typeOf(fresh(), fixtures.repo.words).id, 'repo');
    assert.strictEqual(typeOf(fresh()).id, 'educational', 'no words and no point: the safest mix');
  });

  ok('your pick beats the guess, on the page and in the plan', () => {
    const f = fixtures.howto, s = fresh({ point: f.point || '' });
    assert.deepStrictEqual(patch(s, { contentType: 'story' }).errs, []);
    const T = typeOf(s, f.words);
    assert.deepStrictEqual([T.id, T.by, T.guess], ['story', 'you', 'howto']);
    const args = C.compose(s).args, i = args.indexOf('--content-type');
    assert.strictEqual(args[i + 1], 'story');
    const p = planOf(f, { type: pickedType(s) });
    assert.deepStrictEqual([p.type, p.typeBy], ['story', 'user']);
    assert.strictEqual(planOf(f).type, 'howto');
    // back to the guess
    assert.deepStrictEqual(patch(s, { contentType: null }).errs, []);
    assert.strictEqual(typeOf(s, f.words).by, 'guess'); assert.ok(!C.compose(s).args.includes('--content-type'));
  });

  ok('a kind we do not know, and repo by hand, are refused', () => {
    const s = fresh();
    for (const bad of ['repo', 'podcast', '', 3]) { const r = patch(s, { contentType: bad }); assert.ok(r.errs.length && /contentType/.test(r.errs[0]), String(bad)); assert.strictEqual(s.contentType, null); }
    // a bad value in a plan never reaches the draft
    s.videoPlan = PLAN.blank(); s.videoPlan.content.type = 'podcast';
    assert.strictEqual(pickedType(s), null); assert.ok(!C.compose(s).args.includes('--content-type'));
  });

  ok('repo mode forces repo, whatever was picked', () => {
    const s = fresh({ contentType: 'story', videoPlan: PLAN.blank() }); s.videoPlan.content.repoFeature = true;
    const T = typeOf(s, fixtures.story.words);
    assert.deepStrictEqual([T.id, T.by], ['repo', 'repo']);
    const p = planOf(fixtures.story, { type: 'story', repo: { on: true } });
    assert.strictEqual(p.type, 'repo'); assert.strictEqual(p.slots.length, 0);
    s.videoPlan.content.repoFeature = false;
    assert.strictEqual(typeOf(s, fixtures.story.words).id, 'story', 'your pick is back when repo mode goes off');
  });

  ok('the kind changes the mix the expected way on the same words', () => {
    for (const f of [fixtures.promo, fixtures.news, fixtures.vlog]) {
      const story = planOf(f, { type: 'story' }), promo = planOf(f, { type: 'promo' }), ent = planOf(f, { type: 'entertainment' });
      assert.ok(story.pace.share[1] < promo.pace.share[0], f.id + ': the story band sits under the promo band');
      assert.ok(story.stats.share <= promo.stats.share, `${f.id}: story covers the face no more than promo (${story.stats.share} vs ${promo.stats.share})`);
      assert.ok(story.stats.shots < promo.stats.shots, `${f.id}: story has fewer shots than promo (${story.stats.shots} vs ${promo.stats.shots})`);
      assert.deepStrictEqual([story.energy, promo.energy, ent.energy], ['calm', 'standard', 'punchy']);
      assert.ok(ent.pace.ceiling < story.pace.ceiling, f.id + ': entertainment changes the picture more often');
    }
    assert.strictEqual(planOf(fixtures.educational, { type: 'howto' }).stats.takeovers, 0, 'a how-to has no takeover');
  });

  ok('a builder plan keeps a copy, and a template made from it brings the kind back', () => {
    assert.strictEqual(PLAN.blank().content.type, null);
    const s = fresh({ videoPlan: PLAN.blank() });
    patch(s, { contentType: 'news' });
    assert.strictEqual(s.videoPlan.content.type, 'news');
    const t = fresh({ videoPlan: JSON.parse(JSON.stringify(s.videoPlan)) }); // the plan alone, as a template applies it
    assert.strictEqual(pickedType(t), 'news'); assert.strictEqual(typeOf(t).by, 'you');
    patch(t, { contentType: 'vlog' }); assert.strictEqual(pickedType(t), 'vlog', 'the chip wins over the plan');
    // Guess for me on a kind the template brought: the plan's copy goes too, or the row would stay on "You picked this"
    const g = fresh({ videoPlan: JSON.parse(JSON.stringify(s.videoPlan)) });
    assert.deepStrictEqual(patch(g, { contentType: null }).errs, []); assert.strictEqual(pickedType(g), null); assert.strictEqual(typeOf(g).by, 'guess');
    // a plan with no content part stays that way in the next video
    const bare = fresh({ videoPlan: { notes: 'x' } }); C.freshSession(bare, { job: 'bare', keepLook: true }); assert.ok(bare.videoPlan && !('content' in bare.videoPlan));
    // the settings a brain draft fills follow the kind the plan carries, as the brain's own plan does
    process.env.STUDIO_BRAIN = '1';
    try { const CFG = require('../kit/brain.json'), d = fresh({ videoPlan: JSON.parse(JSON.stringify(s.videoPlan)) }); d.videoPlan.content.type = 'story';
      BD.brainDefaults(d); assert.strictEqual(d.music.energy, CFG.energy[CFG.types.story.energy].musicEnergy); } finally { delete process.env.STUDIO_BRAIN; }
    const noPlan = fresh(); assert.deepStrictEqual(patch(noPlan, { contentType: 'news' }).errs, []); assert.ok(!noPlan.videoPlan, 'no plan is made for it');
  });

  process.env.STUDIO_MODE = 'gated'; // Changing the kind invalidates a draft that Studio planned.
  ok('a new kind marks a draft the brain planned as out of date; the same kind does not', () => {
    const drafted = () => fresh({ footage: ['inbox/studio/kind-test/take.mp4'], drafted: { key: 'take:x', at: 1 } });
    process.env.STUDIO_BRAIN = '0'; // on by default since v2.0
    const off = drafted(); patch(off, { contentType: 'story' });
    assert.ok(!off.draftStale, 'brain off: the kind changes nothing in the draft');
    process.env.STUDIO_BRAIN = '1';
    try {
      const s = drafted(); patch(s, { contentType: 'story' });
      assert.strictEqual(s.draftStale, true); assert.ok(!C.draftIsCurrent(s));
      assert.ok(C.compose(s).args.includes('--brain') && C.compose(s).args.includes('--content-type'), 'the next draft follows it');
      const same = drafted(); same.contentType = 'story'; patch(same, { contentType: 'story' }); assert.ok(!same.draftStale);
      const none = fresh(); patch(none, { contentType: 'story' }); assert.ok(!none.draftStale, 'nothing drafted, nothing to mark');
      const repo = drafted(); repo.videoPlan = PLAN.blank(); Object.assign(repo.videoPlan.content, { repoFeature: true, repos: [{ url: 'https://github.com/a/b' }] });
      patch(repo, { contentType: 'story' }); assert.ok(!repo.draftStale, 'repo mode: the brain does not run, so the draft stands');
    } finally { delete process.env.STUDIO_BRAIN; }
  });

  delete process.env.STUDIO_MODE;
  ok('the kind belongs to its video: a fresh edit and a new video start from the guess', () => {
    const s = fresh({ videoPlan: PLAN.blank() }); patch(s, { contentType: 'opinion' });
    C.resetEdit(s); assert.strictEqual(pickedType(s), null);
    const v = fresh({ videoPlan: PLAN.blank() }); patch(v, { contentType: 'opinion' });
    C.freshSession(v, { job: 'next', keepLook: true });
    assert.strictEqual(pickedType(v), null); assert.ok(v.videoPlan, 'the look is kept');
    // picked on Start before any video: it is this video's, as the point is
    const first = { ...C.defaultState(), contentType: 'vlog' }; C.switchVideo(first, { name: 'kind-first' }, { checkBusy: false });
    assert.deepStrictEqual([first.job, first.contentType], ['kind-first', 'vlog']);
    // and so is the kind a template's plan carries, in both copies
    const tpl = { ...C.defaultState(), videoPlan: PLAN.blank() }; tpl.videoPlan.content.type = 'news'; C.switchVideo(tpl, { name: 'kind-tpl' }, { checkBusy: false });
    assert.deepStrictEqual([tpl.contentType, tpl.videoPlan.content.type], ['news', 'news']);
    // the page names the kind a current brain draft used, not its own guess from the whole take; your pick still wins
    assert.strictEqual(typeOf(fresh(), fixtures.promo.words, 'story').id, 'story');
    assert.strictEqual(typeOf(fresh({ contentType: 'vlog' }), fixtures.promo.words, 'story').id, 'vlog');
    assert.notStrictEqual(typeOf(fresh(), fixtures.promo.words, 'bogus').id, 'bogus');
  });

  console.log(`\nBRAIN TYPE PASS (${n} tests)`);
} finally { rmSync(TMP, { recursive: true, force: true }); }
