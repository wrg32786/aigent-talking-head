// The notes Studio writes in the chat by itself (kit/studio/chat-notes.mjs). In Loop 4 they were 79 of 116 messages: every elk clip the agent tried, the same paragraph about
// effects twelve times, "captionStyle:one-word was chosen but is not on". And the agent started a new draft before it answered.
// Run: node tests/chat-notes.test.mjs   (part of npm run check)
import assert from 'assert';
import { spawn } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'notes-')); Object.assign(process.env, { STUDIO_DIR: join(work, 'studio'), STUDIO_PREVIEWS: 'off' }); mkdirSync(join(work, 'studio'), { recursive: true });
const C = await import('../kit/studio/core.mjs'), CN = await import('../kit/studio/chat-notes.mjs'), CH = await import('../kit/studio/channel.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const say = (s, reply, kind = 'action') => C.applyPatch(s, { reply, kind, from: 'assistant' }), texts = s => s.chat.map(m => m.text);

try {
  await t('what belongs together is one note, and what was said a moment ago is not said again', () => {
    const s = { ...C.defaultState(), chat: [] }, fixes = (k, who = 'I') => `${who} corrected the transcript (${k} fix${k > 1 ? 'es' : ''}). It needs your sign-off.`; say(s, fixes(4, 'Claude Code')); for (const k of [3, 5, 1]) say(s, fixes(k)); assert.deepStrictEqual(texts(s), [fixes(13)], 'one note, also with one from before that still had a name in it');
    for (let i = 0; i < 3; i++) say(s, 'Transcript signed off (you said ok in the chat). Draft, captions and effects can use it now.'); assert.strictEqual(s.chat.length, 2); say(s, 'Here is what I changed.', 'reply'); say(s, fixes(2)); assert.deepStrictEqual(texts(s).slice(-1), [fixes(2)], 'after an answer it is a new one');
    // the same thing done again after they asked for it is a real change: it is said again. Without their word in between it is not
    const b = { ...C.defaultState(), chat: [] }, on = 'B-roll: Elk on spot 3.'; say(b, on); say(b, 'Sure.', 'reply'); say(b, on); assert.strictEqual(b.chat.length, 2); C.applyPatch(b, { say: 'take it off' }); say(b, 'B-roll: spot 3 cleared.'); C.applyPatch(b, { say: 'no, put it back' }); say(b, on); assert.deepStrictEqual(texts(b).filter(x => x === on).length, 2);
  });

  await t('no names of settings, tools or files: a note loses that sentence, an answer with one is refused', () => {
    const s = { ...C.defaultState(), chat: [] }; say(s, 'The captions are on. captionStyle:one-word was chosen but is not on: another choice rules it out.'); assert.deepStrictEqual(texts(s), ['The captions are on.']); say(s, 'transition:film-burn is off'); assert.strictEqual(s.chat.length, 1);
    C.save({ ...C.defaultState(), job: 'x' }); for (const text of ['I put it on with set_word_edits.', 'titleStyle:hero-word is on now', 'See word-edits.json']) { const r = CH.reply({ text, agent: 'claude' }); assert.ok(r.errs.length && /plain words/.test(r.errs[0]), text); }
    assert.deepStrictEqual(CH.reply({ text: 'The gold words are nearly edge to edge now. Your page: https://www.skool.com/the_aigent.json', agent: 'claude' }).errs, []);
    // a name of their own is no file of ours: one they wrote themselves, one from their word list, and one in quotes (what they said, shown for a sign-off)
    assert.match(CH.reply({ text: 'Next.js is on screen at the start.', agent: 'claude' }).errs[0], /in quotes/); const mine = C.load(); C.applyPatch(mine, { say: 'I built it with Next.js and a script called main.py', toAgent: true }); mine.glossary = [{ say: 'Three.js', heard: ['3 js'] }]; C.save(mine); CH.take(); // the agent reads it (a reply answers only what it was shown, Loop 4e)
    for (const text of ['Next.js is on screen at the start, and main.py right after it.', 'Three.js is written the way you write it now.', 'This is what I heard: "we moved it to Node.js last year". Is that right?']) assert.deepStrictEqual(CH.reply({ text, agent: 'claude' }).errs, [], text);
    assert.match(CH.reply({ text: 'Next.js is in, see captions.js', agent: 'claude' }).errs[0], /"captions\.js"/, 'the one that is ours is still refused'); say(mine, 'Next.js is written as one word now.'); assert.deepStrictEqual(texts(mine).slice(-1), ['Next.js is written as one word now.']);
  });

  await t('B-roll: nothing is said while the agent tries clips, then one line for what is really different, cleared spots too', () => {
    const s = { job: 'x', broll: { x: { slots: { 3: { clip: 'sunset' } } } } }, b = s.broll.x, name = id => ({ elk: 'Elk (Cervus canadensis)', page: 'Your Skool page.png' })[id] || id, put = (n, clip, by = 'Claude Code') => { CN.touched(b, n, by); if (clip) b.slots[n] = { clip }; else delete b.slots[n]; };
    for (const n of [1, 2, 4, 9, 13]) put(n, 'elk'); for (const n of [1, 2, 4, 9, 13]) put(n, null); assert.strictEqual(CN.broll(s, name), null, 'tried and taken away again');
    put(1, 'elk'); put(2, 'elk'); put(13, 'page'); put(3, null); put(7, 'elk', 'you'); assert.strictEqual(CN.broll(s, name), 'B-roll: Elk on spots 1 and 2; Your Skool page on spot 13; spot 3 cleared.'); assert.strictEqual(CN.broll(s, name), null, 'once');
  });

  await t('B-roll that picked itself is said once, and again only when something new is there', () => {
    // Loop 4c: five drafts, five notes. Three of them said what was said before
    const b = {}, runs = [[1, 1, 1], [0, 1, 1], [0, 2, 1], [0, 2, 1], [0, 2, 1]].map(([placed, waits, needs]) => CN.picked(b, { placed, waits, needs }));
    assert.deepStrictEqual(runs, ['B-roll picked itself: 1 placed from what you said, 1 idea waits for you, 1 slot needs a clip. See the B-roll step.', null, 'B-roll picked itself: 2 ideas wait for you, 1 slot needs a clip. See the B-roll step.', null, null]);
    assert.strictEqual(CN.picked(b, { placed: 0, waits: 1, needs: 0 }), null, 'less than before is no news'); assert.match(CN.picked(b, { placed: 0, waits: 1, needs: 2 }), /1 idea waits for you, 2 slots need a clip/); assert.match(CN.picked(b, { placed: 2, waits: 1, needs: 2 }), /^B-roll picked itself: 2 placed/, 'a shot it placed is always new');
    assert.strictEqual(CN.picked({}, { placed: 0, waits: 0, needs: 0 }), null, 'nothing to say'); assert.match(CN.picked({}, { placed: 0, waits: 0, needs: 1 }), /1 slot needs a clip/);
    // a fresh edit of the same video starts again: what was said was about the old one
    const s = { ...C.defaultState(), job: 'x', broll: { x: { slots: { 2: { clip: 'elk' } }, ideas: {}, pickTold: { waits: 2, needs: 1 } } } }; C.clearBrollTimeline(s); assert.match(CN.picked(s.broll.x, { placed: 0, waits: 1, needs: 1 }), /1 idea waits for you, 1 slot needs a clip/);
  });

  await t('a note never names the program the agent runs in, or any other: what the agent did is said as "I"', () => {
    // Loop 4c: "Claude Code corrected the transcript (3 fixes)". Eleven notes were written with a name in them: none is any more
    const files = [...readdirSync(join(KIT, 'studio')).filter(f => f.endsWith('.mjs')).map(f => join('studio', f)), 'mcp.mjs'], NAMED = /(?:reply:|note =|text =) `[^`\n]*?(?:\$\{(?:(?:who|by|a\.by|mm\.from)(?: ?\|\|[^}]*)?\}|(?:\w+\.)?prettyName\(|agentName\()|Whisper)[^`\n]{0,60}/g;
    assert.deepStrictEqual(files.flatMap(f => [...readFileSync(join(KIT, f), 'utf8').matchAll(NAMED)].map(m => `kit/${f}: ${m[0]}`)), [], 'a note with the name of who did it: say "I"');
    assert.ok(NAMED.test('note = `${who} corrected the transcript`') && 'reply: `${by || \'Your agent\'} made 2 clips`'.match(NAMED) && 'reply: `Back to what Whisper heard`'.match(NAMED) && !'note = `Signed off (${by === \'page\' ? \'you pressed Approve\' : \'you said ok\'})`'.match(NAMED), 'the check finds one');
    // a change made in the terminal: one line, from the assistant like every other note
    const s = { ...C.defaultState(), chat: [] }, text = CH.actionNote(s, ['captionStyle pill', 'transition zoom']); assert.strictEqual(text, 'Changed: caption style pill, transition zoom (from your agent).'); assert.deepStrictEqual([s.chat[0].from, s.chat[0].kind], ['assistant', 'action']);
  });

  await t('the effects they picked: short, in their words and numbers, only when it changed. The judge: in words, and only about a finished video', () => {
    const s = {}, miss = [{ ref: 'a', id: 'rings', description: 'Rings of heavy red capitals turn round the person, and fly out past the camera' }, { ref: 'b', id: 'fade', description: 'Titles leave with a short plain fade' }], items = [{ n: 9, ref: 'a', id: 'rings' }, { n: 46, ref: 'b', id: 'fade' }], x = CN.effects(s, miss, items);
    assert.strictEqual(x, 'Not in this draft from what you picked: 9 (rings of heavy red capitals) and 46 (titles leave with a short plain fade).'); assert.strictEqual(CN.effects(s, miss, items), null, 'the same is not said again'); assert.match(CN.effects(s, miss.slice(1), items), /: 46 /); assert.strictEqual(CN.effects(s, [], items), null);
    // lap3: "some words come late" twice named no word, and on the second render the word came early
    assert.strictEqual(CN.checked('jobs/x/reel-v2.mp4', { open: 1, flags: ['word timing'], timing: [{ word: 'Comment', off: 0.33 }, { word: 'content,', off: -0.63 }] }), 'I checked the finished video. Not like your reel yet: "Comment" comes up 0.33 s after you say it and "content" 0.63 s before.');
    assert.strictEqual(CN.checked('jobs/x/reel-v2.mp4', { open: 1, flags: ['word timing'] }), 'I checked the finished video. Not like your reel yet: some words come up off their time.');
    assert.strictEqual(CN.checked('jobs/x/build/quick/quick.mp4', { open: 3, flags: ['pace'] }), null); assert.strictEqual(CN.checked('jobs/x/reel-v1.mp4', { open: 2, flags: ['pace', 'missing words'] }), 'I checked the finished video. Not like your reel yet: the pace of the cuts and a few words are not on screen.'); assert.match(CN.checked('jobs/x/reel-v1.mp4', { open: 0, flags: [] }), /in order/);
  });

  await t('Studio: the agent answers what they wrote before it drafts. The person\'s own click never waits', async () => {
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_VLM: 'off', STUDIO_CHAT: 'agent', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome') } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); }), post = async (p, body) => { const r = await fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, j: await r.json() }; };
      const s = C.load(); C.applyPatch(s, { say: 'whoa, the elk is covering almost the whole video', toAgent: true }); C.save(s); const m = C.load().chat.filter(x => x.role === 'user').pop();
      for (const p of ['/api/draft', '/api/quick', '/api/render']) { const r = await post(p, { by: 'agent' }); assert.ok(r.status === 409 && /waiting for an answer to message \d+: "whoa, the elk/.test(r.j.error) && /studio_reply/.test(r.j.error), p + JSON.stringify(r).slice(0, 300)); assert.ok(!/waiting for an answer/.test((await post(p, {})).j.error || ''), p + ' from the page'); }
      assert.deepStrictEqual(CH.reply({ text: 'I keep the elk to two seconds.', replyTo: m.id, agent: 'claude' }).errs, []); assert.ok(!/waiting for an answer/.test((await post('/api/draft', { by: 'agent' })).j.error || ''), 'answered: it goes on');
    } finally { srv.kill(); }
  });
  for (const mode of ['ai-first', 'gated']) await t(`Studio: automatic B-roll notes after a ${mode} draft`, async () => {
    // a take, a draft by the stand-in engine (three lines, one with a number), no Chrome and no keys: the ideas wait, nothing is placed
    const job = `notes-${mode}-${process.pid}`, take = `inbox/studio/${job}/take.mp4`, clip = Buffer.alloc(40e3); clip.writeUInt32BE(32, 0); clip.write('ftypisom', 4); mkdirSync(dirname(join(ROOT, take)), { recursive: true }); writeFileSync(join(ROOT, take), clip);
    C.save({ ...C.defaultState(), job, footage: [take], asIs: true });
    const srv = spawn(process.execPath, [join(KIT, 'studio/server.mjs'), '--port', '0', '--no-open'], { cwd: ROOT, env: { ...process.env, CI: '1', STUDIO_REEL: 'tests/fixtures/fake-reel.mjs', STUDIO_MODE: mode, STUDIO_BRAIN: '0', STUDIO_VAULT: join(work, 'vault'), STUDIO_VLM: 'off', STUDIO_CHAT: '', STUDIO_AGENT_CLIENT: '', CHROME_PATH: join(work, 'no-chrome'), PEXELS_API_KEY: '', PIXABAY_API_KEY: '' } });
    try {
      let out = ''; const url = await new Promise((yes, no) => { srv.stdout.on('data', d => { out += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(out); if (m) yes(m[1]); }); srv.stderr.on('data', d => { out += d; }); srv.on('close', c => no(new Error(`server exited ${c}: ${out}`))); });
      const wait = ms => new Promise(r => setTimeout(r, ms)), until = async (fn, why) => { for (let i = 0; i < 300; i++) { if (await fn()) return; await wait(100); } throw new Error('timed out: ' + why + '\n' + out.slice(-800)); }, said = () => C.load().chat.filter(m => /^B-roll picked itself/.test(m.text || ''));
      const draft = async () => { const r = await fetch(url + '/api/draft', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); assert.strictEqual(r.status, 202, await r.text()); await until(() => (C.load().task || {}).status === 'done', 'the draft'); };
      await draft();
      if (mode === 'ai-first') {
        assert.equal(said().length, 0);
        assert.deepEqual(C.load().broll[job]?.ideas || {}, {});
        return;
      }
      await until(() => said().length === 1, 'the note after the first draft'); assert.match(said()[0].text, /^B-roll picked itself: \d+ ideas? waits? for you\. See the B-roll step\.$/); const told = C.load().broll[job].pickTold; assert.ok(told.waits >= 1, JSON.stringify(told));
      // they write something, so a note with the same words could be said again (kit/studio/chat-notes.mjs note): it is not, nothing is new.
      // The mark goes when the pick of this draft has looked at what was said, so the test knows it is through
      { const s = C.load(); s.broll[job].pickTold.mark = 1; C.applyPatch(s, { say: 'ok' }); C.save(s); } await draft(); await until(() => !C.load().broll[job].pickTold.mark, 'the pick after the second draft'); assert.strictEqual(said().length, 1, 'the second draft changed nothing on the B-roll spots');
      // what was said is what keeps it quiet: without it, the same draft says it again
      { const s = C.load(); delete s.broll[job].pickTold; C.applyPatch(s, { say: 'and now?' }); C.save(s); } await draft(); await until(() => said().length >= 2, 'the note when it is new'); assert.strictEqual(said().length, 2);
    } finally { srv.kill(); for (const x of [join('jobs', job), join('inbox', 'studio', job)]) rmSync(join(ROOT, x), { recursive: true, force: true }); }
  });
  console.log(`\nchat notes: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
