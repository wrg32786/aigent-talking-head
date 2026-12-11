// Craft sense (kit/craft-sense) and the Reel craft skill (video-ai-skills/reel-craft): the measured craft rules of HyperFrames (heygen-com/hyperframes,
// Apache-2.0) that Studio's other checks do not already make. A title up too short to read the words on it nobody says, a title that goes as its last
// word lands, a last line under 2 s, and more than 3 s with nothing on screen changing. All of it reaches Studio's agent as a warning in the judge.
// Run: node tests/craft-sense.test.mjs   (part of npm run check)
import assert from 'assert';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'craft-sense-')); process.env.STUDIO_DIR = join(work, 'studio');
const require = createRequire(import.meta.url), CR = require('../kit/craft-sense/index.cjs');
const read = f => readFileSync(join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };
// a title drawn at `at` to `end` seconds, its words landing every 0.3 s from `at` (frames at 24 fps)
const title = (text, at, end, kind = 'title') => ({ kind, at, end, text, words: text.split(' ').map((w, i) => ({ w, a: Math.round((at + i * 0.3) * 24), b: Math.round(end * 24) })) });
const kinds = l => l.map(x => x.kind);

try {
  t('a line holds 0.5 s and 0.3 s for each word to read; one or two words 0.4 s', () => {
    assert.strictEqual(CR.need(1), 0.4); assert.strictEqual(CR.need(2), 0.4); assert.ok(Math.abs(CR.need(5) - 2) < 1e-9);
  });

  t('only the words nobody says count: a spoken title is heard, an unsaid graphic row has to be read', () => {
    const els = [title('FIVE WORDS ON THE SCREEN', 1, 2.8), title('THE END IS HERE NOW', 5, 9)];
    assert.deepStrictEqual(kinds(CR.holds(els, { fps: 24, total: 9, said: () => true })), [], 'all said: heard, so 1.8 s is enough');
    const h = CR.holds(els, { fps: 24, total: 9, said: () => false });
    assert.deepStrictEqual(kinds(h), ['unread']); assert.strictEqual(h[0].need, 2); assert.strictEqual(h[0].held, 1.8);
  });

  t('the last word of a title needs 0.4 s before the title goes; a short title has no tail rule', () => {
    const els = [title('SO YOUR BUSINESS CAN', 1, 2.1), title('OK GO', 3, 3.6), title('THE LAST LINE HOLDS', 5, 8)];
    assert.deepStrictEqual(kinds(CR.holds(els, { fps: 24, total: 8, said: () => true })), ['last word']);
  });

  t('the last line of a reel holds 2 s', () => {
    const h = CR.holds([title('FIRST', 1, 3), title('BYE NOW', 6, 7.2)], { fps: 24, total: 7.2, said: () => true });
    assert.deepStrictEqual(kinds(h), ['last line']); assert.strictEqual(h[0].ends, true);
    assert.deepStrictEqual(CR.holds([title('BYE NOW', 5, 7.2)], { fps: 24, total: 7.2 }), []);
  });

  t('more than 3 s with nothing changing is a still stretch; the edges of the reel and a short reel say nothing', () => {
    assert.deepStrictEqual(CR.stills([1, 2.5, 7, 8], 9), [{ kind: 'still', at: 2.5, end: 7, seconds: 4.5 }]);
    assert.deepStrictEqual(CR.stills([], 2.8), []);
    assert.deepStrictEqual(CR.stills([2.9, 5.8], 8.5), []);
    assert.deepStrictEqual(CR.stills([0, 0.02], 3.5), [{ kind: 'still', at: 0, end: 3.5, seconds: 3.5 }], 'a change at the very first frame is not one');
  });

  t('the changes are the cuts, both edges of a B-roll shot, effects and titles coming and going; running captions are not', () => {
    const cut = { segs: [{ in: 0, out: 4 }, { in: 10, out: 14 }], inserts: [{ file: 'a.mp4', at: 5, dur: 1.5 }] };
    const caps = { flips: [{ mode: 7, start: 1, end: 2 }, { mode: 0, start: 2.5, end: 3 }] };
    const ev = CR.eventsOf(cut, caps, { effects: [{ start: 6.5 }] });
    for (const x of [4, 5, 6.5, 1, 2]) assert.ok(ev.some(e => Math.abs(e - x) < 0.01), `${x} in ${ev}`);
    assert.ok(!ev.some(e => Math.abs(e - 2.5) < 0.01), 'a running caption is not a change');
  });

  t('the judge: a blocking craft finding, none for a folder it cannot read; wired beside cut sense and edit sense', () => {
    assert.deepStrictEqual(CR.row(work), []); assert.deepStrictEqual(CR.row(join(work, 'nope')), []);
    const j = read('kit/studio/judge.mjs');
    assert.ok(/CR = require\('\.\.\/craft-sense\/index\.cjs'\)/.test(j) && /\.\.\.CR\.row\(v\.dir/.test(j));
    assert.ok(/'craft sense'/.test(read('kit/craft-sense/index.cjs')) && /video-ai-skills\/reel-craft\/SKILL\.md/.test(CR.NOTE));
    assert.ok(read('skills/aigent-studio/topics/judge.md').includes('`craft sense`'));
  });

  t('the skill: found by the loader, credited, no em dash', () => {
    const VS = require('../kit/video-skills.cjs'), all = VS.list ? VS.list() : null;
    if (all) assert.ok(all.some(s => s.name === 'reel-craft'));
    const s = read('video-ai-skills/reel-craft/SKILL.md') + read('video-ai-skills/reel-craft/broll.md');
    assert.ok(!s.includes(String.fromCharCode(0x2014)));
    for (const x of ['heygen-com/hyperframes', 'nateherkai/herk-edit-kit', '30 to 55 percent', '0.3 s a word']) assert.ok(s.includes(x), x);
    const tp = read('THIRD_PARTY.md'); assert.ok(tp.includes('https://github.com/heygen-com/hyperframes') && tp.includes('https://github.com/nateherkai/herk-edit-kit'));
  });
  t('a change the build does not hold yet (planned effects, the B-roll lane before a render) ends a still stretch', () => {
    const d = join(work, 'planned'); mkdirSync(d); writeFileSync(join(d, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 10 }], tail: 0 }));
    assert.deepStrictEqual(CR.flags(d).filter(x => x.drift === 'still').map(x => [x.at, x.end]), [[0, 10]]);
    assert.deepStrictEqual(CR.flags(d, { events: [2.5, 5, 7.5] }).filter(x => x.drift === 'still'), []);
  });
  console.log(`${n} craft-sense tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
