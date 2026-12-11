// An editor that learns: effects saved for later videos, lessons, styles, the plan before a draft, sign-offs and notes from the
// chat, the look back at a render and the report of a run. The chat is scripted: the person never names an effect.
// Run: node tests/studio-learns.test.mjs   (parts need ffmpeg, Python with Pillow or OCR; each says so and skips without them)
import assert from 'assert';
import { execFileSync, spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const work = mkdtempSync(join(tmpdir(), 'learns-')), SD = process.env.STUDIO_DIR = join(work, 'studio'); process.env.SCENES_DIR = join(work, 'scenes'); process.env.LOOKS_DIR = join(work, 'looks');
const C = await import('../kit/studio/core.mjs'), FX = await import('../kit/studio/ref-effects.mjs'), MEM = await import('../kit/studio/memory.mjs'), NOTES = await import('../kit/studio/notes.mjs'), RR = await import('../kit/studio/render-review.mjs'), RM = await import('../kit/studio/ref-memory.mjs'), { checkSkills } = await import('../kit/effect-skills.mjs');
const USE = require('../kit/effect-use.cjs'), WE = require('../kit/word-edits.cjs'), R = require('../kit/rules.cjs');
const PY = [join(ROOT, '.venv/bin/python'), join(ROOT, '.venv/Scripts/python.exe')].find(f => existsSync(f)) || process.env.PYTHON || 'python3';
const FF = spawnSync('ffmpeg', ['-version']).status === 0, PIL = spawnSync(PY, ['-c', 'import PIL']).status === 0, OCR = FF && spawnSync(PY, ['-c', 'import cv2, rapidocr_onnxruntime']).status === 0;
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };

// ---- two videos, each a draft of one take with its words ----
const A = `learns-${process.pid}-a`, B = `learns-${process.pid}-b`, jobDir = j => join(ROOT, 'jobs', j);
const LINES = ['I quit my job to film elk.', 'Nothing happened for two weeks.', 'But in three months we hit 10,000 followers.', 'Comment COD and I will send you the guide.'];
function draft(job, lines = LINES) {
  const b = join(jobDir(job), 'build'), words = []; mkdirSync(b, { recursive: true });
  lines.forEach((l, i) => l.split(' ').forEach((w, k) => words.push([+(i * 4 + 0.1 + k * 0.36).toFixed(2), +(i * 4 + 0.4 + k * 0.36).toFixed(2), w])));
  writeFileSync(join(b, 'words.json'), JSON.stringify({ 'take.mp4': words })); writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 8 }, { file: 'take.mp4', in: 8, out: lines.length * 4, transition: 'whip-pan' }] }));
  writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ mode: 7, start: 0.1, end: 2, text: 'quit my job', key: 'quit' }, { mode: 7, start: 4.1, end: 6, text: 'Nothing happened' }, { mode: 7, start: 9, end: 11, text: 'three months' }, { mode: 7, start: 12.1, end: 13.4, text: 'comment COD', key: 'COD', words: [[12.1, 12.4, 'comment'], [12.5, 12.8, 'COD']] }] }) + ';\n');
}
const use = (o = {}) => ({ moments: ['hook', 'claim'], when: 'On the first line, when one phrase carries it', where: 'Round the head and shoulders, off the face', pairs: 'a plain cut after it, so it lands', avoid: 'using it on two lines in a row, or with a tight crop', example: 'On "film elk", the two words bend round the head', ...o });
const bent = { name: 'Bent chalk words', what: 'two chalk colored words bend round the head with a soft shadow', type: 'title', make: { title: { effect: ['titleBuild:arc'], shadow: 'soft', color: '#f4f1e8' } }, use: use() };

