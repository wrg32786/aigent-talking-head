// Names as the person writes them (kit/names.cjs, kit/studio/names.mjs): in Loop 4 a product called aigent-os came on screen as AIGENT–OS. Where the names come from,
// what a draft does with them, and the check of every frame that the storyboard and the judge use.
// Run: node tests/names.test.mjs   (the frames need Chrome; part of npm run check)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'names-')); process.env.STUDIO_DIR = join(work, 'studio');
const N = require('../kit/names.cjs'), R = require('../kit/rules.cjs'), SN = await import('../kit/studio/names.mjs'), SB = await import('../kit/studio/sb-ready.mjs'), J = await import('../kit/studio/judge.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const BRIEF = "it's about me running our business from an eco trek with my agents. end on Comment SUCCESS. words I use: aigent-os, The AIgent Academy on Skool, Claude, Wavelink Mini, Mike. skool page is https://www.skool.com/the-aigent-academy";
const NAMES = ['aigent-os', 'The AIgent Academy on Skool', 'Claude', 'Wavelink Mini', 'Mike', 'SUCCESS'];
const at = (text, from, step = 0.3) => text.split(/[\s|]+/).map((w, i) => [+(from + i * step).toFixed(2), +(from + (i + 1) * step).toFixed(2), w]);

try {
  await t('the names come from the brief, "is always lowercase", the fixes of the transcript and the word list', () => {
    assert.deepStrictEqual(SN.fromText(BRIEF), NAMES, 'SUCCESS too: it is in capitals where the rest is not'); assert.deepStrictEqual(SN.fromText('two things before I ok it: aigent-os is always lowercase with a normal dash, dont make it AIGENT–OS'), ['aigent-os']);
    assert.deepStrictEqual([SN.fromText('our app is called ChatPRD, write it big'), SN.fromText('my words are: fine, big'), SN.fromText('make the words: bigger and red')], [['ChatPRD'], [], []]);
    // what they say about the video itself names nothing: such a word would stay in small letters on screen for the whole video
    assert.deepStrictEqual(['the title is written too small', 'everything is all caps, I want it normal', 'the last caption is spelled wrong', 'that text is one word too long'].flatMap(SN.fromText), []);
    const fix = (from, to) => ({ from, to, why: 'x' }); // of the nine fixes of Loop 4 only three are names
    assert.deepStrictEqual(SN.fromFixes([fix('Agent OS', 'aigent-os'), fix('the Agent Academy on School,', 'The AIgent Academy on Skool,'), fix('success.', 'SUCCESS.'), fix('one', 'one,'), fix('and', 'and'), fix('there', "They're"), fix('our', 'out'), fix('dunes', 'dunes,'), { ...fix('a', 'AIgent'), whole: true }], BRIEF), ['aigent-os', 'The AIgent Academy on Skool', 'SUCCESS']);
    const s = { chat: [{ role: 'user', text: 'our brand names: AIGENT-OS' }, { role: 'assistant', text: 'names: Wrong One' }, { role: 'user', text: 'aigent-os is always lowercase' }], glossary: [{ say: 'Skool', heard: ['school'] }, { say: 'camp', heard: ['kemp'] }], footage: [] };
    assert.deepStrictEqual(SN.of(s), ['aigent-os', 'Skool'], 'the last spelling counts, and an ordinary word is no name');
  });

  await t('a draft writes them letter for letter, and leaves ordinary words alone', () => {
    const said = [...at('in The AIgent Academy on Skool,', 1), ...at('the mini fridge, success', 5), ...at('aigent-os is their system. Comment SUCCESS.', 8)].map(([start, end, word]) => ({ start, end, word }));
    const title = { text: 'AIGENT–OS|is their system', words: at('AIGENT–OS is their system', 8) }, flips = [{ text: 'IN THE AIGENT ACADEMY', words: at('IN THE AIGENT ACADEMY', 1) }, { text: 'on skool', words: at('on skool', 2.2) }, { text: 'the mini fridge success', words: at('the mini fridge success', 5) }, title, { text: 'CLAUDE', name: 'CLAUDE' }];
    const log = N.write(flips, N.list(NAMES), said); assert.deepStrictEqual(flips.map(f => f.text), ['IN The AIgent Academy', 'on Skool', 'the mini fridge success', 'aigent-os|is their system', 'Claude']); assert.strictEqual(title.words[0][2], 'aigent-os');
    assert.deepStrictEqual(flips.map(f => f.keep), [['The', 'AIgent', 'Academy'], ['on', 'Skool'], undefined, ['aigent-os'], ['Claude']]); assert.ok(log.length === 4 && /aigent-os/.test(log[2]), log.join('\n'));
    const job = join(work, 'job'), build = join(job, 'build'); mkdirSync(build, { recursive: true }); writeFileSync(join(job, 'names.json'), JSON.stringify({ names: NAMES })); writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0, end: 2, mode: 7, text: 'AIGENT OS|is here' }] }) + ';');
    N.into(build); assert.strictEqual(R.readCaptions(join(build, 'captions.js')).flips[0].text, 'aigent-os|is here', 'also typed as two words');
    for (const [f, calls] of [['reel.cjs', 2], ['studio/server.mjs', 2]]) assert.strictEqual((readFileSync(join(KIT, f), 'utf8').match(/NAMES\.(into|save)\(/g) || []).length, calls, `${f}: every draft and every render`);
  });

  await t('Loop 4d: a word they write in capitals keeps them in the transcript and in the draft, with no fix by hand', () => {
    // "end on Comment SUCCESS" came back from Whisper as "Comment success." and the agent had to fix it and ask for a second sign-off
    assert.deepStrictEqual([SN.fromText('ok. SUCCESS in caps like I wrote it'), SN.fromText('MAKE IT BIG AND RED NOW'), SN.fromText('make the CAPTIONS gold')], [['SUCCESS'], [], []], 'a message in capitals shouts and names nothing, and neither does a word about the video');
    // a word they stress is no name: said in the take it would stand in capitals all through the video. The word they ask people to comment always is, also in a
    // short message (its own capitals made "end on Comment SUCCESS" a shout), and also when it is a word people stress (Comment YES)
    assert.deepStrictEqual(['the music is TOO loud, turn it down', 'make the hook BIG and gold', 'NEVER use that font again please', "please DON'T cut my intro"].flatMap(SN.fromText), []);
    assert.deepStrictEqual([SN.fromText('end on Comment SUCCESS'), SN.fromText('DM me GUIDE at the end'), SN.fromText('close with Comment YES for the guide')], [['SUCCESS'], ['DM', 'GUIDE'], ['YES']]);
    const take = [[18.2, 18.47, 'Comment'], [18.47, 18.75, 'success.'], [19, 19.3, 'mike'], [19.3, 19.6, 'wavelink'], [19.6, 19.9, 'mini']];
    assert.deepStrictEqual(N.cased(take, NAMES).map(w => w[2]), ['Comment', 'SUCCESS.', 'mike', 'Wavelink', 'Mini'], 'their capitals, the stop kept; an ordinary name stays where the transcript does not say it');
    const s = { chat: [{ id: 9, role: 'user', text: BRIEF }], footage: [] }, v = SN.casedView(s, { text: 'Comment success.', words: take.slice(0, 2), status: 'pending' });
    assert.deepStrictEqual([v.text, v.status], ['Comment SUCCESS.', 'pending'], 'what get_transcript shows');
    const src = readFileSync(join(KIT, 'studio/server.mjs'), 'utf8'); assert.ok(src.includes('NAMES.casedView(s, TXR.view(') && src.includes('NAMES.cased(s, t.words)'), 'the transcript Studio shows and the words a draft is made from');
    const job = join(work, 'job4d'), build = join(job, 'build'); mkdirSync(build, { recursive: true }); writeFileSync(join(job, 'names.json'), JSON.stringify({ names: NAMES }));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 18.2, end: 19, mode: 0, text: 'Comment success.', words: take.slice(0, 2) }] }) + ';');
    writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'clip-001.mp4', in: 0, out: 30 }] })); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'clip-001.mp4': take })); N.into(build); // a take read again by Whisper says success
    assert.strictEqual(R.readCaptions(join(build, 'captions.js')).flips[0].text, 'Comment SUCCESS.', 'the captions of a draft from clips read again');
  });

  await t('a name that was learned wrongly is taken back: it stays out of every draft, and comes back when they write it again or it is added', async () => {
    const C = await import('../kit/studio/core.mjs'), job = `names-test-${process.pid}`, dir = join(ROOT, 'jobs', job), file = () => JSON.parse(readFileSync(join(dir, 'names.json'), 'utf8')), msg = (id, text) => ({ id, role: 'user', text }), has = (s, n) => SN.of(s).includes(n);
    // "Title" was learned three times over: from a message, from their word list and from an older names.json
    const s = { job, chat: [msg(1, 'words I use: aigent-os, Title, Mike'), msg(2, 'go on')], glossary: [{ say: 'Title', heard: ['tittle'] }], footage: [] };
    try {
      SN.save(s); assert.ok(file().names.includes('Title') && has(s, 'Mike'));
      const build = join(dir, 'build'), caps = () => { mkdirSync(build, { recursive: true }); writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ flips: [{ start: 0, end: 2, mode: 7, text: 'THE TITLE|by MIKE' }] }) + ';'); N.into(build); return R.readCaptions(join(build, 'captions.js')).flips[0].text; };
      assert.strictEqual(caps(), 'THE Title|by Mike', 'what the wrong name does to a draft');
      assert.deepStrictEqual(SN.change(s, { remove: 'title' }).slice().sort(), ['Mike', 'aigent-os']); assert.deepStrictEqual([file().names.includes('Title'), file().removed], [false, { title: 2 }]);
      SN.save(s); assert.ok(!has(s, 'Title') && file().removed.title === 2, 'the next draft learns it from none of the three again, and keeps what was taken back'); assert.strictEqual(caps(), 'THE TITLE|by Mike', 'and writes the word as the style has it');
      assert.throws(() => SN.change(s, { remove: 'Titel' }), /"Titel" is not a name of this video\. Its names: aigent-os, Mike/);
      s.chat.push(msg(3, 'ok. our show is called Title, by the way')); assert.ok(has(s, 'Title'), 'they wrote it again, after it was taken back'); SN.save(s); assert.ok(file().names.includes('Title'));
      SN.change(s, { remove: 'Title' }); assert.ok(!has(s, 'Title')); assert.ok(SN.change(s, { add: 'Title' }).includes('Title') && !file().removed, 'the agent puts one back itself'); SN.save(s); assert.ok(has(s, 'Title'));
      assert.ok(SN.change(s, { add: 'ChatPRD' }).includes('ChatPRD') && has({ job, chat: [msg(1, 'words I use: Constructor')], footage: [] }, 'Constructor'), 'one they never wrote down is added, and no word counts as taken back that was not');
      // the agent's tool: the list, one taken back, and never while a draft reads the names
      const tool = SN.tools()[0], st = C.load(); Object.assign(st, { job, chat: s.chat, glossary: s.glossary, task: { id: 1, kind: 'draft', status: 'running' } }); C.save(st);
      assert.strictEqual(tool.name, 'studio_names'); assert.ok(readFileSync(join(KIT, 'mcp.mjs'), 'utf8').includes('...Names.tools()'), 'the agent has it'); assert.ok(tool.direct({}).names.includes('Title')); assert.throws(() => tool.direct({ remove: 'Title' }), /wait for the draft/);
      st.task = null; C.save(st); const r = tool.direct({ remove: 'Title' }); assert.ok(!r.names.includes('Title') && /Draft again/.test(r.next) && !tool.direct({}).names.includes('Title'));
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });

  await t('a card that sets its words in capitals leaves a name as it is written', async () => {
    const MAKE = await import('../kit/studio/broll-make.mjs'), words = h => [...h.matchAll(/<div class="w[^>]*>(.*?)<\/div>/g)].map(m => m[1]), card = { kind: 'kinetic', words: ['AIGENT–OS', 'runs', 'it'] };
    assert.deepStrictEqual(words(MAKE.html(card, undefined, NAMES)), ['<span style="text-transform:none">aigent-os</span>', 'runs', 'it']); assert.deepStrictEqual(words(MAKE.html(card)), card.words, 'with no names a card is as it was');
    assert.match(MAKE.html({ kind: 'headline', kicker: 'by Claude <3', text: 'It runs while you sleep' }, undefined, NAMES), /<div class="kk">by <span style="text-transform:none">Claude<\/span> &lt;3<\/div>/);
    assert.ok(readFileSync(join(KIT, 'studio/broll-api.mjs'), 'utf8').includes('MAKE.make(spec, { paint, names: SN.of(C.load()) })'), 'every card Studio makes is told the names');
  });

  await t('lap3h and lap4a: a name the agent writes in capitals in its own title (AIGENT OS or AIGENT-OS) stays in capitals with the dash of the name, and no lowercase copy of it comes up as a small line', () => {
    const said = at('aigent-os is their operating system.', 3.46).map(([start, end, word]) => ({ start, end, word }));
    for (const text of ['AIGENT OS', 'AIGENT-OS']) { const f = [{ mode: 7, start: 3.46, end: 5.5, text, key: text, wordEdit: true, asked: 24 }]; N.write(f, N.list(NAMES), said); assert.deepStrictEqual([f[0].text, f[0].upper, f[0].keep], ['AIGENT-OS', ['aigent-os'], undefined], text); }
    // lap3h: the title typed as two words did not show "aigent-os" to the check of every word, so it got a caption of its own, and that blink was read with the title
    const WC = require('../kit/word-cover.cjs'), CF = require('../kit/caption-flashes.cjs'), caps = { captionStyle: 'karaoke', runningCaptions: false, flips: [{ mode: 7, start: 3.46, end: 5.5, text: 'AIGENT OS', key: 'AIGENT OS', phrase: true, snap: false, build: 'word', wordEdit: true, asked: 24 }] };
    assert.ok(WC.shows(caps, caps.flips[0], said[0]), 'the title shows the said name'); assert.ok(!WC.fill(caps, said, []).some(w => w.word === 'aigent-os')); CF.tidy(caps, 'karaoke', said);
    assert.deepStrictEqual(caps.flips.filter(f => f.mode === 7).map(f => f.text), ['AIGENT OS'], 'no "aigent-os" line over it');
    assert.ok(!WC.shows(caps, caps.flips[0], { start: 3.8, end: 4, word: 'agent' }), 'other letters are another word');
    // lap4a, as lap5e settles it: a title they asked for with the name in the word list's own small letters follows the caps hero style (the list's spelling is
    // no ask for small letters); small letters they asked for stay when the title is kept as written (asWritten), and the plan check takes that as their answer
    const mine = [{ mode: 7, start: 3.46, end: 5.5, text: 'aigent-os is their operating system', key: 'aigent-os', wordEdit: true, asked: 40 }]; N.write(mine, N.list(NAMES), said, { capsHero: true });
    assert.deepStrictEqual([mine[0].upper, mine[0].keep], [['aigent-os'], undefined], 'the list sets the letters, the style the case');
    const small = [{ ...mine[0], asWritten: true }]; N.write(small, N.list(NAMES), said, { capsHero: true }); assert.deepStrictEqual([small[0].upper || null, small[0].keep], [null, ['aigent-os']], 'their small letters');
    const PF = require('../kit/plan-fidelity/index.cjs'), beat = { n: 2, start: 3.46, end: 5.5, said: 'aigent-os is their operating system.', fires: [{ id: 'titleBuild:word' }], sense: { class: 'name', hero: ['aigent-os'], size: 'title' } };
    const look = flips => ({ roles: { caps: ['hero'] }, style: 'classic', flips });
    assert.deepStrictEqual([mine, small, [{ ...mine[0], asked: undefined }]].map(f => PF.place([beat], said, look(f))[0].capsHero), [true, false, true], 'asked for, kept as written, one of Studio\'s');
  });

  process.env.STUDIO_MODE = 'gated'; // Name drift vetoes legacy sign-off.
  await t('a storyboard with a changed name is not ready, and the judge has a row for it', () => {
    const p = { check: 'name', at: 20.6, end: 22.5, words: ['AIGENT–OS'], what: '"AIGENT–OS" is not how they write it: aigent-os', fix: 'x' }, card = { n: 6, start: 20, end: 23, said: 'aigent-os', problems: [p] }, s = SB.summary(work, 'none', [card]);
    assert.ok(!s.allReady && /one place has a name that is not written the way they write it\. Card 6, 0:20\.6: "AIGENT–OS" is not how they write it: aigent-os/.test(SB.gateMessage(s)), SB.gateMessage(s));
    const row = l => J.check({ seconds: 30, words: [], cuts: [], hasText: true, captions: true, text: l }).find(r => r.id === 'names'); assert.deepStrictEqual([row([p]).ok, row([p]).at.length, row([]).ok], [false, 1, true]);
  });

  delete process.env.STUDIO_MODE;
  let chrome = true; try { findChrome(); } catch { chrome = false; console.log('skipped: no Chrome to draw frames with'); }
  if (chrome) await t('on the frames: in a style that is all capitals a name stays as it is, and one that was changed is flagged', () => {
    const draw = caps => { const d = join(work, 'd' + n + Math.random().toString(36).slice(2)); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '7'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); return { on: JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words.map(w => w.w), flags: JSON.parse(readFileSync(join(d, 'textflags.json'), 'utf8')).flags.filter(f => f.check === 'name') }; };
    const flips = () => [{ start: 0.2, end: 1.8, text: 'in The AIgent Academy', mode: 0, words: at('in The AIgent Academy', 0.2) }, { start: 2, end: 4, text: 'AIGENT–OS|is their system', mode: 7, key: 'AIGENT–OS', phrase: true, snap: false, words: at('AIGENT–OS is their system', 2) }, { start: 4.4, end: 6.5, text: 'WAVELINK MINI', mode: 7, words: at('WAVELINK MINI', 4.4) }], caps = { captionStyle: 'karaoke', fonts: 'anton', titleEntrance: 'none', titleFlicker: false, names: NAMES };
    const was = draw({ ...caps, flips: flips() }), fixed = flips(); N.write(fixed, N.list(NAMES), at('in The AIgent Academy on Skool', 0.2).map(([start, end, word]) => ({ start, end, word }))); const now = draw({ ...caps, flips: fixed });
    assert.ok(was.flags.some(f => f.words[0] === 'AIGENT–OS' && /aigent-os/.test(f.what)), JSON.stringify(was.flags)); assert.deepStrictEqual(now.flags, []); for (const w of ['IN', 'The', 'AIgent', 'Academy', 'aigent-os']) assert.ok(now.on.includes(w), `${w} in ${now.on}`);
    assert.ok(now.on.includes('Wavelink') && now.on.includes('Mini'), now.on.join(' '));
  });
  if (chrome) await t('on the frames, lap4a: the name is the big word of a caps hero style and the shipped word list keeps its small letters everywhere (keepCase), and it is drawn AIGENT-OS, in a lockup and in a pile; elsewhere it keeps them', () => {
    const shown = caps => { const d = join(work, 'k' + n + Math.random().toString(36).slice(2)); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}'); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n');
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '7'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } }); return { words: JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words, flags: JSON.parse(readFileSync(join(d, 'textflags.json'), 'utf8')).flags.filter(f => f.check === 'name') }; };
    const said = [...at('aigent-os is their operating system', 0.3), ...at('aigent-os runs it all', 4.3)].map(([start, end, word]) => ({ start, end, word })), name = w => /^aigent-os$/i.test(w.w);
    const flips = [{ start: 0.3, end: 2.3, mode: 7, text: 'aigent-os|is their operating system', key: 'aigent-os', phrase: true, snap: false, build: 'word', words: at('aigent-os is their operating system', 0.3) },
      { start: 2.5, end: 4, mode: 7, text: 'aigent-os is their operating system', key: 'aigent-os', phrase: true, snap: false, build: 'pile', each: [{ i: 0, n: 1, size: 'huge', place: 'above' }] },
      { start: 4.3, end: 5.6, mode: 0, text: 'aigent-os runs it all', words: at('aigent-os runs it all', 4.3) }];
    N.write(flips, N.list(NAMES), said, { capsHero: true }); assert.deepStrictEqual(flips.map(f => f.upper || null), [['aigent-os'], ['aigent-os'], null]);
    const r = shown({ captionStyle: 'classic', fonts: 'anton', titleRoles: { caps: ['hero', 'accent', 'sub'] }, keepCase: ['aigent-os'], names: NAMES, flips });
    const tw = r.words.filter(w => w.kind === 'title' && name(w)), cw = r.words.filter(w => w.kind !== 'title' && name(w));
    assert.deepStrictEqual([[...new Set(tw.map(w => w.at))].length, [...new Set(tw.map(w => w.w))]], [2, ['AIGENT-OS']], `the big word in capitals in both titles: ${JSON.stringify(tw.map(w => [w.at, w.w]))}`);
    assert.deepStrictEqual([...new Set(cw.map(w => w.w))], ['aigent-os'], 'the caption keeps the small letters'); assert.deepStrictEqual(r.flags, [], 'and no flag for the capitals they asked for');
  });
  // lap5c d7 and d8: under a caps hero style the agent's "THE AIGENT ACADEMY" was flagged by the names check (it knew only AIgent as the name in it), and its
  // "The AIgent Academy" was drawn THE AIgent ACADEMY. Replayed with a bakery's academy, a name of five words with letters of its own in it
  const ACAD = ['The DoughLab Academy on Main', 'Rosa'], heard = at('we teach it at The DoughLab Academy on Main', 0.2).map(([start, end, word]) => ({ start, end, word }));
  await t('lap5c: a name that is the big word under a caps style draws in capitals, all of it, and the names check takes that as the name; kept as written it stays so', () => {
    for (const text of ['THE DOUGHLAB ACADEMY|4.9 stars', 'The DoughLab Academy|4.9 stars']) {
      const f = [{ mode: 7, start: 1.3, end: 3.4, text, key: text.split('|')[0], wordEdit: true, asked: 48 }]; N.write(f, N.list(ACAD), heard, { capsHero: true });
      assert.deepStrictEqual([f[0].upper, f[0].keep], [['The', 'DoughLab', 'Academy'], undefined], text);
      const C = N.start({ names: ACAD, said: heard, fps: 24, flips: f }), box = { x: 100, y: 300, w: 200, h: 90 };
      for (let k = 0; k < 24; k++) C.frame(40 + k, 1.7 + k / 24, ['THE', 'DOUGHLAB', 'ACADEMY'].map((w, i) => ({ w, alpha: 1, el: 'e1', start: 1.3, from: heard[4 + i].start, to: heard[4 + i].end, box })));
      assert.deepStrictEqual(C.end(), [], 'the name in capitals is the name: ' + text);
    }
    const kept = [{ mode: 7, start: 1.3, end: 3.4, text: 'The DoughLab Academy|4.9 stars', key: 'The DoughLab Academy', wordEdit: true, asked: 48, asWritten: true }]; N.write(kept, N.list(ACAD), heard, { capsHero: true });
    assert.deepStrictEqual([kept[0].upper || null, kept[0].keep], [null, ['The', 'DoughLab', 'Academy']], 'a title they asked to keep as written');
    const plain = [{ mode: 7, start: 5, end: 6, text: 'Main Academy', key: 'Main Academy' }]; N.write(plain, N.list(ACAD), heard, { capsHero: true }); assert.strictEqual(plain[0].upper, undefined, 'its ordinary words alone are no name');
    // the plan check: a title they asked for follows the caps style, in the name's own letters or typed in small ones (lap5e); kept as written it is their answer
    const PF = require('../kit/plan-fidelity/index.cjs'), beat = { n: 1, start: 0.2, end: 3.4, said: 'we teach it at The DoughLab Academy on Main', fires: [{ id: 'titleBuild:word' }], sense: { class: 'name', hero: ['DoughLab'], size: 'title' } };
    const look = fl => ({ roles: { caps: ['hero'] }, style: 'classic', flips: fl }), title = o => [{ mode: 7, start: 1.3, end: 3.4, text: 'The DoughLab Academy', key: 'The DoughLab Academy', asked: 48, ...o }];
    assert.deepStrictEqual([PF.place([beat], heard, look(title({})))[0].capsHero, PF.place([beat], heard, look(title({ asWritten: true })))[0].capsHero, PF.place([beat], heard, look(title({ text: 'the doughlab academy' })))[0].capsHero], [true, false, true]);
  });
  await t('lap5c: the big word of a title may be its stars, or a name with its stars; it need not be a word like 5.0', () => {
    const WE = require('../kit/word-edits.cjs'), v = hero => WE.validate({ titles: [{ say: 'The DoughLab Academy on Main', text: 'The DoughLab Academy|\u2605\u2605\u2605\u2605\u2605', hero, asked: 57 }] }).errs;
    assert.deepStrictEqual([v('\u2605\u2605\u2605\u2605\u2605'), v('The DoughLab Academy'), v('The DoughLab Academy \u2605\u2605\u2605\u2605\u2605')], [[], [], []]);
    assert.match(v('\u2606\u2606')[0] || '', /is not in the title/, 'what is not in the title still is not');
  });
  if (chrome) await t('on the frames, lap5c: stars as the big word are drawn as the big word', () => {
    const d = join(work, 'stars'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    const flips = [{ start: 0.3, end: 2.6, mode: 7, text: 'The DoughLab Academy|\u2605\u2605\u2605\u2605\u2605', key: '\u2605\u2605\u2605\u2605\u2605', phrase: true, snap: false, build: 'word' }];
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', flips }) + ';\n');
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '3'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
    // the record of drawn words keeps words with letters or numbers only, so the stars are seen by what they leave: none of the name's words is the big word
    const W = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words.filter(w => w.kind === 'title');
    assert.ok(W.length === 3 && W.every(w => w.px < 90), 'the name is the small line over its stars, not the big word: ' + JSON.stringify(W.map(w => [w.w, w.px])));
  });
  // lap5e: under the caps hero style aigent-os stayed in small letters on its title through four drafts: the agent's title in the word list's own letters
  // (draft 2), then typed AIGENT-OS and kept as written (draft 3), then the same with the name out of the word list (drafts 4 and 5), where the shipped glossary
  // still keeps its small letters (keepCase). Only a change of the transcript got it into capitals
  const L5E = at('aigent-os is their operating system', 3.46).map(([start, end, word]) => ({ start, end, word }));
  const lap5e = (o = {}, names = NAMES, keepCase = ['aigent-os'], capsHero = true) => { const text = o.text || 'aigent-os', f = [{ mode: 7, start: 3.46, end: 5.46, text, key: text, phrase: true, wordEdit: true, asked: 37, words: [[3.46, 3.55, text]], ...o }];
    N.write(f, N.list(names), L5E, { capsHero, keepCase }); return [f[0].text, f[0].upper || null, f[0].keep || null]; };
  await t('lap5e: under a caps style the word list sets the letters of a title and the style its case; capitals typed in a title stay; small letters only when asked', () => {
    assert.deepStrictEqual(lap5e(), ['aigent-os', ['aigent-os'], null], 'draft 2: the agent typed the name in the list\'s letters');
    assert.deepStrictEqual(lap5e({ text: 'AIGENT-OS', asWritten: true, asked: 40 }), ['AIGENT-OS', ['aigent-os'], null], 'draft 3: typed in capitals and kept as written');
    assert.deepStrictEqual(lap5e({ text: 'AIGENT-OS', asWritten: true, asked: 46 }, NAMES.filter(x => x !== 'aigent-os')), ['AIGENT-OS', ['aigent-os'], null], 'drafts 4 and 5: out of the word list, in the glossary');
    assert.deepStrictEqual(lap5e({ text: 'AIGENT–OS' }, NAMES, [], false), ['AIGENT-OS', ['aigent-os'], null], 'typed in capitals with another dash, no caps style: their capitals, the dash of the name');
    assert.deepStrictEqual(lap5e({ asWritten: true }), ['aigent-os', null, ['aigent-os']], 'small letters they asked for');
    // a brand that is not ours, with letters of its own (eBay, iPhone in their word list and the glossary): the same rule, and a caption keeps the spelling as said
    const BR = ['eBay', 'iPhone'], f = [{ mode: 7, start: 1, end: 2, text: 'ebay|is where I sell', key: 'ebay', asked: 12, wordEdit: true }, { mode: 7, start: 2.5, end: 3.5, text: 'SHOT ON|IPHONE', key: 'IPHONE' },
      { mode: 7, start: 4, end: 5, text: 'my IPHONE', key: 'my', asked: 14, wordEdit: true }, { mode: 0, start: 6, end: 7, text: 'I sell on EBAY with my iphone' }];
    N.write(f, BR, [], { capsHero: true, keepCase: BR });
    assert.deepStrictEqual(f.map(x => [x.text, x.upper || null, x.keep || null]), [['eBay|is where I sell', ['eBay'], null], ['SHOT ON|iPhone', ['iPhone'], null], ['my IPHONE', ['iPhone'], null], ['I sell on eBay with my iPhone', null, ['eBay', 'iPhone']]]);
  });
  if (chrome) await t('on the frames, lap5e: drafts 2 to 5 draw AIGENT-OS under the caps hero style, small letters they asked for stay, EBAY in its title and eBay in its caption', () => {
    const flips = () => [{ start: 0.3, end: 1.6, text: 'aigent-os', asked: 37 }, { start: 1.9, end: 3.2, text: 'AIGENT-OS', asWritten: true, asked: 46 }, { start: 3.5, end: 4.8, text: 'aigent-os', asWritten: true, asked: 50 }, { start: 5.1, end: 6.4, text: 'eBay|is where I sell', key: 'eBay', asked: 52 }]
      .map(f => ({ mode: 7, key: f.text, phrase: true, snap: false, build: 'word', wordEdit: true, words: at(f.text, f.start), ...f })).concat([{ start: 6.6, end: 7.6, mode: 0, text: 'I sell on eBay', words: at('I sell on eBay', 6.6, 0.25) }]);
    for (const names of [['aigent-os', 'eBay', 'Mike'], ['eBay', 'Mike']]) { // drafts 4 and 5 took the name out of the word list; the glossary still kept its letters
      const job = join(work, 'l5e' + names.length), d = join(job, 'build'); mkdirSync(d, { recursive: true }); writeFileSync(join(job, 'names.json'), JSON.stringify({ names })); writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
      writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', fonts: 'anton', titleEntrance: 'none', titleFlicker: false, titleRoles: { caps: ['hero', 'accent', 'sub'] }, keepCase: ['aigent-os', 'eBay'], flips: flips() }) + ';\n'); N.into(d);
      execFileSync(process.execPath, [join(KIT, 'render.mjs'), '8'], { cwd: d, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0', WORDCHECK: '0' } });
      const W = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words, flags = JSON.parse(readFileSync(join(d, 'textflags.json'), 'utf8')).flags.filter(f => f.check === 'name');
      const drawn = (a, z, kind) => [...new Set(W.filter(w => w.at >= a && w.at < z && (w.kind === 'title') === (kind === 'title') && /^(aigent-os|ebay)$/i.test(w.w)).map(w => w.w))];
      assert.deepStrictEqual([drawn(0.3, 1.6, 'title'), drawn(1.9, 3.2, 'title'), drawn(3.5, 4.8, 'title'), drawn(5.1, 6.4, 'title'), drawn(6.6, 7.6, 'caption')], [['AIGENT-OS'], ['AIGENT-OS'], ['aigent-os'], ['EBAY'], ['eBay']], `with names ${names}: ${JSON.stringify(W.filter(w => /aigent|ebay/i.test(w.w)).map(w => [w.at, w.kind, w.w]))}`);
      assert.deepStrictEqual(flags, [], 'and the names check takes all of it');
    }
  });
  if (chrome) await t('asWritten preserves the entire title, including ordinary words next to a protected name', () => {
    const d = join(work, 'exact-title'); mkdirSync(d);
    const text = "you|LEAD|when you're away";
    const flip = { start: .2, end: 2.8, mode: 7, text, key: 'LEAD', phrase: true, build: 'word', wordEdit: true, keep: ['away'] };
    writeFileSync(join(d, 'cut.json'), '{"segs":[]}');
    writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({
      fonts: 'anton', titleRoles: { caps: ['hero', 'accent', 'sub'] }, titleEntrance: 'none',
      flips: [{ ...flip, asWritten: true }, { ...flip, start: 3, end: 5.8 }]
    }));
    execFileSync(process.execPath, [join(KIT, 'render.mjs'), '6'], { cwd: d, stdio: 'pipe',
      env: { ...process.env, THEME: 'neutral', SHOWN: 'only', TEXTCHECK: '0', FACECHECK: '0' } });
    const words = JSON.parse(readFileSync(join(d, 'shown.json'), 'utf8')).words;
    const at = t => words.filter(w => w.kind === 'title' && w.at === t).map(q => q.w);
    assert.deepEqual(at(.2).sort(), ["you", "LEAD", "when", "you're", "away"].sort());
    assert.deepEqual(at(3).sort(), ["YOU", "LEAD", "WHEN", "YOU'RE", "away"].sort());
  });
  console.log(`\nnames: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
