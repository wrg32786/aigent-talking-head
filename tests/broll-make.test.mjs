// The animated built-in cards (kit/studio/broll-make.mjs): kinetic, list, icon, diagram, versus, mockup, emoji,
// headline and still.
// - every kind draws from a good spec, and says what is wrong with a bad one
// - the page has no script and loads nothing from anywhere: words are escaped, bundled drawings go in inline or as data
// - the bundled icons and emoji: every id in the two maps has its file, with a licence beside it, and no script inside
// - with Chrome and ffmpeg: every kind renders to a 1 s clip that moves (frame 2 and the last frame differ)
// Run: node tests/broll-make.test.mjs   (npm run check runs it too)
import { left } from './fixtures/tools.cjs';
import assert from 'assert';
import { readFileSync, existsSync, readdirSync, mkdtempSync, rmSync } from 'fs';
import { execFileSync, spawnSync } from 'child_process';
import { createHash } from 'crypto';
import { createRequire } from 'module';
import { join, dirname } from 'path';
import { tmpdir } from 'os';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const MAKE = await import('../kit/studio/broll-make.mjs'), { findChrome } = await import('../kit/chrome.mjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const TMP = mkdtempSync(join(tmpdir(), 'broll-make-')), PIC = join(TMP, 'pic.png');
const ffmpeg = spawnSync('ffmpeg', ['-version']).status === 0; if (!ffmpeg) left('no ffmpeg for the still cards');
if (ffmpeg) execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=360x640', '-frames:v', '1', PIC]);

const GOOD = {
  kinetic: { words: ['Stop', 'guessing'], emphasis: 1, style: 'slam' }, list: { title: 'Three habits', items: ['Block mornings', 'Write it down', 'Ship Friday'], at: [0.1, 0.4, 0.7], numbered: true },
  icon: { icon: 'rocket', label: 'Launch day', sub: 'six weeks out' }, diagram: { nodes: ['Record', 'Caption', 'Post'], shape: 'cycle', icons: ['video'] },
  versus: { left: { label: 'Manual', value: '6 h' }, right: { label: 'Agent' }, win: 'right' }, mockup: { frame: 'search', lines: ['edit faster', 'Cut on the word'], typed: true },
  emoji: { emoji: 'fire', count: 'burst' }, headline: { kicker: 'This week', text: 'Short videos now edit themselves', date: '28 Nov' }, still: { file: PIC, move: 'pan-left' },
};
const BAD = {
  kinetic: [[{ words: [] }, /words/], [{ words: ['a', 'b', 'c', 'd', 'e'] }, /words/], [{ words: ['a'], style: 'spin' }, /style/]],
  list: [[{ items: ['one'] }, /items/], [{ items: ['1', '2', '3', '4', '5', '6', '7'] }, /items/]],
  icon: [[{ icon: 'no-such-icon', label: 'x' }, /icon/], [{ icon: '../emoji/fire', label: 'x' }, /icon/], [{ icon: 'rocket' }, /label/]],
  diagram: [[{ nodes: ['one'] }, /nodes/], [{ nodes: ['a', 'b', 'c', 'd', 'e'] }, /nodes/], [{ nodes: ['a', 'b'], shape: 'star' }, /shape/], [{ nodes: ['a', 'b'], icons: ['nope'] }, /icon/]],
  versus: [[{ left: { label: 'A' } }, /right/], [{ left: 'A', right: 'B', win: 'both' }, /win/]],
  mockup: [[{ frame: 'watch', lines: ['x'] }, /frame/], [{ frame: 'chat', lines: [] }, /lines/]],
  emoji: [[{ emoji: 'nope' }, /emoji/], [{ emoji: 'fire', count: 2 }, /count/]],
  headline: [[{ text: '' }, /text/], [{ text: 'one two three four five six seven eight nine ten' }, /9 words/]],
  still: [[{ file: join(TMP, 'none.png') }, /file/], [{ file: join(ROOT, 'package.json') }, /file/], [{ file: PIC, move: 'spin' }, /move/]],
};
const NEW = Object.keys(GOOD);

await t('the nine kinds are card kinds, and each has a title', () => {
  for (const k of NEW) { assert.ok(MAKE.KINDS.includes(k), k); if (k !== 'still' || ffmpeg) assert.ok(MAKE.titleOf({ kind: k, ...GOOD[k] }).length > 3, k); }
  assert.strictEqual(MAKE.titleOf({ kind: 'versus', ...GOOD.versus }), 'Versus: Manual vs Agent');
});

await t('every kind draws from a good spec in both themes: no script, nothing loaded from anywhere', () => {
  for (const k of NEW) for (const theme of ['dark', 'light']) { if (k === 'still' && !ffmpeg) continue;
    const h = MAKE.html({ kind: k, ...GOOD[k], theme, accent: '#5ad1ff' });
    assert.ok(h.startsWith('<!doctype html>'), k); assert.ok(!/<script|javascript:|\son\w+\s*=/i.test(h), k + ': no script');
    assert.ok(!/https?:|\/\/[a-z]|url\(|@import|<link|<iframe/i.test(h.replace(/data:image\/[a-z+]+;base64,[A-Za-z0-9+/=]+/g, 'data:')), k + ': no address of any kind');
    if (k !== 'still' && k !== 'emoji') assert.ok(h.includes('#5ad1ff'), k + ': the accent is used');
    assert.ok(/animation/.test(h), k + ': it moves');
  }
  assert.ok(MAKE.html({ kind: 'mockup', frame: 'browser', title: 'app', lines: ['Open it'] }).includes('class="win"')); assert.ok(MAKE.html({ kind: 'diagram', nodes: ['a', 'b', 'c'], shape: 'fork' }).includes('class="fr"'));
  for (const frame of ['phone', 'chat']) MAKE.html({ kind: 'mockup', frame, lines: ['Hi', 'Hello'] });
  for (const count of [1, 3]) assert.strictEqual((MAKE.html({ kind: 'emoji', emoji: 'heart', count }).match(/<img/g) || []).length, count);
});

await t('a card nobody chose colors or fonts for is drawn the way it always was', () => {
  const OLD = { chart: { title: 'Views', bars: [{ label: 'May', value: 12 }, { label: 'June', value: 30 }], unit: 'k' }, counter: { to: 1500, prefix: '$', label: 'a month' }, quote: { text: 'It runs itself.', author: 'Ann' }, code: { code: 'a = 1\nb = 2', lang: 'py' }, terminal: { lines: ['$ npm i', 'added 12'] }, html: { html: '<h1>Hi</h1>', css: 'h1{font-size:9vmin}' } }, FRAMES = ['browser', 'phone', 'chat'].map(frame => ({ frame, title: 'app', lines: ['Open it', 'Press go', 'Done'] }));
  const pages = Object.fromEntries(Object.entries({ ...OLD, ...GOOD }).filter(([k]) => k !== 'still').map(([k, s]) => [k, createHash('sha1').update([s, ...(k === 'mockup' ? FRAMES : [])].flatMap(x => ['dark', 'light'].map(theme => MAKE.html({ kind: k, ...x, theme }))).join('\n')).digest('hex').slice(0, 8)]));
  assert.deepStrictEqual(pages, { chart: 'e92e0c44', counter: 'c49d36a9', quote: 'c1cc3053', code: 'e4ee9ecb', terminal: 'f7c14b6c', html: 'cf59c4c6', kinetic: '97a81068', list: 'a1043cad', icon: 'ee0777b9', diagram: 'a74a7a13', versus: 'bde86f39', mockup: 'a5518cb0', emoji: '276ec4ac', headline: '6c04bfdf' });
});

await t('a bad spec is refused with what is wrong', () => {
  for (const k of NEW) for (const [spec, re] of BAD[k]) if (k !== 'still' || ffmpeg || spec.file !== PIC) assert.throws(() => MAKE.html({ kind: k, ...spec }), e => e.code === 400 && re.test(e.message), `${k} ${JSON.stringify(spec)}`);
});

await t('words are escaped in every kind', () => {
  const X = '<img src=x onerror=alert(1)>';
  const specs = [{ kind: 'kinetic', words: [X] }, { kind: 'list', title: X, items: [X, X] }, { kind: 'icon', icon: 'rocket', label: X, sub: X }, { kind: 'diagram', nodes: [X, X] }, { kind: 'versus', left: { label: X, value: X }, right: X },
    { kind: 'mockup', frame: 'browser', title: X, lines: [X] }, { kind: 'mockup', frame: 'chat', title: X, lines: [X] }, { kind: 'mockup', frame: 'search', lines: [X, X] }, { kind: 'headline', kicker: X, text: X, date: X }];
  for (const s of specs) { const h = MAKE.html(s); assert.ok(!/<img src=x|onerror=alert\(1\)>/.test(h.replace(/&lt;img src=x onerror=alert\(1\)&gt;/g, '')), s.kind + ' ' + (s.frame || '')); }
  assert.ok(!MAKE.html({ kind: 'kinetic', words: ['a'], accent: '"><script>' }).includes('<script'), 'a bad accent falls back');
});

await t('the bundled icons and emoji: every id has its file, a licence sits beside them, nothing but drawing inside', () => {
  for (const [dir, lic, min] of [['icons', 'LICENSE-tabler.txt', 120], ['emoji', 'LICENSE-fluent-emoji.txt', 30]]) {
    const map = JSON.parse(readFileSync(join(ROOT, 'kit', dir, 'map.json'), 'utf8')), ids = Object.keys(map), seen = new Set();
    assert.ok(ids.length >= min, `${dir}: ${ids.length}`); assert.ok(/MIT License/.test(readFileSync(join(ROOT, 'kit', dir, lic), 'utf8')), lic);
    assert.deepStrictEqual(readdirSync(join(ROOT, 'kit', dir)).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort(), ids.slice().sort(), dir + ': the files and the map agree');
    for (const id of ids) { const svg = readFileSync(join(ROOT, 'kit', dir, id + '.svg'), 'utf8');
      assert.ok(/^<svg/.test(svg) && !/<script|<image|<foreignObject|href|\son\w+=/i.test(svg), `${dir}/${id}`);
      for (const w of map[id].split(' ')) { assert.ok(/^[a-z0-9]+$/.test(w) && !seen.has(w), `${dir}: "${w}" is one plain word, listed once`); seen.add(w); } }
  }
  assert.ok(/Tabler Icons/.test(readFileSync(join(ROOT, 'THIRD_PARTY.md'), 'utf8')) && /Fluent Emoji/.test(readFileSync(join(ROOT, 'THIRD_PARTY.md'), 'utf8')), 'both are in THIRD_PARTY.md');
});

let chrome = null; try { chrome = findChrome(); } catch { /* no Chrome on this computer */ }
if (chrome && existsSync(chrome) && ffmpeg) {
  await t('with Chrome: every kind renders to a 1 s clip that moves', async () => {
    const frame = (file, i) => execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `select=eq(n\\,${i})`, '-frames:v', '1', '-f', 'md5', '-']).toString().trim();
    for (const k of NEW) {
      const r = await MAKE.make({ kind: k, ...GOOD[k], seconds: 1 }, { out: join(TMP, k + '.mp4') });
      assert.strictEqual(r.seconds, 1); assert.ok(existsSync(r.file), k);
      const count = parseInt(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_frames', '-of', 'csv=p=0', r.file]).toString(), 10);
      assert.strictEqual(count, 24, k + ': 24 frames'); assert.notStrictEqual(frame(r.file, 1), frame(r.file, 23), k + ': frame 2 and the last frame differ');
    }
  });
  await t('with Chrome: a scene of your own fills its frame, in a reel with faces of its own too', async () => {
    const face = { file: join(ROOT, 'kit', 'fonts', 'Oswald-VF.ttf'), weight: 700 }, plain = createRequire(import.meta.url)('../kit/look.cjs').paint();
    for (const faces of [null, { hero: face, small: face }]) {
      const r = await MAKE.make({ kind: 'html', html: '<div></div>', css: 'div{width:100vw;height:100vh;background:#f00}', seconds: 1 }, { out: join(TMP, 'full.mp4'), paint: { ...plain, faces } });
      const [red, green] = execFileSync('ffmpeg', ['-v', 'error', '-i', r.file, '-frames:v', '1', '-vf', 'crop=8:8:iw-8:ih-8,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']); assert.ok(red > 200 && green < 60, `the last corner is ${red}, ${green}`);
    }
  });
} else console.log('skip the render test (needs Chrome and ffmpeg)');

// Studio stops when it is told to: every Chrome it starts with Playwright leaves SIGTERM to Node (Playwright's own handler only closes the browser, and a
// Studio stopped while it drew a card ran on with no parent)
for (const m of readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'studio', 'broll-make.mjs'), 'utf8').matchAll(/chromium\.launch\(\{[^\n]*\}\)/g)) assert.ok(/handleSIGTERM: false/.test(m[0]), m[0]);
rmSync(TMP, { recursive: true, force: true });
console.log(`\nbroll-make: ${n} tests passed`);