// ---- Studio and the agent's tools, started again as often as needed ----
const env = { ...process.env, CI: '1', STUDIO_TX_SIGNOFF: '1', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', STUDIO_VLM: 'off', STUDIO_PREVIEWS: 'off', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_TX: 'tests/fixtures/fake-tx.mjs', CHROME_PATH: join(work, 'no-chrome') };
let srv, client, url;
async function start() {
  srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env }); let out = '';
  url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out.slice(-800)}`))); });
  client = new Client({ name: 'test-agent', version: '1' }); await client.connect(new StdioClientTransport({ command: process.execPath, args: [join(KIT, 'mcp.mjs')], cwd: ROOT, env: { ...env, STUDIO_PORT: url.split(':').pop() }, stderr: 'ignore' }));
}
const stop = async () => { try { await client.close(); } catch {} if (srv) { const s = srv; srv = null; await new Promise(ok => { s.on('close', ok); s.kill(); }); } };
const call = async (name, a = {}) => { const r = await client.callTool({ name, arguments: a }); if (r.isError) throw new Error(r.content[0].text); return r.structuredContent; };
const post = async (p, b, h = {}) => { const r = await fetch(url + p, b === undefined ? { headers: h } : { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json().catch(() => null) }; };
const say = async text => { assert.strictEqual((await post('/api/chat', { text })).status, 200); return C.load().chat.filter(m => m.role === 'user').at(-1).id; };
const open = job => { const s = C.load(); Object.assign(s, { job, clips: 'clips', outputs: [] }); C.save(s); };

try {
  await t('every effect the agent can pick says when, where, what it goes with, what to avoid, and an example', () => {
    const ids = [...FX.effectCatalog().map(x => x.id), ...require('../kit/spoken-fx.json').effects.map(e => 'spoken:' + e.id)], bad = ids.map(id => [id, USE.useErrs(USE.useOf(id))]).filter(x => x[1].length);
    assert.ok(ids.length > 300); assert.deepStrictEqual(bad.slice(0, 5), []); assert.deepStrictEqual(checkSkills(), [], 'the skill files follow the catalogs');
    const hook = FX.guide({ moment: 'hook' }); assert.ok(hook.length > 5 && hook.every(x => x.use.moments.includes('hook') && x.use.example)); assert.ok(FX.guide().every(x => x.moments && !x.use), 'the whole list stays short');
    // a font somebody fetched for a video (kit/fonts/local, never committed) is in that list too, and says the same as every other pick: from its kind, the role it
    // fits and the reel it was fetched for. The ones on this computer are among the ids above; these are made up, so the rule is tested with none there too
    const fetched = (kind, roles, more) => USE.fetchedUse({ family: 'Finger Paint', file: 'local/FingerPaint-Regular.ttf', kind, roles, ...more });
    for (const [kind, roles, as] of [['rough brush', ['accent'], /^As accent, /], ['script', ['accent'], /^As accent, /], ['condensed', ['hero', 'sub'], /^As hero or sub, /], ['serif', ['hero', 'sub'], /^As hero or sub, /]]) {
      const u = fetched(kind, roles, { for: 'DgX1p06g24W' }); assert.deepStrictEqual(USE.useErrs(u), [], kind); assert.ok(as.test(u.when) && u.when.includes(`Finger Paint (${kind})`) && u.when.endsWith('Fetched for the reel DgX1p06g24W.') && u.example.includes('Finger Paint') && /on this computer only/.test(u.avoid), JSON.stringify(u));
    }
    assert.ok(fetched('script', ['accent']).when.endsWith('Fetched on this computer.') && !USE.useErrs(fetched('wide', ['hero', 'sub'], { family: 'A'.repeat(40), for: 'a next-level reel '.repeat(9) })).length, 'with no reel, or one whose name is no plain word, it still says all of it');
    assert.deepStrictEqual([USE.fetchedUse(R.fontFaces().anton), USE.useOf('fontFace:no-such-font')], [null, null], 'a font we ship has guidance of its own, and one that is not there has none');
  });

  await t('lessons: the same point is merged and counted, another one is not', () => {
    const a = MEM.lesson({ lesson: 'Hold the call to action on screen for at least 2 seconds', tags: ['cta', 'titles'], job: A }), b = MEM.lesson({ lesson: 'The CTA title went after 1 second, hold it 2 seconds', tags: ['cta'], job: B }), c = MEM.lesson({ lesson: 'Use fewer big words in the opening', tags: ['hook'] });
    assert.deepStrictEqual([a.merged, b.merged, b.entry.count, c.merged], [false, true, 2, false]); assert.strictEqual(MEM.list('lessons').length, 2); assert.ok(/seen 2 times/.test(MEM.index().text)); assert.deepStrictEqual(b.entry.seen.map(x => x.job), [A, B]);
  });

  await t('the store: only small files, no way out of its folder, and it asks before it keeps something big', () => {
    for (const f of ['x.mp4', '../x.json', 'entry.json']) assert.throws(() => MEM.put('styles', 'x', {}, { [f]: 'a' }), /never video|small text/); assert.throws(() => MEM.get('effects', '../../state'), /name/); assert.throws(() => MEM.put('jobs', 'x', {}), /kind/);
    const big = { 'a.txt': 'x'.repeat(MEM.CAPS.entry + 10) }; assert.throws(() => MEM.put('styles', 'big', {}, big), e => e.ask && /Ask the person/.test(e.message)); assert.ok(!MEM.get('styles', 'big')); assert.ok(MEM.put('styles', 'big', {}, big, { big: true })); assert.ok(MEM.remove('styles', 'big'));
    assert.deepStrictEqual(readdirSync(MEM.dir()).filter(f => f.startsWith('.')), [], 'nothing left half done');
    MEM.put('styles', 'kept', { title: 'Kept' }); renameSync(join(MEM.dir(), 'styles', 'kept'), join(MEM.dir(), '.old-1-styles-kept')); MEM.index(); assert.ok(MEM.get('styles', 'kept'), 'a stop between the two moves loses nothing'); MEM.remove('styles', 'kept');
    // what Studio keeps by itself (auto) is over the size of an entry without asking, but counts toward the total: the oldest references make room, the person's entries never go
    const caps = { ...MEM.CAPS }, kb = n => ({ 'a.txt': 'x'.repeat(n * 1000) }), tick = () => { const t0 = Date.now(); while (Date.now() === t0); }, theirs = MEM.list().length;
    try {
      Object.assign(MEM.CAPS, { entry: 10e3, total: MEM.total() + 50e3 }); for (const n of ['ref-old', 'ref-mid', 'ref-new']) { MEM.put('references', n, {}, kb(20), { auto: true }); tick(); }
      assert.deepStrictEqual(MEM.list('references').map(e => e.name), ['ref-new', 'ref-mid'], 'the oldest reference made room'); assert.ok(MEM.total() <= MEM.CAPS.total && MEM.list().length === theirs + 2);
      assert.throws(() => MEM.put('styles', 'from-a-reel', {}, kb(400), { auto: true }), e => /Memory page/.test(e.message) && !e.ask); assert.strictEqual(MEM.list().length, theirs + 2, 'nothing goes when it would not fit anyway');
    } finally { Object.assign(MEM.CAPS, caps); for (const n of ['ref-old', 'ref-mid', 'ref-new']) MEM.remove('references', n); }
  });

  // a reference: what it does, and one thing Studio cannot do
  draft(A); mkdirSync(join(work, 'ref')); writeFileSync(join(work, 'ref', 'Reel.md'), '# a reel\n'); mkdirSync(SD, { recursive: true });
  const item = { id: 1, out: join(work, 'ref'), file: join(work, 'ref.mp4'), status: 'ready', title: 'The cod reel' };
  { const s = C.defaultState(); Object.assign(s, { job: A, clips: 'clips' }); Object.assign(s.reference, { mode: 'look', status: 'ready', active: 1, queue: [item], out: item.out, file: item.file, extracted: { colors: [] } }); C.save(s); }
  const e = (id, studio_effect, at, o = {}) => ({ id, kind: 'text', studio_effect, status: studio_effect ? 'has' : 'missing', description: id.replace(/-/g, ' '), times: [{ start: at, end: at + 1 }], ...o });
  const seenFx = [e('words-round-the-head', 'titleBuild:cluster', 0.4), e('numbers-that-count', 'titleEffect:count-up', 7), e('chalk-words-bend-round-the-head', null, 3, { missing_detail: 'no chalk color on a bend' }), e('sketch', null, 5, { description: 'the person turns into a pencil drawing', missing_detail: 'no sketch filter' })];
  await start();

  await t('what the agent builds is saved with how to use it, and the reference list says Studio has it', async () => {
    await call('studio_save_effect_inventory', { effects: seenFx });
    await assert.rejects(call('studio_save_to_library', { ...bent, use: { ...use(), avoid: '' } }), /use\.avoid/); await assert.rejects(call('studio_save_to_library', { ...bent, make: { title: { effect: 'titleBuild:nope' } } }), /cannot go on a title/);
    // preview.file: only a picture a tool made in this kit, given as a full path the way the tools give it; never one from anywhere else
    const pic = f => { if (FF) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x336699:s=64x64', '-frames:v', '1', f]); else writeFileSync(f, 'x'); return f; };
    await assert.rejects(call('studio_save_to_library', { ...bent, preview: { file: pic(join(work, 'outside.jpg')) } }), /preview\.file/, 'a picture from outside the kit');
    const r = await call('studio_save_to_library', { ...bent, from: { ref: 1, id: 'chalk-words-bend-round-the-head', t: 3 }, ...(FF ? { preview: { file: pic(join(jobDir(A), 'build', 'look.jpg')) } } : {}) });
    assert.strictEqual(r.saved, 'learned:bent-chalk-words'); assert.deepStrictEqual(r.nowHas.map(x => x.id), ['chalk-words-bend-round-the-head']);
    const sc = await call('studio_make_scene', { name: 'Drifting lines', kind: 'graphic', html: '<div class="l">{{text}}</div>', css: '.l{color:#fff}', seconds: 1.5, box: { x: 0, y: 0.6, w: 1, h: 0.2 } });
    await call('studio_save_to_library', { name: 'Drifting lines', what: 'thin white lines drift under a word', type: 'graphic', make: { scene: sc.scene.id }, use: use({ moments: ['story'] }) }); await call('studio_make_scene', { remove: sc.scene.id });
  });

  await t('after a restart it is there, in a new video: the catalog shows it, and it goes on any words with its saved parameters', async () => {
    await stop(); await start(); draft(B); open(B);
    const cat = (await call('studio_effect_catalog', { kind: 'learned' })).effects, x = cat.find(q => q.id === 'learned:bent-chalk-words'); assert.ok(x && /The cod reel at 3 s/.test(x.learned.from) && x.use.example, JSON.stringify(cat).slice(0, 300));
    assert.ok((await call('studio_memory_index')).text.includes('bent-chalk-words')); assert.ok((await call('studio_memory_get', { name: 'locked-on' })).skill.includes('set_word_edits'));
    const u = await call('studio_use_library_item', { name: 'learned:bent-chalk-words', say: 'two weeks', layer: 'behind' }); assert.ok(u.use.avoid); await call('studio_use_library_item', { name: 'drifting-lines', say: 'followers' }); await assert.rejects(call('studio_use_library_item', { name: 'drifting-lines', say: 'not said here' }), /not said/);
    WE.applyToBuild(join(jobDir(B), 'build')); const f = R.readCaptions(join(jobDir(B), 'build', 'captions.js')).flips, w = f.find(q => q.text === 'two weeks'), g = f.find(q => q.mode === 39);
    assert.deepStrictEqual([w.build, w.shadow, w.color, w.layer], ['arc', 'soft', '#f4f1e8', 'behind']); assert.ok(g && /Drifting lines/.test(g.sceneName) && g.text === 'followers', 'a scene that was deleted comes back from the library');
    // a later reference that does the same thing: it is not missing any more
    const inv = await call('studio_save_effect_inventory', { effects: [e('curved', null, 1, { description: 'two chalk colored words that bend round the head', missing_detail: 'cannot' })] }); assert.deepStrictEqual(inv.builtBefore, [{ id: 'curved', studio_effect: 'learned:bent-chalk-words' }]);
    await call('studio_save_effect_inventory', { effects: seenFx });
  });

  await stop(); env.STUDIO_MODE = 'gated'; await start(); // Legacy effect menu, generated plan and waiver.
  await t('a chat that never names an effect: the plan fits the opening, the number and the ask, and the person only says yes or pushes back', async () => {
    open(A); assert.strictEqual((await post('/api/draft', {})).status, 409); await assert.rejects(call('studio_run', { action: 'draft' }), /Waiting for/);
    await say('make it look like these'); const first = await call('studio_wait_for_message', { timeout_s: 2 }); assert.strictEqual(first.messages.at(-1).text, 'make it look like these'); assert.ok(first.context.notes.file.endsWith('NOTES.md'));
    // the list of what the references do comes first, and their answer to it
    await assert.rejects(call('studio_plan_video'), /have not said which effects/); const L = await call('studio_effect_pick'); assert.ok(L.posted && L.items.length); await new Promise(r => setTimeout(r, 30)); const all = await say('all you can do'); assert.strictEqual((await call('studio_effect_pick', { use: 'all', message: all })).all, true);
    const P = await call('studio_plan_video'), beats = P.plan.beats, useOf = id => USE.useOf(id) || (MEM.learnedBy(id) || {}).use;
    for (const m of ['hook', 'number', 'cta']) { const b = beats.find(x => x.moments.includes(m)); assert.ok(b && b.fires.some(f => useOf(f.id).moments.some(x => b.moments.includes(x))), `${m}: ${JSON.stringify(b)}`); assert.ok(b.fires.every(f => f.why.length > 5)); }
    assert.ok(beats.find(b => b.moments.includes('hook')).fires.some(f => f.id === 'titleBuild:cluster'), 'the opening follows the reference'); assert.ok(/0:00/.test(P.tellThem) && /pencil drawing/.test(P.tellThem), 'what cannot be done is said'); assert.ok(!/studio_|title[A-Z]\w+:|effect:|learned:|transition:/.test(P.tellThem), P.tellThem);
    assert.ok(P.lessons.some(x => /call to action/.test(x))); await call('studio_reply', { text: P.tellThem });
    await assert.rejects(call('studio_plan_video', { message: 1 }), /from before this plan/);
    // a pushback: noted, kept as a lesson, planned again
    const no = await say('less happening at the start please'); const N = await call('studio_job_notes', { add: [{ kind: 'pushback', text: 'Less at the start: one thing only', message: no }, { kind: 'ask', text: 'send a vertical and a square' }] }); assert.ok(/less happening at the start/.test(N.notes) && /studio_memory_lesson/.test(N.next));
    await call('studio_memory_lesson', { lesson: 'Only one thing happens in the opening', tags: ['hook'], what: 'they asked for less' });
    await assert.rejects(call('studio_plan_video', { beats: [{ n: 1, fires: [] }] }), /nothing on it fits/); await assert.rejects(call('studio_plan_video', { beats: [{ n: 1, fires: [{ id: 'titleStyle:slash', say: 'never said', why: 'because' }] }] }), /is not said/);
    const one = await call('studio_plan_video', { beats: [{ n: 1, fires: [{ id: 'titleBuild:cluster', say: 'film elk', why: 'your reference opens this way' }] }] }); assert.strictEqual(one.plan.beats[0].fires.length, 1);
    const yes = await say('yes, nice'), ok = await call('studio_plan_video', { message: yes }); assert.ok(ok.effects.some(x => x.id === 'words-round-the-head')); assert.strictEqual(FX.waiting(C.load()), null, 'their yes is their choice from the references');
    const on = WE.read(jobDir(A)).titles.find(x => x.say === 'film elk'); assert.deepStrictEqual([on.effect, on.plan], [['titleBuild:cluster'], true], 'it sits on its words'); const d = await post('/api/draft', { by: 'agent' }); assert.ok(!/Waiting for the (plan|effects)/.test((d.j || {}).error || ''), JSON.stringify(d.j).slice(0, 200));
    for (let i = 0; i < 100 && (C.load().task || {}).status === 'running'; i++) await new Promise(r => setTimeout(r, 100));
  });

  await t('"looks good" in the chat signs off the cards, with the message that says so', async () => {
    rmSync(join(jobDir(A), 'build'), { recursive: true, force: true }); draft(A); open(A); const sb = async () => (await call('get_storyboard')).signoff; assert.strictEqual((await sb()).allReady, false);
    const old = C.load().chat.filter(m => m.role === 'user')[0].id, bot = C.load().chat.find(m => m.role === 'assistant').id; for (const message of [old, bot, 9999]) await assert.rejects(call('approve_storyboard', { message }), /message/);
    const card = (await call('get_storyboard')).cards.find(c => c.problems.some(f=>f.measurement==='reference evidence'));
    const refFlag = card.problems.find(f=>f.measurement==='reference evidence');
    const approved = await say('waive '+refFlag.drift);
    await call('waive_flag',{message:approved,card:card.n,drift:refFlag.drift,why:'Keep the approved layout while the reference footage is unavailable.'});
    await new Promise(r => setTimeout(r, 30)); const some = await say('cards 1 and 2 are good'); assert.deepStrictEqual((await call('approve_storyboard', { message: some, cards: [1, 2] })).signed, [1, 2]); assert.strictEqual((await sb()).readyCount, 2); await assert.rejects(call('approve_storyboard', { message: some, cards: [77] }), /no card 77/);
    assert.strictEqual((await call('approve_storyboard', { message: await say('all good now') })).signoff.allReady, true); const notes = (await call('studio_job_notes')).notes; assert.ok(/Looks good: storyboard cards 1, 2 \(their message \d+: "cards 1 and 2 are good"\)/.test(notes), notes); assert.ok(existsSync(join(jobDir(A), 'NOTES.md')));
  });

  await stop(); delete env.STUDIO_MODE; await start();
  await t('a long chat comes shortened, and what it decided stays', async () => {
    const s = C.load(); for (let i = 0; i < 60; i++) C.applyPatch(s, { reply: 'line ' + i }); C.save(s); const g = await call('studio_get_state'); assert.strictEqual(g.state.chat.length, 30); assert.ok(g.earlierChat.lines >= 30 && g.earlierChat.decided.some(x => /Looks good/.test(x)) && g.earlierChat.decided.some(x => /vertical and a square/.test(x)));
    assert.strictEqual(C.load().chat.length, s.chat.length, 'the page keeps its chat');
  });

  await t('the look back at a render finds what is off, on its own', () => {
    const b = join(jobDir(A), 'build'), caps = R.readCaptions(join(b, 'captions.js')), cut = JSON.parse(readFileSync(join(b, 'cut.json'), 'utf8')), words = JSON.parse(readFileSync(join(b, 'words.json'), 'utf8'))['take.mp4'].map(([start, end, word]) => ({ start, end, word }));
    caps.flips.push({ mode: 0, start: 8.2, end: 9, text: 'bananas are yellow' }); const F = RR.findings(caps, cut, words, { face: { elements: [{ start: 1, text: 'quit my job' }] }, text: { pairs: [] } }), has = k => F.find(x => x.check === k);
    assert.ok(/needs 2 s/.test(has('call to action too short').what) && has('call to action too short').must); assert.ok(has('dead air') && /bananas/.test(has('text does not match the speech').what) && has('no text') && has('text over the face').must);
    caps.flips = [{ mode: 7, start: 0, end: 99, text: 'comment COD', cta: true }]; assert.ok(!RR.findings(caps, { ...cut, segs: [{ file: 'take.mp4', in: 12, out: 16 }] }, words.slice(-9).map(w => ({ ...w, start: w.start - 12, end: w.end - 12 }))).some(x => /call to action/.test(x.check)));
  });

  await t('the agent scores its render against the references before it says it is done; the gaps become lessons', async () => {
    if (!FF) return skip('no ffmpeg for the render test');
    const reel = join(jobDir(A), 'reel-v1.mp4'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=s=270x480:r=12:d=16', '-pix_fmt', 'yuv420p', reel]); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=navy:s=270x480:r=12:d=10', '-pix_fmt', 'yuv420p', item.file]);
    const scores = o => ['hook', 'text', 'pace', 'effects', 'cuts', 'ending'].map(area => ({ area, score: 8, at: 1, saw: 'the words come in round the head, as theirs do', reference: FX.target(C.load(), 1).key, ...(o || {})[area] }));
    await assert.rejects(call('studio_judge_render', { scores: scores() }), /studio_review_render/); await assert.rejects(call('studio_reply', { text: 'Done!' }), /Read every frame of reel-v1\.mp4 first: studio_render_frames with output: "reel-v1\.mp4" \(0 of 192 frames read\)/, 'nothing is said about a render before every frame of it is read'); await assert.rejects(call('studio_set_selections', { reply: 'Done!' }), /Read every frame of reel-v1\.mp4 first/, 'nor through the other way to reply');
    for (let r = await call('studio_render_frames'); !r.done; r = await call('studio_render_frames', { output: r.output.split('/').pop(), chunk: r.chunk, saw: r.sheets.map(x => 'frames ' + x.frames.join(' to ') + ': the test picture and its counter, no text') })) assert.ok(r.sheets.length && r.sheets.every(x => existsSync(x.file)));
    assert.ok(/not judged yet/.test((await call('studio_reply', { text: 'Done!' })).reminder));
    process.env.STUDIO_REF_MEMORY = '1'; await RM.remember(C.load(), 1); const kept = MEM.get('references', MEM.slug(FX.target(C.load(), 1).key)); assert.ok(kept.frames.length && kept.effects === seenFx.length && kept.files.every(f => !/\.mp4$/.test(f)) && kept.files.some(f => /effects\.json$/.test(f))); rmSync(item.file);
    const v = await call('studio_review_render'); assert.ok(v.findings.some(x => /call to action/.test(x.check))); if (PIL) assert.ok(v.sheets[0].reference && existsSync(v.sheets[0].file), 'our reel above the reference, whose video is gone');
    await assert.rejects(call('studio_judge_render', { scores: scores().slice(1) }), /hook: score it/); await assert.rejects(call('studio_judge_render', { scores: scores({ hook: { score: 10 }, text: { score: 10 }, pace: { score: 10 } }) }), /red flag/); await assert.rejects(call('studio_judge_render', { scores: scores({ pace: { score: 4 } }) }), /say the gap/);
    const j = await call('studio_judge_render', { scores: scores({ ending: { score: 5, at: 13, saw: 'the ask is gone after half a second' } }), gaps: [{ what: 'the ask left too early', next: 'Keep the call to action on screen for 2 seconds', tags: ['ending', 'cta'] }] });
    assert.strictEqual(j.verdict, 'needs work'); assert.strictEqual(j.lessons[0].merged, true, 'the lesson was there already'); assert.strictEqual((await call('studio_reply', { text: 'Not done yet: the ask leaves too early.' })).reminder, undefined);
  });

  await t('"keep this style" shows the points first, saves after their yes, and works on another video', async () => {
    const s0 = C.load(); C.applyPatch(s0, { fontRoles: { hero: 'anton' }, pace: { energy: 'punchy' } }); C.save(s0);
    const look = await call('studio_save_style', { name: 'Elk style' }); assert.ok(look.saved === false && look.showThem.some(x => /Anton/.test(x))); assert.ok(!MEM.get('styles', 'elk-style')); await assert.rejects(call('studio_save_style', { name: 'Elk style', message: C.load().chat.find(m => m.role === 'user').id }), /message/);
    assert.strictEqual((await call('studio_save_style', { name: 'Elk style', message: await say('yes keep it') })).saved, true); const s = C.load(); s.fontRoles = {}; delete s.pace.energy; C.save(s); open(B); await call('studio_use_style', { name: 'elk-style' }); assert.deepStrictEqual([C.load().fontRoles, C.load().pace.energy], [{ hero: 'anton' }, 'punchy']); open(A);
  });

  await t('the run report says what was asked, chosen, taken from which reference, saved, reused, signed off and missing', async () => {
    const r = await call('studio_run_report'); assert.ok(r.asked.some(x => x.said === 'make it look like these') && r.asked.some(x => /vertical and a square/.test(x.openAsk || ''))); assert.ok(r.chose[0].fires[0].why && r.fromReferences[0].effects.some(x => x.effect === 'words round the head' && x.at[0] === 0.4));
    assert.ok(r.library.made.some(x => x.name === 'bent-chalk-words') && r.signedOff.some(x => /Looks good/.test(x.text)) && r.pushbacks.length && r.lessons.length); assert.ok(r.gaps.some(x => /pencil drawing/.test(x.effect || ''))); if (FF) assert.strictEqual(r.renders[0].judge.verdict, 'needs work'); open(B); assert.ok((await call('studio_run_report')).library.reused.some(x => x.name === 'bent-chalk-words')); open(A);
  });

  await t('the memory page: the person changes, deletes, exports and imports; nobody else deletes', async () => {
    const page = { 'x-studio-page': '1' }, v = (await post('/api/memory')).j; assert.ok(v.entries.length > 4 && /<div id="root"/.test(await (await fetch(url + '/memory')).text())); const L = v.entries.find(x => x.kind === 'lessons');
    assert.strictEqual((await post('/api/memory/item', { kind: 'lessons', name: L.name, action: 'delete' })).status, 403); assert.strictEqual((await post('/api/memory/item', { kind: 'lessons', name: L.name, title: 'A clearer lesson' }, page)).status, 200); assert.strictEqual(MEM.get('lessons', L.name).title, 'A clearer lesson');
    const zip = Buffer.from(await (await fetch(url + '/api/memory/export')).arrayBuffer()); assert.strictEqual(zip.subarray(0, 2).toString(), 'PK'); assert.ok(!zip.includes('.export-'), 'the zip leaves its own file out');
    // another site cannot start an export (an <img> is a plain GET); two at once each get the whole memory, from a folder of their own that is gone once sent
    assert.strictEqual((await post('/api/memory/export', undefined, { 'sec-fetch-site': 'cross-site' })).status, 403);
    const two = await Promise.all([0, 1].map(async () => Buffer.from(await (await fetch(url + '/api/memory/export')).arrayBuffer()))); assert.ok(two.every(z => z.equals(zip)), 'two exports at once are each whole');
    for (let i = 0; readdirSync(MEM.dir()).some(f => f.startsWith('.export')); i++) { assert.ok(i < 50, 'the export folders are removed'); await new Promise(r => setTimeout(r, 100)); }
    for (const k of ['lessons', 'effects']) rmSync(join(MEM.dir(), k), { recursive: true, force: true });
    const send = b => fetch(url + '/api/memory/import', { method: 'POST', headers: page, body: b }); const r = await (await send(zip)).json(); assert.ok(r.added.includes('effects/bent-chalk-words') && MEM.learnedBy('learned:bent-chalk-words')); assert.strictEqual((await send(Buffer.from('not a zip'))).status, 400);
  });

  await t('a reference keeps every text on screen: the words, when, how big, what color and where', async () => {
    assert.strictEqual(RM.asSaid('SAYITS', [{ start: 1, end: 1.2, word: 'say' }, { start: 1.2, end: 1.5, word: 'its' }], 1, 1.4), 'SAY ITS');
    if (!OCR) return skip('no Python with OpenCV and OCR for the text reader'); const f = join(work, 'text.mp4'), font = join(KIT, 'fonts', 'ArchivoBlack-Regular.ttf').replace(/\\/g, '/').replace(/:/g, '\\:');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x203040:s=720x1280:r=12:d=3', '-vf', `drawtext=fontfile='${font}':text='TWO WEEKS':fontsize=92:fontcolor=0xffcc00:x=(w-tw)/2:y=900:enable='between(t,1,2.4)'`, '-pix_fmt', 'yuv420p', f]);
    const x = JSON.parse(execFileSync(PY, [join(KIT, 'ref_text.py'), f], { encoding: 'utf8' }).trim().split('\n').pop()).texts.find(q => /WEEKS/.test(q.text)); assert.ok(x && Math.abs(x.t0 - 1) < 0.4 && Math.abs(x.t1 - 2.4) < 0.5 && x.size === 'big' && x.place === 'low in the frame', JSON.stringify(x)); assert.ok(/^#ff|^#f[0-9a-f]c|^#fe/.test(x.color), x.color);
    // a reel with more text than it keeps: it stops there, and does not hang on the rest of the video
    assert.ok(execFileSync(PY, [join(KIT, 'ref_text.py'), f], { encoding: 'utf8', timeout: 60000, env: { ...process.env, REF_TEXT_ROWS: '1' } }).includes('WEEKS'));
  });
  console.log(`\n${n} tests passed`);
} finally { await stop(); for (const j of [A, B]) rmSync(jobDir(j), { recursive: true, force: true }); rmSync(work, { recursive: true, force: true }); }
