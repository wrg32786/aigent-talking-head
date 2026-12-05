// An empty entry in captions.js (null, a hole, {}) is no entry. The one reader leaves it out (kit/rules.cjs readCaptions), so every step of a draft and of a render
// has the same captions with it as without it. Before, the first step that met one stopped: the lint, the word edits, the look, the plan check, the page.
// Run: node tests/captions-empty.test.mjs   (the page needs Chrome, the cutout's reader Python; each says so and skips without it)
import assert from 'assert';
import { execFileSync, spawnSync } from 'child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const require = createRequire(import.meta.url), ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit'), work = mkdtempSync(join(tmpdir(), 'empty-')); process.env.STUDIO_DIR = join(work, 'studio');
const R = require('../kit/rules.cjs'), WE = require('../kit/word-edits.cjs'), CE = require('../kit/card-edits.cjs'), PINS = require('../kit/card-pins.cjs'), N = require('../kit/names.cjs'), TM = require('../kit/title-moves.cjs'), LK = require('../kit/look.cjs'), CH = require('../kit/choices.cjs'), PL = require('../kit/placing.cjs');
const PC = await import('../kit/plan-check.mjs'), AR = await import('../kit/studio/as-rendered.mjs'), OF = await import('../kit/overlay-files.mjs'), { findChrome } = await import('../kit/chrome.mjs'), { PY } = await import('../kit/logo-fetch.mjs');
let n = 0; const t = async (name, fn) => { if (await fn() === 'skip') return; n++; console.log('ok ' + name); }, skip = why => { console.log('skip: ' + why); return 'skip'; };
const at = (text, from, step = 0.3) => text.split(/[\s|]+/).map((w, i) => [+(from + i * step).toFixed(2), +(from + (i + 1) * step - 0.05).toFixed(2), w]);
const said = [...at('We left the office for two weeks', 0.3), ...at('Comment ELK', 3.2)];
const FLIPS = [{ start: 0.3, end: 1.5, mode: 0, text: 'We left the office', words: said.slice(0, 4) }, { start: 1.5, end: 2.5, mode: 7, phrase: true, build: 'word', text: 'for|two weeks', key: 'weeks', words: said.slice(4, 7) }, { start: 3.2, end: 4.9, mode: 7, text: 'Comment ELK', words: said.slice(7) }];
// the same file with what a hand edit or a step that went wrong leaves in it: null, an entry with nothing in it, a hole, and something that is no entry at all
const dirty = caps => 'window.CAPTIONS=' + JSON.stringify({ ...caps, flips: [null, {}, caps.flips[0], 'HOLE', null, ...caps.flips.slice(1), 7] }).replace('"HOLE"', '') + ';\n', clean = caps => 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n';
// a drafted job: its cut, its words, what sits on them, its names
const job = (name, text) => {
  const dir = join(work, name), build = join(dir, 'build'); mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify({ segs: [{ file: 'take.mp4', in: 0, out: 5 }], tail: 0 })); writeFileSync(join(build, 'words.json'), JSON.stringify({ 'take.mp4': said }));
  writeFileSync(join(dir, 'word-edits.json'), JSON.stringify({ titles: [{ say: 'two weeks', effect: ['titleBuild:line'], shadow: 'soft' }] })); writeFileSync(join(dir, 'names.json'), JSON.stringify({ names: ['ELK'] }));
  writeFileSync(join(build, 'captions.js'), text({ captionStyle: 'classic', flips: FLIPS })); return build;
};

