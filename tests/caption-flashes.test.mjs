// No caption flashes by or stops in the middle of a phrase next to a title (kit/caption-flashes.cjs), and pauses of a second or more are said once, with an
// offer to trim them (kit/studio/dead-air.mjs). Loop 4c: "I" and "spent" as two tiny captions before TWO WEEKS, "with only a" alone over the elk, and two
// seconds of nobody talking after each of the first two takes, mentioned at the very end.
// Run: node tests/caption-flashes.test.mjs   (npm run check runs it too)
import assert from 'assert';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { join } from 'path';
const work = mkdtempSync(join(tmpdir(), 'flashes-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), CF = require('../kit/caption-flashes.cjs'), R = require('../kit/rules.cjs'), DA = await import('../kit/studio/dead-air.mjs'), CN = await import('../kit/studio/chat-notes.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const W = (text, at, step = 0.25) => text.split(' ').map((w, i) => [+(at + i * step).toFixed(2), +(at + i * step + 0.2).toFixed(2), w]), cap = (text, at, end, o = {}) => ({ start: at, end, mode: 0, text, words: W(text, at), ...o });
const title = (text, at, end, o = {}) => ({ mode: 7, start: at, end, text, phrase: true, build: 'line', wordEdit: true, ...o }), show = caps => caps.flips.map(f => `${f.mode === 7 ? 'T' : 'c'} ${f.start} ${f.text}`);
// the captions and titles of draft 7 of Loop 4c, as Studio listed them
const draft7 = () => ({ flips: [title('two weeks|in the woods', 0.95, 2.8, { key: 'two weeks' }), cap('I', 0.95, 1.07, { fill: true }), cap('spent', 1.04, 1.54, { fill: true }), cap('with just my phone', 2.2, 3.12), cap('I was out bow hunting elk', 5.63, 7.01),
  { start: 7.01, end: 7.52, mode: 0, text: 'with only a', words: [[7.01, 7.1, 'with'], [7.15, 7.3, 'only'], [7.35, 7.5, 'a']] }, title('Starlink Mini|for internet', 7.52, 9.18, { key: 'Starlink Mini', keep: ['Starlink', 'Mini'] }), cap('back at camp.', 9.2, 10.1),
  title('Comment|FREEDOM', 33.105, 36.2, { key: 'FREEDOM', cta: true, ask: 34.81 }), { start: 33.1, end: 33.23, mode: 0, text: 'Want', words: [[33.1, 33.22, 'Want']], fill: true }, { start: 33.23, end: 34.75, mode: 0, text: 'two weeks away too?', words: [[33.25, 33.4, 'two'], [33.45, 33.7, 'weeks'], [33.75, 34, 'away'], [34.05, 34.5, 'too?']], fill: true }] });

try {
  await t('Loop 4c: "I spent" and "with only a" are read with their titles, "Want" joins the caption after it, and nothing stands over the word they are asked to write', () => {
    const caps = draft7(), log = CF.tidy(caps);
    assert.deepStrictEqual(show(caps), ['T 0.95 I spent|two weeks|in the woods', 'c 2.2 with just my phone', 'c 5.63 I was out bow hunting elk', 'T 7.01 with only a|Starlink Mini|for internet', 'c 9.2 back at camp.', 'T 33.105 Comment|FREEDOM', 'c 33.1 Want two weeks away too?']);
    assert.deepStrictEqual(log, ['"I spent" is one caption', '"I spent" is read with the title "I spent / two weeks / in the woods"', '"with only a" is read with the title "with only a / Starlink Mini / for internet"', '"Want two weeks away too?" is one caption']);
    assert.ok(!caps.flips.some(f => f.mode === 0 && f.words.length <= 2 && f.end - f.start < CF.FLASH), 'no caption of one or two words for a blink is left'); assert.deepStrictEqual(CF.tidy(caps), [], 'a second pass changes nothing');
    const st = caps.flips.find(f => /Starlink/.test(f.text)); assert.deepStrictEqual([st.key, st.keep, st.end], ['Starlink Mini', ['Starlink', 'Mini'], 9.18], 'the title keeps its big word, its name and its end');
  });
  await t('what reads well stays: a whole phrase, a word said alone, a title whose words stand in their own places', () => {
    const keep = (flips, style = 'classic') => { const caps = { flips }, was = show(caps); CF.tidy(caps, style); assert.deepStrictEqual(show(caps), was, 'the same captions and titles, with the same words'); return caps; };
    keep([cap('Every night I check in', 11.3, 12.3), cap('from camp', 12.32, 12.9), title('newsletter|never|missed a send', 13.9, 15.8)]); // together they would be more than a caption holds
    const two = { flips: [cap('Every night I check in', 11.3, 12.3), cap('from camp', 12.6, 13.0), cap('in the Claude app', 13.1, 14)] }; CF.tidy(two); assert.deepStrictEqual(show(two), ['c 11.3 Every night I check in', 'c 12.6 from camp in the Claude app'], 'a blink joins the caption it fits in');
    assert.strictEqual(keep([cap('Mike', 26.6, 27.2), cap('just set the direction.', 28.4, 29.4)]).flips[0].end, 27.35, 'a word said alone, with a pause round it, stays up long enough to read');
    const held = { flips: [cap('from camp in the Claude app', 12.32, 13.75), cap('and the', 13.75, 13.94), title('newsletter|never|missed a send', 13.92, 15.86, { lines: 'stack', each: [{ i: 1, n: 1, color: '#ffffff' }] })] }; assert.deepStrictEqual(CF.tidy(held), ['"and the" stays up long enough to read']); assert.deepStrictEqual([held.flips[1].end, held.flips[2].text], [14.5, 'newsletter|never|missed a send'], 'a stack with a word of its own look takes no line, so the two words stay under it for a moment');
    assert.strictEqual(keep([cap('I', 1, 1.1), cap('a b c d e f', 1.6, 3)]).flips[0].end, 1.58, 'never into the next caption');
    keep([title('each one owns a job', 19.5, 21.2, { build: 'pile' }), cap('and', 19.3, 19.5)]); keep([title('two weeks', 1, 2.8, { each: [{ i: 0, n: 1, at: [0.5, 0.2] }] }), cap('I', 0.95, 1.07)]); keep([title('two weeks', 1, 2.8, { lock: { at: [0.5, 0.2] } }), cap('I spent', 0.5, 0.95)]);
    keep([{ ...cap('I', 0.95, 1.07), pinned: true }, title('two weeks', 1, 2.8)]); // what the person wrote by hand is theirs
    // after a title: a blink goes to its foot, and the times of its words go along when it has them
    for (const style of ['kinetic', 'oneword', 'one-word', 'hormozi']) { const caps = draft7(), was = JSON.stringify(caps); assert.deepStrictEqual(CF.tidy(caps, style), []); assert.strictEqual(JSON.stringify(caps), was); } // where captions come a word or two at a time on purpose, that is the style
    const caps = { flips: [title('never missed', 6, 8, { words: W('never missed', 6) }), cap('it', 6.7, 6.9, { fill: true })] }; CF.tidy(caps); assert.deepStrictEqual([caps.flips.length, caps.flips[0].text, caps.flips[0].words.map(w => w[2])], [1, 'never missed|it', ['never', 'missed', 'it']]);
    const four = { flips: [title('a|b|c|d', 1, 3), cap('I', 1, 1.1)] }; CF.tidy(four); assert.strictEqual(four.flips[0].text, 'a|b|c|d', 'a title of four lines takes no fifth');
    // where a leftover goes in a title with typed text: where it is said, by what is heard. "aigent-os is their operating system"
    const heard = 'aigent-os is their operating system'.split(' ').map((word, i) => ({ start: [24.45, 24.97, 25.2, 25.6, 26.1][i], end: 0, word })), os = { flips: [title('aigent-os|operating system', 24.445, 26.73, { key: 'aigent-os' }), { start: 24.97, end: 25.6, mode: 0, text: 'is their', words: [[24.97, 25.1, 'is'], [25.2, 25.5, 'their']], fill: true }] };
    CF.tidy(os, 'classic', heard); assert.deepStrictEqual(show(os), ['T 24.445 aigent-os|is their|operating system'], 'in the order it is said, never "is their aigent-os"');
  });
  await t('a draft: captions.js is tidied in place and the log says what was joined', () => {
    const b = join(work, 'build'); mkdirSync(b); writeFileSync(join(b, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify({ captionStyle: 'classic', ...draft7() }) + ';\n'); writeFileSync(join(b, 'cut.json'), '{"segs":[]}');
    const log = CF.into(b); assert.match(log[0], /^captions: 4 that flashed by or stopped in the middle of a phrase are read with what comes next \("I spent" is one caption; /); assert.strictEqual(R.readCaptions(join(b, 'captions.js')).flips.filter(f => f.mode === 0).length, 4); assert.deepStrictEqual(CF.into(b), []);
  });
  await t('dead air: two seconds after each of the first two takes are said once, in plain words, with an offer to trim', () => {
    const board = { seams: [{ at: 5.94 }, { at: 10.36 }, { at: 16.32 }, { at: 24.4 }], cards: [{ n: 1, deadAir: [{ at: 0, seconds: 0.95 }, { at: 5.06, seconds: 0.58 }] }, { n: 2, deadAir: [{ at: 9.3, seconds: 2.01 }] }, { n: 3, deadAir: [{ at: 15.26, seconds: 2.04 }] }, { n: 4, deadAir: [] }] };
    assert.deepStrictEqual(DA.gaps(board), [{ card: 2, at: 9.3, seconds: 2.01, where: 'takes' }, { card: 3, at: 15.26, seconds: 2.04, where: 'takes' }], 'half a second, and the breath before the first word, are no dead air');
    const s = { chat: [] }, note = DA.note(s, board); assert.strictEqual(note, 'There are 2 pauses of a second or more with nobody talking: 2.0 s at 0:09 and 2.0 s at 0:15, where takes end. Want them trimmed? Say "trim the pauses" and they come out. Your words stay whole.');
    assert.deepStrictEqual(CN.jargon(note), [], 'no tool, setting or file in it'); assert.strictEqual(CN.note(s, note), note); assert.strictEqual(DA.note(s, board), null, 'said: not again at the next draft');
    board.cards[1].deadAir = []; board.cards[3].deadAir = [{ at: 19, seconds: 1.3 }]; assert.strictEqual(DA.note(s, board), 'There are 2 pauses of a second or more with nobody talking: 2.0 s at 0:15 (where a take ends) and 1.3 s at 0:19. Want them trimmed? Say "trim the pauses" and they come out. Your words stay whole.', 'others: said again');
    board.cards[2].deadAir = []; assert.strictEqual(DA.note(s, board), 'There is a pause of 1.3 seconds with nobody talking at 0:19. Want it trimmed? Say "trim the pause" and it comes out. Your words stay whole.');
    board.cards[3].deadAir = []; assert.strictEqual(DA.note(s, board), null); assert.strictEqual(DA.note({}, { ready: false }), null, 'no draft, nothing to say');
  });
  console.log(`\ncaption flashes and dead air: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
