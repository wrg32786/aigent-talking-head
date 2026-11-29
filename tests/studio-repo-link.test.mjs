// Repo links and the repo starter (v1.32.1, real-user retest scenario E), with no Chrome and no server:
// a template or starter keeps the repo links, the point and the footage already saved; "A GitHub repo" on Start brings
// the Repo feature starter unless a look was picked in this video; "Me talking" puts the old look back; the messages
// name places that exist. Run: node tests/studio-repo-link.test.mjs
import assert from 'assert';
import { mkdtempSync, rmSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const STATE = mkdtempSync(join(tmpdir(), 'studio-repo-link-'));
process.env.STUDIO_DIR = STATE;
const C = await import('../kit/studio/core.mjs');
const W = await import('../kit/studio/wizard/api.mjs');
const TPL = await import('../kit/studio/templates.mjs');
const REPO = 'https://github.com/wrg32786/governed-agent-organizations';
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
// the routes as the server mounts them, with a plain object for the answer
const api = W.mount({ C, json: (res, code, body) => { res.code = code; res.body = body; }, readBody: async req => req.body, view: s => ({ state: s }), pushState: () => {} });
const post = async (p, body) => { const res = {}; assert.ok(await api.route(p, 'POST', null, { body }, res), p); return res; };
const fresh = extra => { const s = C.freshSession(C.load(), { job: 'repo-link-test', keepLook: false }); Object.assign(s, extra || {}); C.save(s); };
const other = TPL.list(C.catalog()).find(x => x.name !== W.REPO_STARTER && x.readOnly).name;

try {
  await t('a starter or template keeps the repo links, the point and the footage', async () => {
    fresh({ point: 'Why governed agents matter', footage: ['inbox/studio/repo-link-test/take.mp4'] });
    assert.strictEqual((await post('/api/video-plan', { content: { repoFeature: true, repos: [REPO] } })).code, 200);
    for (const name of [W.REPO_STARTER, other]) {
      const r = await post('/api/templates/use', { name }); assert.strictEqual(r.code, 200, JSON.stringify(r.body));
      const s = C.load();
      assert.deepStrictEqual(s.videoPlan.content.repos, [REPO], name + ' keeps the link');
      assert.strictEqual(s.point, 'Why governed agents matter'); assert.deepStrictEqual(s.footage, ['inbox/studio/repo-link-test/take.mp4']);
    }
    assert.deepStrictEqual((await post('/api/templates/use', { name: W.REPO_STARTER })).body.needed, [], 'nothing left to add, so Draft is not refused');
  });
  await t('"A GitHub repo" on Start brings the repo starter over a look that was only carried over; "Me talking" puts it back', async () => {
    fresh(); const carried = C.load().pack;
    let r = await post('/api/video-plan', { content: { repoFeature: true, repos: [] }, start: true }); assert.strictEqual(r.code, 200, JSON.stringify(r.body));
    let s = C.load();
    assert.strictEqual(s.startTemplate && s.startTemplate.name, W.REPO_STARTER); assert.ok(s.videoPlan.content.repoFeature);
    assert.ok(s.videoPlan.presenter.some(x => x.id === 'frame-breakout'), 'the starter look is on');
    await post('/api/video-plan', { content: { repoFeature: true, repos: [REPO] } }); // the link, typed after
    r = await post('/api/video-plan', { content: { repoFeature: false, repos: [REPO] }, start: true }); assert.strictEqual(r.code, 200, JSON.stringify(r.body));
    s = C.load();
    assert.strictEqual(s.startTemplate, undefined); assert.strictEqual(s.lookBack, undefined); assert.strictEqual(s.pack, carried);
    assert.ok(!s.videoPlan.content.repoFeature); assert.ok(!s.videoPlan.presenter.some(x => x.id === 'frame-breakout'), 'the starter look is gone');
    assert.deepStrictEqual(s.videoPlan.content.repos, [REPO], 'the link waits for next time');
    await post('/api/video-plan', { content: { repoFeature: true, repos: [REPO] }, start: true });
    assert.strictEqual(C.load().startTemplate.name, W.REPO_STARTER, 'and comes back with the starter');
  });
  await t('a template you picked in this video is not replaced', async () => {
    fresh(); await post('/api/templates/use', { name: other });
    await post('/api/video-plan', { content: { repoFeature: true, repos: [REPO] }, start: true });
    const s = C.load();
    assert.strictEqual(s.startTemplate.name, other); assert.ok(s.videoPlan.content.repoFeature); assert.deepStrictEqual(s.videoPlan.content.repos, [REPO]);
    await post('/api/video-plan', { content: { repoFeature: false, repos: [REPO] }, start: true });
    assert.strictEqual(C.load().startTemplate.name, other, '"Me talking" leaves your template alone');
  });
  await t('a template picked before this update (startTemplate, no lookPicked) is not replaced', async () => {
    fresh(); await post('/api/templates/use', { name: other });
    const s0 = C.load(); delete s0.lookPicked; C.save(s0);
    await post('/api/video-plan', { content: { repoFeature: true, repos: [] }, start: true });
    assert.strictEqual(C.load().startTemplate.name, other);
  });
  await t('"Me talking" never throws away an edit made in repo mode', async () => {
    const edits = [['/api/state', { sizes: ['square'] }, s => assert.deepStrictEqual(s.sizes, ['square'])],
      ['/api/video-plan', { notes: 'keep it calm' }, s => assert.strictEqual(s.videoPlan.notes, 'keep it calm')],
      ['/api/video-plan', { content: { takeovers: 'off' } }, s => assert.strictEqual(s.videoPlan.content.takeovers, 'off')]];
    for (const [path, body, same] of edits) {
      fresh(); await post('/api/video-plan', { content: { repoFeature: true, repos: [] }, start: true });
      assert.ok(C.load().lookBack, 'the old look is kept until an edit');
      if (path === '/api/state') { const s = C.load(); assert.deepStrictEqual(C.applyPatch(s, { ...body, from: 'ui' }).errs, []); C.save(s); }
      else assert.strictEqual((await post(path, body)).code, 200, JSON.stringify(body));
      assert.strictEqual(C.load().lookBack, undefined, 'an edit drops the old look: ' + JSON.stringify(body));
      await post('/api/video-plan', { content: { repoFeature: false, repos: [] }, start: true });
      const s = C.load(); same(s); assert.ok(!s.videoPlan.content.repoFeature);
      // and "A GitHub repo" again does not put the starter back over the edit
      await post('/api/video-plan', { content: { repoFeature: true, repos: [] }, start: true }); same(C.load());
    }
  });
  await t('another template in repo mode keeps repo mode on, and the link', async () => {
    fresh(); await post('/api/video-plan', { content: { repoFeature: true, repos: [] }, start: true });
    await post('/api/video-plan', { content: { repoFeature: true, repos: [REPO] } });
    assert.strictEqual((await post('/api/templates/use', { name: other })).code, 200);
    let s = C.load();
    assert.strictEqual(s.startTemplate.name, other); assert.ok(s.videoPlan.content.repoFeature, 'Start stays on A GitHub repo'); assert.deepStrictEqual(s.videoPlan.content.repos, [REPO]);
    await post('/api/video-plan', { content: { repoFeature: false, repos: [REPO] }, start: true });
    s = C.load(); assert.ok(!s.videoPlan.content.repoFeature); assert.strictEqual(s.startTemplate.name, other, 'the template you picked stays');
  });
  await t('the builder Content toggle: on changes no look, off puts the old look back like "Me talking"', async () => {
    fresh(); const before = JSON.stringify(C.LOOK_KEYS.filter(k => k !== 'videoPlan').map(k => C.load()[k]));
    await post('/api/video-plan', { content: { repoFeature: true, repos: [REPO] } });
    let s = C.load();
    assert.strictEqual(s.startTemplate, undefined); assert.strictEqual(s.lookBack, undefined);
    assert.strictEqual(JSON.stringify(C.LOOK_KEYS.filter(k => k !== 'videoPlan').map(k => s[k])), before, 'the look is untouched');
    fresh(); const carried = C.load().pack;
    await post('/api/video-plan', { content: { repoFeature: true, repos: [] }, start: true });
    await post('/api/video-plan', { content: { repoFeature: false } }); // the builder's toggle, off
    s = C.load();
    assert.strictEqual(s.startTemplate, undefined); assert.strictEqual(s.lookBack, undefined); assert.strictEqual(s.pack, carried);
    assert.ok(!s.videoPlan.content.repoFeature); assert.ok(!s.videoPlan.presenter.some(x => x.id === 'frame-breakout'));
  });
  await t('only error toasts stay 9 s; a draft refusal is one line, not a toast too', async () => {
    assert.match(readFileSync(join(ROOT, 'kit/studio/web/src/App.jsx'), 'utf8'), /x\.ok === false \? 9000 : 4200/);
    assert.match(readFileSync(join(ROOT, 'kit/studio/web/src/Render.jsx'), 'utf8'), /api\('\/api\/draft', [^)]*, undefined, true\)/);
  });
  await t('messages name places that exist: no "Content step" outside the builder', async () => {
    for (const f of ['kit/studio/server.mjs', 'kit/plan-check.mjs', 'kit/studio/web/src/Render.jsx', 'kit/studio/web/src/Footage.jsx']) {
      const code = readFileSync(join(ROOT, f), 'utf8').split('\n').filter(l => !/^\s*\/\//.test(l)).join('\n');
      assert.ok(!/on the Content step/.test(code), f);
    }
    assert.match(readFileSync(join(ROOT, 'kit/studio/server.mjs'), 'utf8'), /on Start, under "A GitHub repo"/);
  });
  console.log(`\n${n} checks passed`);
} finally { rmSync(STATE, { recursive: true, force: true }); }