try {
  await t('the reader leaves an empty entry out, and what is in the file besides stays', () => {
    const f = join(work, 'c.js'); writeFileSync(f, dirty({ captionStyle: 'classic', keepCase: ['ELK'], flips: FLIPS })); assert.match(readFileSync(f, 'utf8'), /\[null,\{\},\{.*\},,null,/, 'the file has them');
    for (const read of [R.readCaptions, PC.readCaptions]) assert.deepStrictEqual(read(f), { captionStyle: 'classic', keepCase: ['ELK'], flips: FLIPS });
    writeFileSync(f, 'window.CAPTIONS={"captionStyle":"pill"};'); assert.deepStrictEqual(R.readCaptions(f), { captionStyle: 'pill' }, 'a file with no entries is as it is');
    assert.deepStrictEqual([null, undefined, {}, [], 'x', 7, { mode: 0 }].map(R.realFlip), [false, false, false, false, false, false, true]);
  });

  await t('every step of a draft and of a render has the same with it as without it', () => {
    const run = build => {
      const lint = spawnSync(process.execPath, [join(KIT, 'check.mjs'), build, '--warn-only'], { encoding: 'utf8' }); assert.strictEqual(lint.status, 0, lint.stderr);
      const log = [...WE.applyToBuild(build), ...CE.applyToBuild(build), ...PINS.applyToBuild(build), ...N.into(build), ...TM.into(build)], { caps, cut, look } = LK.open(build), st = PC.load(build), as = AR.asRendered(build);
      return { lint: lint.stdout.split(build).join(''), log, titles: R.resolveTitles(caps, cut), words: LK.wordsOf(caps, cut).titles, look: look.words, why: (({ build: where, job: name, ...x }) => x)(CH.explain(build)), points: PC.checkpoints(st.cut, st.caps, build), behind: PL.behind(as.caps, as.cut), sig: PL.pictureSig(as.cut, build, as.caps).length, caps: R.readCaptions(join(build, 'captions.js')) };
    };
    const a = run(job('clean', clean)), b = run(job('dirty', dirty)); assert.deepStrictEqual(b, a); assert.ok(a.caps.flips.length >= 3 && a.titles.length === 2 && a.log.length, JSON.stringify(a.log));
    assert.ok(!/null/.test(readFileSync(join(work, 'dirty', 'build', 'captions.js'), 'utf8').replace(/"[^"]*": null/g, '')), 'and the first step that writes the file leaves them out of it');
  });

  await t('the page that draws the words, and the cutout that reads the titles, leave it out too', () => {
    const w = { CAPTIONS: { captionStyle: 'classic', flips: [null, {}, FLIPS[1], undefined] } }; new Function('window', OF.lookDoc({ captionStyle: 'classic' }).split('window.LOOK=').pop().replace(/^/, 'window.LOOK='))(w);
    assert.deepStrictEqual(w.CAPTIONS, { flips: [FLIPS[1]] }, 'look.js is loaded before the page reads the captions');
    const build = job('page', dirty); let chrome = true; try { findChrome(); } catch { chrome = false; }
    if (chrome) { execFileSync(process.execPath, [join(KIT, 'render.mjs'), '5', '2.2'], { cwd: build, stdio: 'pipe', env: { ...process.env, THEME: 'neutral', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '1' } }); assert.match(JSON.stringify(JSON.parse(readFileSync(join(build, 'framecheck.json'), 'utf8'))), /weeks/i, 'the title is drawn'); }
    if (spawnSync(PY, ['-c', 'import json']).status !== 0) return chrome ? undefined : skip('no Chrome and no Python: only the look file was read');
    // kit/mask.py reads the file itself, as JSON (a hole is no JSON, so a step of ours has written the file by then): its windows() alone, with no model and no video
    const code = `import re, json, os, sys, types\nsrc = open(sys.argv[1], encoding='utf-8').read()\nns = {'a': types.SimpleNamespace(windows=None), 'os': os, 're': re, 'json': json}\nexec(re.search(r'^def windows\\(\\):.*?(?=^def )', src, re.S | re.M).group(0), ns)\nprint(json.dumps(ns['windows']()))`;
    assert.deepStrictEqual(JSON.parse(execFileSync(PY, ['-c', code, join(KIT, 'mask.py')], { cwd: job('mask', caps => clean({ ...caps, flips: [null, {}, ...caps.flips, null] })), encoding: 'utf8' })), [[1.4, 2.6], [3.1, 5]]);
    if (!chrome) console.log('note: no Chrome, so the page itself was not drawn');
  });
  console.log(`\n${n} tests of an empty entry in captions.js passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
