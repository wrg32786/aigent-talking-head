// What held Loop 4c up for forty minutes, and may not again: the quick preview stopped on every draft (kit/studio/quick-render.mjs), the agent
// drafted on and on to get round it (kit/studio/preview-fails.mjs) and took out two effects the person had picked (kit/studio/picked-kept.mjs).
// Run: node tests/preview-fails.test.mjs   (the last test needs ffmpeg, Chrome, Python with OpenCV and the effects set up: it says so and skips without)
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'pvfail-')); Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), STUDIO_PREVIEWS: 'off' }); mkdirSync(join(work, 'studio'), { recursive: true });
const C = await import('../kit/studio/core.mjs'), CN = await import('../kit/studio/chat-notes.mjs'), CH = await import('../kit/studio/channel.mjs'), PF = await import('../kit/studio/preview-fails.mjs'), KEPT = await import('../kit/studio/picked-kept.mjs'), LEARN = await import('../kit/studio/memory-tools.mjs');
const AR = await import('../kit/studio/as-rendered.mjs'), QR = await import('../kit/studio/quick-render.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs'), PL = createRequire(import.meta.url)('../kit/placing.cjs');
const FF = spawnSync('ffmpeg', ['-version']).status === 0, CV = spawnSync(PY, ['-c', 'import cv2, numpy']).status === 0; let CHROME = false; try { CHROME = !!findChrome(); } catch {}
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const JOB = `pvfail-test-${process.pid}`, jd = join(ROOT, 'jobs', JOB), said = (s, text, ms = 1000) => { const m = { id: s.chat.length + 100, role: 'user', from: 'ui', to: 'agent', at: new Date(Date.now() + ms).toISOString(), text }; s.chat.push(m); return m; };

