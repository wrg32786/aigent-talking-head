// One start screen and steps in order (real-user findings 5 and 6), with no Chrome and no server:
// old start links land on the Start step; a step shows its check only after a visit; a draft makes itself when you
// leave Cut with clips or open B-roll; a video named by date takes its name from the repo or the point line while it is
// still new; the template Start shows as chosen is forgotten on another pick; the page copy says what really happens.
// Run: node tests/studio-one-start.test.mjs
import assert from 'assert';
import { mkdtempSync, rmSync, existsSync, writeFileSync, mkdirSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-one-start-'));
process.env.STUDIO_DIR = STATE;
const C = await import('../kit/studio/core.mjs');
const S = await import('../kit/studio/web/src/steps.js');
const src = f => readFileSync(join(ROOT, 'kit', 'studio', 'web', 'src', f), 'utf8');
const AUTO = 'video-2001-01-01', made = [];
const inbox = j => join(ROOT, 'inbox', 'studio', j);
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };

try {
  t('old start links open the one Start step; builder steps keep their links', () => {
    for (const h of ['#build=start', '#wizards', '#/wizards']) assert.ok(S.isOldStart(h), h);
    for (const h of ['#build=pace', '#build=content', '#step=start', '#tab=teardowns', '']) assert.ok(!S.isOldStart(h), h);
  });
  t('a step shows a check only once you have been to it', () => {
    const done = { start: true, cut: true, picture: true, text: true };
    const c = S.checked(done, ['start', 'cut', 'music']);
    assert.deepStrictEqual([c.start, c.cut, c.picture, c.text, c.music], [true, true, false, false, false]);
  });
  t('a draft makes itself when you leave Cut with clips or open B-roll, never twice and never over running work', () => {
    const base = { job: 'x', hasFootage: true, hasClips: true, drafted: false, running: false };
    assert.ok(S.wantsDraft({ ...base, from: 'cut', to: 'picture' }));
    assert.ok(S.wantsDraft({ ...base, from: 'music', to: 'broll', hasClips: false }), 'B-roll with no draft');
    assert.ok(!S.wantsDraft({ ...base, from: 'cut', to: 'start' }), 'going back to Start is not leaving Cut done');
    assert.ok(!S.wantsDraft({ ...base, from: 'cut', to: 'picture', hasClips: false }));
    assert.ok(!S.wantsDraft({ ...base, from: 'picture', to: 'text' }));
    for (const off of [{ drafted: true }, { running: true }, { hasFootage: false }, { job: null }]) assert.ok(!S.wantsDraft({ ...base, from: 'cut', to: 'broll', ...off }), JSON.stringify(off));
    // the live sample: once the words are read the draft makes itself on any step after Start, still never twice or over running work
    assert.ok(!S.wantsDraft({ ...base, hasWords: true, hasClips: false, from: 'start', to: 'cut' }), 'not on Cut: a running draft would refuse clip renders there');
    assert.ok(S.wantsDraft({ ...base, hasWords: true, hasClips: false, from: 'cut', to: 'picture' }), 'words read, past Cut');
    assert.ok(!S.wantsDraft({ ...base, hasWords: true, from: 'start', to: 'start' }), 'not on Start: a draft would refuse a second take or a reference');
    assert.ok(!S.wantsDraft({ ...base, hasWords: true, stale: true, from: 'cut', to: 'cut' }), 'a clip you are still changing is not drafted on each visit');
    assert.ok(S.wantsDraft({ ...base, hasWords: true, stale: true, from: 'cut', to: 'picture' }), 'it is drafted again when you leave Cut');
    assert.ok(S.wantsDraft({ ...base, hasWords: true, from: 'picture', to: 'text' }));
    for (const off of [{ drafted: true }, { running: true }, { hasFootage: false }, { job: null }]) assert.ok(!S.wantsDraft({ ...base, hasWords: true, from: 'start', to: 'picture', ...off }), JSON.stringify(off));
    const parts = [{ t0: 0, dur: 5 }, { t0: 20, dur: 5 }];
    assert.deepStrictEqual([S.reelTime(parts, 1), S.reelTime(parts, 6), S.reelTime(parts, 99), S.reelTime([], 3)], [1, 21, 25, 3], 'the trailer plays its parts back to back');
  });
  t('a video named by date is named from the repo, else from the point line', () => {
    const s = C.defaultState(); s.job = AUTO; s.point = 'Show beginners they can build an app with AI in a weekend';
    assert.strictEqual(C.nameFrom(s), 'show-beginners-they-can-build');
    s.videoPlan = { content: { repoFeature: true, repos: ['https://github.com/owner/My_Tool/'] } };
    assert.strictEqual(C.nameFrom(s), 'my-tool');
    s.videoPlan.content.repoFeature = false; assert.strictEqual(C.nameFrom(s), 'show-beginners-they-can-build');
  });
  t('the rename moves the footage folder and every path with it, once, and only while the video is new', () => {
    const P = process.pid, s = C.defaultState(), old = `${AUTO}-${P}`.replace(/-(\d+)$/, (m, d) => '-' + (+d % 900 + 2));
    made.push(inbox(old));
    mkdirSync(inbox(old), { recursive: true }); writeFileSync(join(inbox(old), 'take.mp4'), 'x');
    Object.assign(s, { job: old, footage: [`inbox/studio/${old}/take.mp4`], point: `one start ${P} test` });
    C.save(s);
    const job = s.job; made.push(inbox(job));
    assert.match(job, new RegExp(`^one-start-${P}-test`)); assert.deepStrictEqual(s.footage, [`inbox/studio/${job}/take.mp4`]);
    assert.ok(existsSync(join(inbox(job), 'take.mp4'))); assert.ok(!existsSync(inbox(old)));
    assert.strictEqual(C.load().job, job); assert.ok(C.savedVideo(job)); assert.strictEqual(C.savedVideo(old), null);
    s.point = 'another point'; C.save(s); assert.strictEqual(s.job, job, 'a name that is not a date stays');
    for (const lock of [{ drafted: { key: 'k' } }, { cut: { candidates: [] } }, { tx: { a: { status: 'ready' } } }, { task: { status: 'running', kind: 'draft' } }, { point: '' }, { reference: { file: 'teardown-in/studio/x/ref.mp4' } }, { reference: { out: 'teardown/studio-x' } }]) {
      const z = { ...C.defaultState(), job: AUTO, point: 'name me', ...lock }; assert.strictEqual(C.autoName(z), null, JSON.stringify(lock)); assert.strictEqual(z.job, AUTO);
    }
    const typed = { ...C.defaultState(), job: 'my-reel', point: 'name me' }; assert.strictEqual(C.autoName(typed), null, 'a name you typed is yours');
  });
  t('a point typed before the first clip is kept by the video that clip starts, and names it; the next new video starts clean', () => {
    const s = C.defaultState(); s.point = `first point ${process.pid}`;
    const r = C.switchVideo(s, { name: '' }); made.push(inbox(r.job), join(ROOT, 'jobs', r.job));
    assert.strictEqual(s.point, `first point ${process.pid}`); assert.strictEqual(r.job, `first-point-${process.pid}`); assert.strictEqual(s.job, r.job); assert.match(r.note, new RegExp(r.job));
    const r2 = C.switchVideo(s, { name: '' }); assert.ok(!s.point, 'a point belongs to its video'); assert.match(r2.job, /^video-/);
  });
  t('the template Start shows as chosen is forgotten when you pick another look', () => {
    for (const p of [{ styleLook: null }, { pack: null }, { videoPlan: null }, { reference: { mode: 'look' } }]) { const s = C.defaultState(); s.startTemplate = { name: 'x', label: 'X' }; C.applyPatch(s, p); assert.strictEqual(s.startTemplate, undefined, JSON.stringify(p)); }
    const s = C.defaultState(); s.startTemplate = { name: 'x', label: 'X' }; C.applyPatch(s, { point: 'hi' }); assert.ok(s.startTemplate, 'other changes keep it');
  });
  t('the page: one start, the repo on Start, honest draft button, B-roll drafts in place, Edit this reel lands on Picture', () => {
    const foot = src('Footage.jsx'), mode = src('RecreateStart.jsx'), build = src('Builder/Builder.jsx'), broll = src('BRoll.jsx');
    assert.ok(!existsSync(join(ROOT, 'kit', 'studio', 'web', 'src', 'Builder', 'Start.jsx')) && !/Start\.jsx/.test(build), 'the builder has no start screen of its own');
    assert.match(foot, /What is this video about\?/); assert.match(foot, /A GitHub repo/); assert.match(foot, /<RepoLinks/); assert.match(foot, /\/api\/video-plan', \{ content \}/);
    assert.match(foot, /href="#build=pace".*<strong>Fine-tune one choice at a time/);
    assert.ok(foot.indexOf('<About') < foot.indexOf('<StartMode') && foot.indexOf('id="drop-footage"') < foot.indexOf('<About'), 'footage, then what it is about, then the look');
    assert.match(mode, /id="start-chosen"/); assert.ok(mode.indexOf('id="saved-looks"') < mode.indexOf('id="start-starters"') && mode.indexOf('id="start-starters"') < mode.indexOf('id="start-mode"'), 'saved looks, then starters, then a reference');
    assert.match(src('Teardowns.jsx'), /fresh \? '#step=start'/);
    assert.match(src('Builder/steps/Make.jsx'), /'Make a draft'/); assert.ok(!/Make my video/.test(src('Builder/steps/Make.jsx')));
    assert.ok(!/Go to Review/.test(broll)); assert.match(broll, /data-state="drafting"/); assert.match(broll, /id="broll-draft"/);
    for (const f of ['Render.jsx', 'Outputs.jsx']) assert.match(src(f), /\/api\/reopen[^\n]*go\('picture', true\)/, f);
    assert.ok(!/—/.test(foot + mode + broll), 'no em dashes in the page copy');
    assert.match(mode, /<UseRefLook[^>]*id="start-use-look"/, 'the one Use this look button'); assert.ok(!/idp/.test(src('Recording.jsx')) && !/filter\(x => !x\.look\)/.test(mode + src('Teardowns.jsx')), 'saved looks are filtered once, in useTemplates');
  });
  console.log(`\n${n} passed`);
} finally {
  for (const d of made) rmSync(d, { recursive: true, force: true });
  rmSync(STATE, { recursive: true, force: true });
}