try {
  await t('a preview that fails once is the agent\'s to look into; twice in a row, Studio tells the person once and the agent shows the board as it is', () => {
    const s = { ...C.defaultState(), job: JOB };
    assert.strictEqual(PF.ended(s, 'failed'), null); assert.strictEqual(PF.wait(s), null); assert.throws(() => PF.stopped(s, 'Invalid argument'), /quick preview stopped: Invalid argument.*Do not change the edit to get round it/s);
    const note = PF.ended(s, 'failed'); assert.match(note, /could not make the moving preview of your draft, twice in a row.*storyboard is there to look at as it is.*not been checked yet/s);
    assert.deepStrictEqual(CN.jargon(note), [], 'in plain words: no tool, setting or file'); assert.strictEqual(CN.note(s, note), note, 'and nothing of it is taken out on its way into the chat');
    assert.match(PF.wait(s), /2 times in a row, and Studio told them\. Do not draft again to get round it, and take out nothing they picked\. Walk them through the storyboard as it stands/);
    const r = PF.stopped(s, 'Invalid argument'); assert.deepStrictEqual([r.preview, r.times, r.told, /Walk them through the storyboard/.test(r.next)], ['failed', 2, true, true], 'the judge says what to do, and asks for no other draft');
    assert.strictEqual(PF.ended(s, 'failed'), null, 'they were told: not again at every draft'); assert.strictEqual(PF.ended(s, 'cancelled'), null); assert.strictEqual(s.previewFails.n, 3, 'a preview somebody stopped is no failure');
    said(s, 'ok, show me what you have'); assert.strictEqual(PF.wait(s), null, 'they answered: the work goes on'); assert.strictEqual(PF.stopped(s, 'x').told, true);
    PF.ended(s, 'done'); assert.strictEqual(s.previewFails, undefined, 'one that works starts the count again');
    Object.assign(s, { previewFails: { job: 'another-video', n: 5, toldAt: 1 } }); assert.strictEqual(PF.ended(s, 'failed'), null); assert.strictEqual(s.previewFails.n, 1, 'the count is of this video');
  });

  process.env.STUDIO_MODE = 'gated'; // The legacy picker and planner enforce the selected effects and retry limits.
  await t('what they picked is not taken out behind their back: the line behind the head and the slow camera move of Loop 4c', () => {
    const use = [['line-behind-head', 'titleLayer:behind', 'has', 'The third line of the stack sits behind the person: the head covers its middle letters.'], ['slow-camera-drift', 'effect:slow-push', 'partial', 'Every shot moves slowly: a steady pull-back or push-in from the first frame to the cut.'], ['three-line-stack', 'titleBuild:line', 'has', 'Three lines stacked in the top band.'], ['rings', 'titleBuild:ring', 'missing', 'Rings of heavy capitals.']].map(([id, studio_effect, status, description]) => ({ ref: 'r2', id, studio_effect, status, description }));
    const s = { ...C.defaultState(), job: JOB }; s.reference.effects = { for: 'none', use, picks: ['effect:slow-push'], at: Date.now() - 5000 }; const before = said(s, 'all of those', -60000);
    const stack = o => ({ say: 'newsletter never missed a send', effect: ['titleBuild:line'], text: 'newsletter|never|missed a send', ...o }), was = { titles: [stack({ words: [{ word: 'never', color: '#ffffff' }, { word: 'missed a send', layer: 'behind' }] })], effects: [{ say: 'Back here', effect: 'slow-push' }] };
    assert.deepStrictEqual([...KEPT.carried(was)].sort(), ['effect:slow-push', 'titleBuild:line', 'titleLayer:behind']);
    // draft 6: every title in front. Draft 7: no effects
    const front = { ...was, titles: [stack({ layer: 'front', words: [{ word: 'never', color: '#ffffff' }] })] }, bare = { ...front, effects: [] };
    assert.deepStrictEqual(KEPT.taken(s, was, front).map(e => e.id), ['titleLayer:behind']); assert.deepStrictEqual(KEPT.taken(s, front, bare).map(e => e.id), ['effect:slow-push']);
    assert.throws(() => KEPT.guard(s, was, front), /They picked this, and the change takes it out of the video: "The third line of the stack sits behind the person: the head covers its middle letters"\. Ask them first.*theySaid.*To get round something that fails, never/s);
    assert.throws(() => KEPT.guard(s, was, bare), /behind the person.*Every shot moves slowly/s);
    // what stays in somewhere is no loss, and nothing is asked of a video that copies nobody
    KEPT.guard(s, was, { titles: [stack({ layer: 'behind' })], effects: [{ say: 'Every night', effect: 'slow-push' }] }); KEPT.guard(s, was, { ...was, titles: [...was.titles, { say: 'job', effect: ['titleBuild:word'] }] }); KEPT.guard({ ...C.defaultState(), job: JOB }, was, bare);
    // their yes, from after they picked
    assert.throws(() => KEPT.guard(s, was, bare, before.id), /from before they picked it/); assert.throws(() => KEPT.guard(s, was, bare, 9999), /the id of the person's own chat message/); KEPT.guard(s, was, bare, said(s, 'fine, leave the camera move out').id);
    // the same in the menu
    assert.throws(() => KEPT.guardPicks(s, { picks: { 'effect:slow-push': 'clear' } }), /Every shot moves slowly/); assert.throws(() => KEPT.guardPicks(s, { clearPicks: true }), /They picked this/); KEPT.guardPicks(s, { picks: { 'effect:confetti': 'deny', 'effect:slow-push': 'allow' } }); KEPT.guardPicks(s, { picks: { 'effect:slow-push': 'deny' } }, s.chat[s.chat.length - 1].id);
    // and where the agent's word edits are saved
    mkdirSync(jd, { recursive: true }); LEARN.placeOnWords(s, was, { early: true }); const file = join(jd, 'word-edits.json'), saved = readFileSync(file, 'utf8');
    assert.throws(() => LEARN.placeOnWords(s, bare, { early: true, replace: true }), /They picked this/); assert.strictEqual(readFileSync(file, 'utf8'), saved, 'nothing was saved');
    LEARN.placeOnWords(s, { titles: [{ say: 'job', effect: ['titleBuild:word'] }] }, { early: true }); LEARN.placeOnWords(s, bare, { early: true, replace: true, theySaid: s.chat[s.chat.length - 1].id }); assert.deepStrictEqual(JSON.parse(readFileSync(file, 'utf8')).effects, []);
    rmSync(jd, { recursive: true, force: true });
  });

  await t('Studio: two previews that fail put one note in the chat, and the agent\'s next draft waits for the person. Their own click never waits', async () => {
    if (!FF) return skip('no ffmpeg for a preview that fails by itself');
    const b = join(jd, 'build'); mkdirSync(b, { recursive: true }); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'no-such-take.mp4', in: 0, out: 2 }], tail: 0 })); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS={"flips":[]};\n');
    { const s = C.load(); s.job = JOB; C.save(s); }
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: 'agent', STUDIO_AGENT_CLIENT: '' } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); }), post = async (p, body) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
      const quick = async () => { const r = await post('/api/quick', {}); assert.strictEqual(r.status, 202, JSON.stringify(r).slice(0, 400)); for (let i = 0; i < 200; i++) { const l = await (await fetch(url + '/api/task/log')).json(); if (l.status !== 'running') return l.status; await new Promise(y => setTimeout(y, 150)); } return 'running'; };
      const notes = () => C.load().chat.filter(m => m.kind === 'action' && /could not make the moving preview/.test(m.text)), waits = async by => /could not be made \d+ times in a row/.test((await post('/api/draft', by ? { by } : {})).j.error || '');
      assert.strictEqual(await quick(), 'failed'); assert.strictEqual(notes().length, 0, 'once: nothing yet'); assert.ok(!(await waits('agent')));
      assert.strictEqual(await quick(), 'failed'); assert.strictEqual(notes().length, 1, 'twice: they are told'); assert.strictEqual(notes()[0].role, 'assistant');
      assert.ok(await waits('agent'), 'and the agent does not draft on over it'); assert.ok(!(await waits()), 'a draft they start themselves is theirs');
      assert.strictEqual(await quick(), 'failed'); assert.strictEqual(notes().length, 1, 'three times: still one note');
      const s = C.load(); C.applyPatch(s, { say: 'ok, show me the storyboard as it is', toAgent: true }); C.save(s); const m = C.load().chat.filter(x => x.role === 'user').pop();
      assert.deepStrictEqual(CH.reply({ text: 'Here it is, card by card.', replyTo: m.id, agent: 'claude' }).errs, []); assert.ok(!(await waits('agent')), 'they answered: the agent can draft again');
    } finally { srv.kill(); rmSync(jd, { recursive: true, force: true }); }
  });

  delete process.env.STUDIO_MODE;
  await t('the quick preview has one size, also with an effect of the last pass under a title behind the person (the crash of Loop 4c)', async () => {
    if (!FF || !CHROME || !CV || !PL.ready()) return skip('no ffmpeg, Chrome, Python with OpenCV or effects set up for the quick preview test');
    const b = join(jd, 'build'), ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a]); mkdirSync(b, { recursive: true });
    ff('-f', 'lavfi', '-i', 'color=c=0x334455:s=270x480:r=24:d=4', '-f', 'lavfi', '-i', 'sine=f=300:d=4', '-shortest', '-pix_fmt', 'yuv420p', join(b, 'take.mp4'));
    writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ runningCaptions: false, flips: [{ mode: 7, text: 'MISSED|a send', start: 0.4, end: 3, layer: 'behind' }] }) + ';\n');
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 4 }], tail: 0, titles: 'ovlt/%04d.png', vignette: false })); AR.keepAhead(b, { size: null, effects: [{ fx: 'slow-push', start: 0.5, end: 3.5 }] });
    const said = [], size = f => spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f], { encoding: 'utf8' }).stdout.trim();
    const P = QR.stage(b, x => said.push(x)); assert.ok(!said.some(x => /could not be drawn/.test(x)) && /fx-/.test(P.picture), 'the effect was really drawn: ' + said.join(' | ')); assert.strictEqual(size(P.picture), QR.SIZE.join(','), 'the picture with the effect on it is as big as every other piece');
    assert.deepStrictEqual(QR.behindOf(P.caps, P.real, P.len).length, 1, 'and something is behind the person, so the cutout is laid over it');
    const v = QR.make(JOB, x => said.push(x)); assert.strictEqual(size(v), QR.SIZE.join(','), said.join(' | ')); assert.ok(QR.isFresh(JOB) && existsSync(v));
    rmSync(jd, { recursive: true, force: true });
  });
  console.log(`\npreview fails: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); rmSync(jd, { recursive: true, force: true }); }
