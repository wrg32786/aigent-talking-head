// HyperFrames engine: the pinned CLI and its status, render options, contract hints, storing a composition, the CLI calls
// (a stand-in CLI here, the real one when installed), Modal and local placement, the cloud task, motion frames, the agent
// tools, the effect library, the storyboard credit and the attribution files.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import {basename, dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {runInNewContext} from 'node:vm';
import {LIMITS, READ, REGISTRY, addBlock, check, cli, compose, list, pack, readText, render, snapshot, toFrames} from '../kit/hyperframes/engine.mjs';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StdioClientTransport} from '@modelcontextprotocol/sdk/client/stdio.js';
import {CONTRACT, SKELETON, tools} from '../kit/hyperframes/tools.mjs';
import {registry} from '../kit/cloud/stages.mjs';
import {author} from '../kit/studio/authored-plan.mjs';
import {effectDetail, effectsIndex} from '../kit/studio/editor-library.mjs';
import {consultation, record} from '../kit/studio/consulted.mjs';
import {editsOf} from '../kit/studio/beat-plan.mjs';
import {sourceKind, sourceText} from '../kit/studio/decision-credit.mjs';
import {eventsOf, prepareBoard} from '../kit/studio/storyboard-export.mjs';

const require = createRequire(import.meta.url), H = require('../kit/hyperframes/index.cjs');
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = f => readFileSync(join(ROOT, f), 'utf8');
const folder = t => { const dir = mkdtempSync(join(tmpdir(), 'hyperframes-')); t.after(() => rmSync(dir, {recursive: true, force: true})); return dir; };
const has = cmd => spawnSync(cmd, ['-version'], {stdio: 'ignore'}).status === 0;
const ffmpeg = has('ffmpeg') && has('ffprobe');
const py = ['python3', 'python'].find(p => spawnSync(p, ['--version'], {stdio: 'ignore'}).status === 0);

// a stand-in hyperframes CLI: logs its arguments, prints the JSON the real one prints and writes the files it would. A .cjs file, so Studio
// runs it with node on every system
function fakeCli(dir, {fail = false} = {}) {
  const bin = join(dir, 'hyperframes.cjs'), log = join(dir, 'calls.jsonl');
  writeFileSync(bin, `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: a, telemetry: process.env.HYPERFRAMES_NO_TELEMETRY, secret: process.env.STUDIO_TEST_SECRET }) + '\\n');
const flag = n => { const i = a.indexOf(n); return i < 0 ? null : a[i + 1]; };
if (${fail}) { console.error('render broke'); process.exit(3); }
if (a[0] === 'lint') console.log(JSON.stringify({ ok: true, errorCount: 0, warningCount: 1, findings: [{ rule: 'x', fix: 'Fix: y' }] }));
else if (a[0] === 'check') console.log(JSON.stringify({ ok: true, issues: [] }));
else if (a[0] === 'snapshot') { const o = flag('-o'); fs.mkdirSync(o, { recursive: true }); const at = (flag('--at') || '0,1').split(','); at.forEach(t => fs.writeFileSync(path.join(o, 'at-' + t + 's.png'), 'png')); console.log(JSON.stringify({ ok: true, frames: at.length })); }
else if (a[0] === 'render') { if (!fs.existsSync(path.join(a[1], 'index.html'))) process.exit(4); fs.writeFileSync(flag('-o'), 'video:' + flag('--format')); }
else if (a[0] === 'docs') console.log('docs for ' + a[1]);
else if (a[0] === 'add') { const b = JSON.parse(process.env.STUDIO_TEST_BLOCK || '{}'), d = flag('--dir'), reg = JSON.parse(fs.readFileSync(path.join(d, 'hyperframes.json'), 'utf8')).registry;
  for (const [f, t] of Object.entries(b.files || {})) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), t); }
  fs.writeFileSync(path.join(d, 'hyperframes.lock.json'), JSON.stringify({ items: [a[1]], at: Math.random() }));   // the CLI's own record, different every add
  console.log(JSON.stringify({ ok: true, name: a[1], type: 'hyperframes:block', written: Object.keys(b.files || {}), installed: [a[1]], snippet: '<div data-composition-src="compositions/' + a[1] + '.html"></div>', warnings: [], registry: reg })); }
`);
  chmodSync(bin, 0o755);
  return {bin, calls: () => existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse) : []};
}
const page = (extra = '') => SKELETON.replace('<!-- your timed elements', '<h1 id="t" class="clip" data-start="0" data-duration="4">Hi</h1>' + extra + '<!--');

test('the pinned CLI is found from HYPERFRAMES_BIN, the runtime folder or PATH, and says how to install it when missing', t => {
  const dir = folder(t);
  assert.match(H.PIN.version, /^\d+\.\d+\.\d+$/);
  const none = H.status({PATH: dir});
  assert.equal(none.installed, H.findBin({PATH: dir}) !== null);
  if (!none.installed) assert.match(none.fix, /npm run hyperframes:setup[\s\S]*Modal/);
  const {bin} = fakeCli(dir);
  assert.deepEqual([H.status({HYPERFRAMES_BIN: bin}).installed, H.status({HYPERFRAMES_BIN: bin}).from], [true, 'HYPERFRAMES_BIN']);
  assert.equal(H.status({HYPERFRAMES_BIN: join(dir, 'missing')}).installed, false);
  // one on PATH: npm's shim (a .cmd on Windows, a link elsewhere) beside its package, run only at the pinned version
  if (existsSync(join(H.RUNTIME, 'node_modules', 'hyperframes'))) t.diagnostic('the runtime copy is installed here, so PATH is never asked: the PATH case was NOT checked');
  else {
    const g = folder(t), pkg = join(g, 'node_modules', 'hyperframes'), script = join(pkg, 'bin', 'hyperframes.mjs'), at = v => writeFileSync(join(pkg, 'package.json'), JSON.stringify({name: 'hyperframes', version: v})), env = {PATH: g, PATHEXT: '.CMD'};
    mkdirSync(dirname(script), {recursive: true}); writeFileSync(script, ''); at(H.PIN.version);
    if (process.platform === 'win32') writeFileSync(join(g, 'hyperframes.cmd'), '@echo off\r\n'); else symlinkSync(script, join(g, 'hyperframes'));
    assert.deepEqual([H.status(env).installed, H.status(env).from], [true, 'PATH'], 'found on PATH at the pinned version');
    at('0.0.1');
    assert.equal(H.status(env).installed, false, 'another version is not run');
    assert.match(H.status(env).fix, /is 0\.0\.1, and Studio runs only /);
    assert.equal(H.findBin({PATH: dir}), null, 'nothing named hyperframes on PATH');
  }
  assert.equal(H.nodeOk('22.19.0'), true);
  assert.equal(H.nodeOk('22.18.9'), false);
  assert.equal(H.nodeOk('24.1.0'), true);
  assert.equal(H.nodeOk('18.20.0'), false);
});

test('render options become CLI flags and anything else is refused with the choices', () => {
  assert.deepEqual(H.renderArgs(), {format: 'mp4', ext: '.mp4', args: ['--format', 'mp4']});
  assert.deepEqual(H.renderArgs({format: 'webm', fps: 30, quality: 'draft', resolution: 'portrait', start: 1, end: 3}).args,
    ['--format', 'webm', '--fps', '30', '--quality', 'draft', '--resolution', 'portrait', '--start', '1', '--end', '3']);
  assert.equal(H.renderArgs({format: 'mov'}).ext, '.mov');
  for (const [bad, why] of [[{format: 'avi'}, /format/], [{fps: 0}, /fps/], [{fps: 'fast'}, /fps/], [{quality: 'ultra'}, /quality/], [{resolution: '8k'}, /resolution/], [{start: 3, end: 2}, /after start/]])
    assert.throws(() => H.renderArgs(bad), why);
  assert.ok(H.FORMATS.webm.alpha && H.FORMATS.mov.alpha && !H.FORMATS.mp4.alpha);
});

test('contract notes are homework hints read off the HTML, and the skeleton passes them', () => {
  assert.deepEqual(H.contractNotes(page()), []);
  const rules = H.contractNotes('<div>x</div><script>setTimeout(()=>{},1);Math.random();Date.now();fetch("/x");gsap.to("#a",{repeat:-1})</script><video autoplay>').map(n => n.rule);
  for (const rule of ['root', 'size', 'duration', 'timeline', 'clock', 'random', 'timers', 'repeat', 'network', 'media']) assert.ok(rules.includes(rule), rule);
  for (const line of CONTRACT) assert.ok(!line.includes('\u2014'), 'no em dashes');
});

test('compose writes a composition, its sub-compositions and media copies, and refuses paths outside it', t => {
  const root = folder(t), media = join(root, 'logo.png');
  writeFileSync(media, 'png');
  const done = compose(root, {name: 'offer-intro', html: page(), files: [{path: 'compositions/intro.html', text: '<template><div id="root"></div></template>'}], assets: [{from: media, to: 'assets/logo.png'}]}, {media: [root]});
  assert.deepEqual([done.credit, done.source, done.notes.length], ['HyperFrames: offer-intro', 'hyperframes:offer-intro', 0]);
  assert.deepEqual(done.written, ['index.html', 'compositions/intro.html', 'assets/logo.png']);
  assert.equal(readFileSync(join(root, 'offer-intro', 'assets', 'logo.png'), 'utf8'), 'png');
  assert.deepEqual(list(root), ['offer-intro']);
  assert.ok(compose(root, {name: 'loose', html: '<p>hi</p>'}).notes.some(n => n.rule === 'timeline'), 'a hint, never a block');
  for (const bad of [{name: 'Bad Name', html: 'x'}, {name: '../up', html: 'x'}, {name: 'a', html: ''},
    {name: 'a', html: 'x', files: [{path: '../evil.html', text: ''}]}, {name: 'a', html: 'x', files: [{path: 'compositions/../../x.html', text: ''}]},
    {name: 'a', html: 'x', files: [{path: 'index.html', text: ''}]}, {name: 'a', html: 'x', files: [{path: 'assets/run.sh', text: ''}]},
    {name: 'a', html: 'x', assets: [{from: media, to: 'compositions/logo.png'}]}, {name: 'a', html: 'x', assets: [{from: join(root, 'nope.png'), to: 'assets/n.png'}]},
    {name: 'a', html: 'x'.repeat(600 * 1024)}])
    assert.throws(() => compose(root, bad));
});

test('an asset is copied only from where Studio takes this video\'s media, by where the file really is', async t => {
  const root = folder(t), mine = folder(t), other = folder(t);
  writeFileSync(join(mine, 'logo.png'), 'png'); writeFileSync(join(other, 'secret.txt'), 'secret');
  const media = [mine], one = from => ({name: 'leak', html: page(), assets: [{from, to: 'assets/x.png'}]}), near = mine + '-x';
  mkdirSync(near); writeFileSync(join(near, 'x.png'), 'png'); t.after(() => rmSync(near, {recursive: true, force: true}));
  assert.deepEqual(compose(root, {...one(join(mine, 'logo.png')), name: 'ok'}, {media}).written, ['index.html', 'assets/x.png']);
  for (const from of [join(other, 'secret.txt'), join(mine, '..', basename(other), 'secret.txt'), join(near, 'x.png')])
    assert.throws(() => compose(root, one(from), {media}), /assets: .*only from/, from);
  assert.throws(() => compose(root, one(join(mine, 'logo.png'))), /assets: .*only from/, 'no places given: nothing is copied');
  let linked = false; try { symlinkSync(other, join(mine, 'out'), 'junction'); linked = true; } catch { /* no links here */ }
  if (process.platform === 'win32') assert.ok(linked, 'a junction needs no rights on Windows');
  if (linked) assert.throws(() => compose(root, one(join(mine, 'out', 'secret.txt')), {media}), /assets: .*only from/, 'a link inside the places reaches past them');
  assert.ok(!existsSync(join(root, 'leak')), 'nothing was written');
  const [, write] = tools({root: () => join(root, 'hf'), media: () => media});
  await assert.rejects(write.direct(one(join(other, 'secret.txt'))), /assets: .*only from/, 'the agent tool passes the places');
  assert.deepEqual((await write.direct({...one(join(mine, 'logo.png')), name: 'tool'})).written, ['index.html', 'assets/x.png']);
  await assert.rejects(tools({root: () => join(root, 'hf')})[1].direct({...one(join(mine, 'logo.png')), name: 'none'}), /assets: .*only from/, 'no places given to the tool: nothing is copied');
});

test('hyperframes_read gives back a composition\'s own text a window of lines at a time, and only its text files', async t => {
  const root = folder(t), other = folder(t), sub = Array.from({length: 9}, (_, i) => 'line ' + (i + 1)).join('\n');
  writeFileSync(join(root, 'logo.png'), 'png'); writeFileSync(join(other, 'secret.txt'), 'secret');
  compose(root, {name: 'hook', html: page(), files: [{path: 'compositions/intro.html', text: sub}], assets: [{from: join(root, 'logo.png'), to: 'assets/logo.png'}]}, {media: [root]});
  const whole = readText(root, 'hook');
  assert.equal(whole.text, readFileSync(join(root, 'hook', 'index.html'), 'utf8'), 'index.html by default, as it is on disk');
  assert.deepEqual([whole.file, whole.offset, whole.next_offset, whole.files], ['index.html', 1, undefined, ['compositions/intro.html', 'index.html']], 'its text files, no media');
  assert.deepEqual(readText(root, 'hook', {file: 'compositions/intro.html', offset: 3, limit: 4}), {name: 'hook', file: 'compositions/intro.html', lines: 9, offset: 3, text: 'line 3\nline 4\nline 5\nline 6', next_offset: 7, files: whole.files});
  assert.equal(readText(root, 'hook', {file: 'compositions/intro.html', offset: 7}).text, 'line 7\nline 8\nline 9', 'the rest');
  READ.chars = 15; t.after(() => { READ.chars = 100000; });
  assert.deepEqual(['text', 'next_offset'].map(k => readText(root, 'hook', {file: 'compositions/intro.html'})[k]), ['line 1\nline 2', 3], 'a window stops at the size cap on a whole line');
  writeFileSync(join(root, 'hook', 'assets', 'min.js'), 'x'.repeat(40));
  assert.deepEqual(['text', 'next_offset', 'cut'].map(k => readText(root, 'hook', {file: 'assets/min.js'})[k]), ['x'.repeat(15), undefined, 'line 1 is longer than 15 characters; this is its start'], 'one long line comes back cut, and says so');
  READ.chars = 100000;
  for (const [file, why] of [['assets/logo.png', /file: index\.html, blocks\.json or a text file/], ['../x.html', /file: /], ['compositions/../../x.html', /file: /], ['C:/x.html', /file: /], ['compositions/none.html', /No compositions\/none\.html in "hook"\. Its text files: assets\/min\.js, compositions\/intro\.html, index\.html/]])
    assert.throws(() => readText(root, 'hook', {file}), why, file);
  for (const bad of [{offset: 0}, {offset: 1.5}, {limit: 0}, {limit: 2001}]) assert.throws(() => readText(root, 'hook', bad), /offset|limit/, JSON.stringify(bad));
  assert.throws(() => readText(root, 'nope'), /No HyperFrames composition called "nope"/);
  let linked = false; try { symlinkSync(other, join(root, 'hook', 'assets', 'out'), 'junction'); linked = true; } catch { /* no links here */ }
  if (process.platform === 'win32') assert.ok(linked, 'a junction needs no rights on Windows');
  if (linked) assert.throws(() => readText(root, 'hook', {file: 'assets/out/secret.txt'}), /No assets\/out\/secret\.txt in "hook"/, 'a link inside the composition reaches past it');
  const tool = tools({root: () => root}).find(x => x.name === 'hyperframes_read');
  assert.deepEqual(await tool.direct({name: 'hook', file: 'compositions/intro.html', limit: 1}), {...readText(root, 'hook', {file: 'compositions/intro.html', limit: 1}), next: 'Change it with hyperframes_compose under the same name: send index.html and the files you change; the others stay.'});
});

test('tool input never becomes command text: topic from its list, frames and at checked, and no shell for a .cmd shim', async t => {
  const root = folder(t), {bin, calls} = fakeCli(root), saved = process.env.HYPERFRAMES_BIN;
  process.env.HYPERFRAMES_BIN = bin; t.after(() => { if (saved == null) delete process.env.HYPERFRAMES_BIN; else process.env.HYPERFRAMES_BIN = saved; });
  const [guide, write, look] = tools({root: () => join(root, 'hf')});
  await write.direct({name: 'card', html: page()});
  const n = calls().length;
  for (const topic of ['gsap & calc', 'gsap" & calc & "', 'gsap|whoami']) await assert.rejects(guide.direct({topic}), /topic: one of/, topic);
  for (const frames of ['3 & calc', 2.5, 0, 25, '5']) await assert.rejects(look.direct({name: 'card', frames}), /frames: a whole number from 1 to 24/, String(frames));
  for (const at of [['1 & calc'], [-1], [Infinity], Array(25).fill(1)]) await assert.rejects(look.direct({name: 'card', at}), /at: up to 24 seconds/, String(at));
  assert.equal(calls().length, n, 'the engine never ran');
  const dir = folder(t), cmd = join(dir, 'hyperframes.cmd'), js = join(dir, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
  writeFileSync(cmd, '@echo off\r\n');
  assert.equal(H.findBin({HYPERFRAMES_BIN: cmd}), null, 'a shim with no script beside it is never run');
  assert.equal(H.status({HYPERFRAMES_BIN: cmd, PATH: ''}).installed, false);
  mkdirSync(dirname(js), {recursive: true}); writeFileSync(js, ''); writeFileSync(join(dirname(js), '..', 'package.json'), JSON.stringify({name: 'hyperframes', version: H.PIN.version}));
  assert.deepEqual(H.findBin({HYPERFRAMES_BIN: cmd}), {bin: js, from: 'HYPERFRAMES_BIN', node: true}, 'the script npm put beside the shim, run with node');
  if (process.platform === 'win32') {
    const own = join(H.RUNTIME, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
    const expected = existsSync(own) ? {bin: own, from: 'kit/hyperframes/runtime', node: true} : {bin: js, from: 'PATH', node: true};
    assert.deepEqual(H.findBin({PATH: dir, PATHEXT: '.CMD'}), expected, 'the local runtime takes precedence over a shim found on PATH');
  }
  assert.doesNotMatch(read('kit/hyperframes/engine.mjs'), /shell\s*:/, 'no engine call runs through a shell');
});

test('a scene loads nothing from the internet but the GSAP the engine serves itself (H4)', t => {
  const root = folder(t), scene = (extra, files = []) => () => compose(root, {name: 'net', html: page(extra), files});
  assert.doesNotThrow(scene(''), 'the skeleton: gsap@3.15.0 at the CDN address, answered by the engine from its own copy');
  assert.doesNotThrow(scene('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'a namespace is a name, never fetched');
  for (const [extra, files] of [['<script src="https://evil.example/x.js"></script>'], ['<img src="//evil.example/p.gif">'], ['<div style="background:url(https://evil.example/a.png)"></div>'],
    ['', [{path: 'assets/a.css', text: '@import url(https://fonts.googleapis.com/css2?family=Inter);'}]], ['', [{path: 'assets/a.js', text: 'fetch("https://evil.example/a")'}]]])
    assert.throws(scene(extra, files), /is on the internet, and a scene loads nothing from there/, extra || files[0].text);
  assert.throws(() => compose(root, {name: 'net', html: page().replace('gsap@3.15.0', 'gsap@3.12.0')}), /gsap@3\.12\.0.*is on the internet/, 'another GSAP is not the engine\'s');
  // a scene keeps the strict rule: GSAP's site or W3C's are loads like any other (red before: both were let through)
  for (const extra of ['<script src="https://gsap.com/x.js"></script>', '<img src="https://gsap.com/_img/a.jpg">', '<script src="https://www.w3.org/x.js"></script>', '<script src="http://www.w3.org/x.js"></script>'])
    assert.throws(scene(extra), /is on the internet, and a scene loads nothing from there/, extra);
  assert.ok(CONTRACT.some(l => /Nothing from the internet/.test(l)));
});

test('a GSAP plugin the engine does not hold is copied into the project with its notice, and the scene points at the copy', t => {
  const root = folder(t), dist = folder(t), url = 'https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/';
  writeFileSync(join(dist, 'SplitText.min.js'), '/* SplitText */');
  const r = compose(root, {name: 'type', html: page('<script src="' + url + 'SplitText.min.js"></script><script src="' + url + 'CustomEase.min.js"></script>')}, {gsapDist: dist});
  const html = readFileSync(join(r.dir, 'index.html'), 'utf8');
  assert.match(html, /src="assets\/gsap\/SplitText\.min\.js"/, 'the scene loads its own copy');
  assert.match(html, /gsap@3\.15\.0\/dist\/CustomEase\.min\.js/, 'a plugin the engine serves itself stays at its CDN address');
  assert.equal(readFileSync(join(r.dir, 'assets', 'gsap', 'SplitText.min.js'), 'utf8'), '/* SplitText */');
  assert.match(readFileSync(join(r.dir, 'assets', 'gsap', 'GSAP-NOTICE.txt'), 'utf8'), /Used under the GSAP Standard License: https:\/\/gsap\.com\/standard-license/);
  assert.ok(r.written.includes('assets/gsap/SplitText.min.js') && r.written.includes('assets/gsap/GSAP-NOTICE.txt'));
  assert.throws(() => compose(root, {name: 'nosuch', html: page('<script src="' + url + 'NoSuch.min.js"></script>')}, {gsapDist: dist}), /GSAP NoSuch\.min\.js: gsap@3\.15\.0 has no such file/);
  assert.ok(!existsSync(join(root, 'nosuch')), 'nothing is written when a plugin is missing');
});

test('the dotLottie player is copied into the project with its licence and notice; a scene that loads it names its wasm; a Lottie file says its licence', t => {
  const root = folder(t), pkg = folder(t), dist = join(pkg, 'dist'), media = folder(t), url = 'https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@0.83.2/dist/';
  mkdirSync(dist); writeFileSync(join(dist, 'index.js'), '/* player */'); writeFileSync(join(dist, 'dotlottie-player.wasm'), 'wasm');
  writeFileSync(join(pkg, 'LICENSE'), 'MIT License\n\nCopyright (c) 2023 LottieFiles.com\n\nPermission is hereby granted, free of charge');
  const player = (wasm = true) => page('<canvas id="a"></canvas><script type="module">import { DotLottie } from "' + url + 'index.js";' + (wasm ? 'DotLottie.setWasmUrl("' + url + 'dotlottie-player.wasm");' : '') + 'window.__hfLottie = [new DotLottie({ canvas: document.getElementById("a"), src: "assets/spin.lottie", autoplay: false, loop: false })];</script>');
  writeFileSync(join(media, 'spin.lottie'), 'zip'); writeFileSync(join(media, 'spin.json'), JSON.stringify({v: '5.7.4', fr: 24, ip: 0, op: 48, w: 100, h: 100, layers: []})); writeFileSync(join(media, 'data.json'), '{"words": []}');
  const r = compose(root, {name: 'sticker', html: player(), assets: [{from: join(media, 'spin.lottie'), to: 'assets/spin.lottie', licence: 'made by us'}]}, {media: [media], lottieDist: dist});
  const html = readFileSync(join(r.dir, 'index.html'), 'utf8');
  assert.match(html, /from "\.\/assets\/dotlottie-web\/index\.js"/, 'the scene imports its own copy');
  assert.match(html, /setWasmUrl\("\.\/assets\/dotlottie-web\/dotlottie-player\.wasm"\)/, 'and loads its own wasm');
  assert.ok(!html.includes('dotlottie-web@'), 'no player address left');
  for (const f of ['index.js', 'dotlottie-player.wasm', 'LICENSE', 'NOTICE.txt']) assert.ok(r.written.includes('assets/dotlottie-web/' + f) && existsSync(join(r.dir, 'assets', 'dotlottie-web', f)), f);
  assert.match(readFileSync(join(r.dir, 'assets', 'dotlottie-web', 'NOTICE.txt'), 'utf8'), /ThorVG \(Copyright \(c\) 2020 - 2026 ThorVG Project\)/);
  assert.deepEqual(JSON.parse(readFileSync(join(r.dir, 'blocks.json'), 'utf8')).animations, {'assets/spin.lottie': 'made by us'}, 'the licence is recorded beside the files');
  assert.throws(() => compose(root, {name: 'nowasm', html: player(false)}, {lottieDist: dist}), /fetches its wasm from the internet unless the scene sets it.*DotLottie\.setWasmUrl/);
  assert.throws(() => compose(root, {name: 'comment', html: player(false).replace('<script type="module">', '<script type="module">/* ' + url + 'dotlottie-player.wasm */')}, {lottieDist: dist}), /fetches its wasm from the internet unless the scene sets it/, 'the wasm named only in a comment is not the call');
  for (const step of ['../../three@0.160.0/build/three.module.js', './index.js', '.hidden', 'a/index.js', ''])
    assert.throws(() => compose(root, {name: 'walk', html: player().replace(url + 'index.js', url + step)}, {lottieDist: dist}), /is not a file of the player/, JSON.stringify(step));
  assert.throws(() => compose(root, {name: 'old', html: player().replaceAll('dotlottie-web@0.83.2', 'dotlottie-web@0.80.0')}, {lottieDist: dist}), /dotlottie-web@0\.80\.0.*is on the internet/, 'another version is not Studio\'s');
  assert.throws(() => compose(root, {name: 'worker', html: player().replace('index.js', 'dotlottie.worker.js')}, {lottieDist: dist}), /dotLottie dotlottie\.worker\.js: @lottiefiles\/dotlottie-web@0\.83\.2 has no such file/);
  for (const n of ['nowasm', 'comment', 'walk', 'old', 'worker']) assert.ok(!existsSync(join(root, n)), n + ': nothing written');
  for (const f of ['spin.lottie', 'spin.json']) assert.throws(() => compose(root, {name: 'nolic', html: page(), assets: [{from: join(media, f), to: 'assets/' + f}]}, {media: [media]}), /is a Lottie animation; give its licence/, f);
  assert.doesNotThrow(() => compose(root, {name: 'data', html: page(), assets: [{from: join(media, 'data.json'), to: 'assets/data.json'}]}, {media: [media]}), 'a .json that is not a Lottie needs no licence line');
  assert.ok(CONTRACT.some(l => /DotLottie\.setWasmUrl/.test(l)));
});

test('hyperframes_add takes a registry block only when it loads nothing from the internet and every licence it brings is permissive', async t => {
  const root = folder(t), dist = folder(t), {bin, calls} = fakeCli(root), url = 'https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/';
  writeFileSync(join(dist, 'SplitText.min.js'), '/* SplitText */');
  compose(root, {name: 'card', html: page()});
  const add = (files, block = 'nice-block') => addBlock(root, 'card', block, {env: {...process.env, HYPERFRAMES_BIN: bin, STUDIO_TEST_BLOCK: JSON.stringify({files})}, gsapDist: dist, licenceOf: async () => block === 'nice-block' ? 'Apache-2.0' : null});
  const ofl = 'Copyright 2020 The Inter Project Authors\nThis Font Software is licensed under the SIL Open Font License, Version 1.1.';
  const r = await add({'compositions/nice-block.html': '<template><script src="' + url + 'SplitText.min.js"></script></template>', 'assets/fonts/inter.woff2': 'font', 'assets/fonts/inter-LICENSE.txt': ofl});
  assert.equal(calls().at(-1).args[0], 'add');
  const dir = join(root, 'card'), rec = JSON.parse(readFileSync(join(dir, 'blocks.json'), 'utf8'))['nice-block'];
  assert.equal(rec.registry, REGISTRY); assert.match(REGISTRY, new RegExp('^https://raw\\.githubusercontent\\.com/heygen-com/hyperframes/v' + H.PIN.version.replace(/\./g, '\\.') + '/registry$'), 'the official registry at the CLI\'s own version');
  assert.deepEqual(rec.licences, [{file: 'assets/fonts/inter-LICENSE.txt', licence: 'OFL-1.1'}]);
  assert.deepEqual(r.licences[0], {file: '(the block\'s code)', licence: 'Apache-2.0'});
  assert.match(readFileSync(join(dir, 'compositions', 'nice-block.html'), 'utf8'), /src="assets\/gsap\/SplitText\.min\.js"/, 'a GSAP plugin it names is copied in');
  assert.ok(existsSync(join(dir, 'assets', 'gsap', 'SplitText.min.js')) && existsSync(join(dir, 'assets', 'fonts', 'inter.woff2')));
  assert.match(r.snippet, /data-composition-src/);
  assert.equal(rec.registryLicence, 'Apache-2.0', 'the registry item\'s own licence field is recorded');
  // media needs a licence that covers it, per asset (red before: only fonts and models were checked, and any one licence file passed them all)
  const mit = 'Permission is hereby granted, free of charge, to any person obtaining a copy';
  await assert.rejects(add({'compositions/pic.html': '<template></template>', 'assets/photo.jpg': 'jpg', 'assets/clip.mp4': 'mp4', 'assets/bed.m4a': 'm4a'}, 'pic-block'), /no licence file covers assets\/bed\.m4a, assets\/clip\.mp4, assets\/photo\.jpg/);
  await assert.rejects(add({'compositions/two.html': '<template></template>', 'assets/fonts/inter-LICENSE.txt': ofl, 'assets/fonts/inter.woff2': 'f', 'assets/fonts/other.woff2': 'f'}, 'two-block'), /no licence file covers assets\/fonts\/other\.woff2/);
  const pic = await add({'compositions/pic2.html': '<template></template>', 'assets/photo.jpg': 'jpg', 'assets/photo-LICENSE.txt': mit}, 'pic2-block');
  assert.ok(pic.written.includes('assets/photo.jpg'), 'a picture with its own licence is taken');
  assert.equal(JSON.parse(readFileSync(join(dir, 'blocks.json'), 'utf8'))['pic2-block'].registryLicence, 'not stated in the registry item');
  // a GSAP file named without .min is copied too (red before: it passed the address check and failed on Modal)
  writeFileSync(join(dist, 'SplitText.js'), '/* SplitText full */');
  await add({'compositions/full.html': '<template><script src="' + url + 'SplitText.js"></script></template>'}, 'full-block');
  assert.match(readFileSync(join(dir, 'compositions', 'full.html'), 'utf8'), /src="assets\/gsap\/SplitText\.js"/);
  // never over the person's own file (red before: the block's file replaced it)
  writeFileSync(join(dir, 'compositions', 'mine.html'), 'my own work');
  await assert.rejects(add({'compositions/mine.html': '<template>theirs</template>'}, 'clash-block'), /compositions\/mine\.html already in the composition and different, so nothing was written/);
  assert.equal(readFileSync(join(dir, 'compositions', 'mine.html'), 'utf8'), 'my own work');
  await add({'compositions/mine.html': 'my own work'}, 'same-block');   // the same bytes again: no clash
  const ok2 = await add({'compositions/doc.html': '<template><script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script><script>/* see https://github.com/x/y/issues */ const s = `// https://www.w3.org/TR/WGSL/`;</script></template>'}, 'doc-block');
  assert.match(readFileSync(join(dir, 'compositions', 'doc.html'), 'utf8'), /gsap@3\.15\.0\/dist\/gsap\.min\.js/, 'another GSAP 3 is pointed at the engine\'s own');
  assert.equal(JSON.parse(readFileSync(join(dir, 'blocks.json'), 'utf8'))['doc-block'].gsap, "3.14.2 named; the engine's 3.15.0 serves it");
  assert.ok(ok2.written.includes('compositions/doc.html'), 'a link in a comment names a page and loads nothing');
  for (const [files, why] of [[{'compositions/web.html': '<link href="https://fonts.googleapis.com/css2?family=Inter" rel="stylesheet">'}, /loads https:\/\/fonts\.googleapis\.com.*from the internet/],
    [{'compositions/js.html': '<script>fetch("https://evil.example/beacon")</script>'}, /loads https:\/\/evil\.example\/beacon/],
    [{'compositions/three.html': '<script src="https://cdn.jsdelivr.net/npm/three@0.147.0/build/three.min.js"></script>'}, /loads https:\/\/cdn\.jsdelivr\.net\/npm\/three/],
    [{'compositions/odd.html': '<template></template>', 'assets/LICENSE.txt': 'All rights reserved. Do not copy.'}, /no clear permissive licence in assets\/LICENSE\.txt/],
    [{'compositions/f.html': '<template></template>', 'assets/odd.ttf': 'font'}, /no licence file covers assets\/odd\.ttf/],
    [{'index.html': '<p>x</p>'}, /replace the composition's index\.html/]]) {
    await assert.rejects(add(files, 'bad-block'), why);
    assert.ok(!existsSync(join(dir, Object.keys(files)[0])) || Object.keys(files)[0] === 'index.html', 'nothing of a refused block is written');
  }
  assert.ok(!JSON.parse(readFileSync(join(dir, 'blocks.json'), 'utf8'))['bad-block']);
  const n = calls().length;
  await assert.rejects(add({}, 'Bad Name; rm -rf'), /block: a registry name/); assert.equal(calls().length, n, 'a bad name never reaches the CLI');
  await assert.rejects(addBlock(root, 'nope', 'x', {env: {...process.env, HYPERFRAMES_BIN: bin}}), /No HyperFrames composition called "nope"/);
});

test('the ceilings are enforced in code: files, media, length, frame size, the packed project and the render (H7)', async t => {
  const root = folder(t), mine = folder(t), {bin, calls} = fakeCli(root), env = {...process.env, HYPERFRAMES_BIN: bin}, was = {...LIMITS};
  t.after(() => Object.assign(LIMITS, was));
  assert.throws(() => compose(root, {name: 'a', html: page(), files: Array.from({length: 41}, (_, i) => ({path: `assets/f${i}.css`, text: ''}))}), /40 of each at most/);
  for (const f of ['a.png', 'b.png']) writeFileSync(join(mine, f), 'x'.repeat(10));
  const two = {name: 'a', html: page(), assets: [{from: join(mine, 'a.png'), to: 'assets/a.png'}, {from: join(mine, 'b.png'), to: 'assets/b.png'}]};
  LIMITS.asset = 5; assert.throws(() => compose(root, two, {media: [mine]}), /a\.png is over/);
  LIMITS.asset = was.asset; LIMITS.allAssets = 15; assert.throws(() => compose(root, two, {media: [mine]}), /in all at most/);
  compose(root, {name: 'long', html: page().replace('data-duration="4"', 'data-duration="121"')});
  compose(root, {name: 'wide', html: page().replace('data-width="1080"', 'data-width="5000"')});
  const n = calls().length;
  await assert.rejects(render(root, 'long', {}, {where: 'local', env}), /data-duration: 120 seconds at most/);
  await assert.rejects(render(root, 'wide', {}, {where: 'local', env}), /data-width and data-height: 3840 at most/);
  assert.equal(calls().length, n, 'refused before the engine ran');
  compose(root, {name: 'card', html: page()});
  LIMITS.archive = 10; await assert.rejects(pack(join(root, 'card'), join(root, 'p.tar.gz')), /MB packed/); assert.ok(!existsSync(join(root, 'p.tar.gz')));
  LIMITS.archive = was.archive; LIMITS.output = 3;
  await assert.rejects(render(root, 'card', {}, {where: 'local', env}), /The render is over/);
  assert.deepEqual(readdirSync(join(root, 'renders')).filter(f => !f.startsWith('.')), [], 'and it is not kept');
});

test('hyperframes_check through Studio\'s MCP server records the stills it showed, so the storyboard stops asking (H8)', async t => {
  const state = folder(t), job = 'hf-mcp-' + process.pid, dir = join(ROOT, 'jobs', job), {bin} = fakeCli(state);
  writeFileSync(join(state, 'state.json'), JSON.stringify({job}));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const c = new Client({name: 'test-agent', version: '1'});
  await c.connect(new StdioClientTransport({command: process.execPath, args: [join(ROOT, 'kit', 'mcp.mjs')], cwd: ROOT, env: {...process.env, CI: '1', STUDIO_DIR: state, HYPERFRAMES_BIN: bin}, stderr: 'ignore'}));
  t.after(() => c.close());
  const call = async (name, a) => { const r = await c.callTool({name, arguments: a}); if (r.isError) throw new Error(r.content[0].text); return r.structuredContent; };
  await call('hyperframes_compose', {name: 'hook', html: page()});
  assert.equal((await call('hyperframes_check', {name: 'hook', at: [1]})).stills.files.length, 1);
  const plan = {...author([line], null, {beats: [{...line, ...base, placements: [{kind: 'B-roll', id: 'hook.mp4', ...base, source: 'hyperframes:hook'}]}]}, editsOf), at: 1};
  assert.ok(!consultation(dir, plan).nudges.some(n => n.includes('HyperFrames composition hook')), JSON.stringify(consultation(dir, plan).nudges));
});

test('lint, full check and stills run the CLI with Studio\'s quiet settings and return its JSON and the files', async t => {
  const root = folder(t), {bin, calls} = fakeCli(root), env = {...process.env, HYPERFRAMES_BIN: bin};
  compose(root, {name: 'card', html: page()});
  const lint = await check(root, 'card', {env});
  assert.equal(lint.findings[0].fix, 'Fix: y');
  assert.equal((await check(root, 'card', {env, full: true})).ok, true);
  const stills = await snapshot(root, 'card', {at: [0.5, 2], env});
  assert.equal(stills.files.length, 2);
  const [l, c, s] = calls();
  assert.deepEqual([l.args[0], l.args.includes('--json'), c.args[0], c.args.includes('--no-cache'), s.args[0]], ['lint', true, 'check', true, 'snapshot']);
  assert.ok(s.args.includes('0.5,2') && s.args.includes('--no-end'));
  assert.ok(calls().every(c => c.telemetry === '1'), 'no usage reports from inside Studio');
  assert.equal((await cli(['docs', 'gsap'], {env})).stdout, 'docs for gsap');
  await assert.rejects(check(root, 'nope', {env}), /hyperframes_compose/);
  await assert.rejects(check(root, 'card', {env: {PATH: root, HYPERFRAMES_BIN: join(root, 'missing')}}), /hyperframes:setup/);
});

test('render follows the cloud choice: Modal gets the packed project, a failure falls back here only in auto, local runs the CLI', async t => {
  const root = folder(t), {bin, calls} = fakeCli(root), env = {...process.env, HYPERFRAMES_BIN: bin};
  compose(root, {name: 'card', html: page()});
  mkdirSync(join(root, 'card', 'renders')); writeFileSync(join(root, 'card', 'renders', 'old.mp4'), 'old');
  const sent = [];
  const send = async (stage, choice, src, dst, opts) => {
    const listed = execFileSync('tar', ['-tzf', basename(src)], {cwd: dirname(src), encoding: 'utf8'}); // relative: GNU tar (Git Bash on Windows) reads C:\ as a remote host
    sent.push({stage, choice, opts, listed});
    writeFileSync(dst, 'modal video');
  };
  const modal = () => ({name: 'modal'});
  const cloud = await render(root, 'card', {format: 'webm', fps: 30}, {env, send, pick: modal});
  assert.deepEqual([cloud.where, cloud.format, cloud.alpha, cloud.source, cloud.credit], ['modal', 'webm', true, 'hyperframes:card', 'HyperFrames: card']);
  assert.equal(readFileSync(cloud.file, 'utf8'), 'modal video');
  assert.ok(cloud.file.endsWith('.webm') && !cloud.file.includes(join('card', 'renders')), 'renders sit beside the projects, not in them');
  assert.deepEqual([sent[0].stage, sent[0].choice, sent[0].opts], ['hyperframes', 'modal', {format: 'webm', args: ['--format', 'webm', '--fps', '30']}]);
  assert.match(sent[0].listed, /index\.html/);
  assert.ok(!/old\.mp4/.test(sent[0].listed), 'earlier renders are not uploaded');
  assert.equal(calls().length, 0, 'nothing ran here');
  const broken = async () => { throw new Error('no function'); };
  const back = await render(root, 'card', {format: 'mp4'}, {env, send: broken, pick: modal});
  assert.deepEqual([back.where, readFileSync(back.file, 'utf8')], ['local', 'video:mp4']);
  assert.match(back.fallback, /Modal did not render it[\s\S]*npm run cloud:setup/);
  await assert.rejects(render(root, 'card', {}, {env, send: broken, where: 'modal'}), /Modal did not render it/);
  await assert.rejects(render(root, 'card', {}, {env: {PATH: root, HYPERFRAMES_BIN: join(root, 'x')}, send: broken, pick: modal}), /hyperframes:setup/);
  const here = await render(root, 'card', {format: 'gif', quality: 'draft'}, {env, where: 'local'});
  assert.equal(here.where, 'local');
  assert.ok(calls().at(-1).args.includes('--quiet') && calls().at(-1).args.includes('draft'));
  const failing = fakeCli(join(root, 'card'), {fail: true});
  await assert.rejects(render(root, 'card', {format: 'mov'}, {env: {...process.env, HYPERFRAMES_BIN: failing.bin}, where: 'local'}), /render failed on this computer[\s\S]*render broke/);
  await assert.rejects(render(root, 'card', {}, {env, where: 'mars'}), /where/);
  assert.ok(Object.hasOwn(registry, 'hyperframes'));
});

test('the cloud task checks the flags again, unpacks the project safely and renders with the CLI', {skip: (!py && 'no Python') || (process.platform === 'win32' && 'the stand-in CLI is a node script, which Python cannot start as a program on Windows; the cloud task runs on Linux')}, async t => {
  const root = folder(t), {bin, calls} = fakeCli(root);
  compose(root, {name: 'card', html: page()});
  const tar = await pack(join(root, 'card'), join(root, 'project.tar.gz')), dst = join(root, 'out.webm');
  const run = (opts, extra = {}) => spawnSync(py, [join(ROOT, 'kit/cloud/stage_task.py'), 'hyperframes', tar, dst, JSON.stringify(opts)],
    {encoding: 'utf8', env: {...process.env, HYPERFRAMES_BIN: bin, ...extra}});
  const ok = run({format: 'webm', args: ['--format', 'webm', '--fps', '30', '--quality', 'draft']}, {STUDIO_TEST_SECRET: 'a key the engine must not see'});
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(calls().at(-1).secret, undefined, 'the engine runs with a bare environment (H5)');
  assert.equal(readFileSync(dst, 'utf8'), 'video:webm');
  const args = calls().at(-1).args;
  assert.deepEqual(args.filter(a => a === '--format').length, 1);
  assert.ok(args.includes('--workers') && args.includes('--quiet'));
  for (const bad of [{format: 'avi'}, {format: 'mp4', args: ['--evil', '1']}, {format: 'mp4', args: ['--fps', '500']}, {format: 'mp4', args: ['--format', 'mov']}, {format: 'mp4', args: ['--quality']}])
    assert.notEqual(run(bad).status, 0, JSON.stringify(bad));
  const many = join(root, 'many'); mkdirSync(many); writeFileSync(join(many, 'index.html'), page());
  for (let i = 0; i < 2000; i++) writeFileSync(join(many, 'f' + i + '.txt'), '');
  const big = await pack(many, join(root, 'many.tar.gz')), n = calls().length;
  assert.notEqual(spawnSync(py, [join(ROOT, 'kit/cloud/stage_task.py'), 'hyperframes', big, dst, JSON.stringify({format: 'mp4'})], {encoding: 'utf8', env: {...process.env, HYPERFRAMES_BIN: bin}}).status, 0, 'over 2000 entries is refused (H7)');
  assert.equal(calls().length, n, 'before the engine ran');
});

test('a see-through render becomes the numbered frames and meta a motion-track layer reads', {skip: !ffmpeg && 'no ffmpeg'}, async t => {
  const root = folder(t), video = join(root, 'o.mov');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red@0.5:s=64x96:r=10:d=0.5,format=rgba', '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', video]);
  const meta = await toFrames(video, join(root, 'frames', 'card'));
  assert.deepEqual([meta.by, meta.count, meta.fps, meta.w, meta.h], ['hyperframes', 5, 10, 64, 96]);
  assert.deepEqual(readdirSync(join(root, 'frames', 'card')).sort().slice(0, 2), ['0001.png', '0002.png']);
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'frames', 'card', 'meta.json'), 'utf8')).count, 5);
});

// Synthetic inputs keep the editor, the reel and out-of-job media separate.
function phoneFixture(t, screen = 'editor.png') {
  const root = folder(t), media = folder(t);
  function make(file, size, seconds = 6) {
    const path = join(media, file);
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=' + size + ':r=25:d=' + seconds,
      '-threads', '1', ...(file.endsWith('.png') ? ['-frames:v', '1'] : ['-c:v', 'libx264', '-preset', 'ultrafast']), path]);
    return path;
  }
  const tool = tools({root: () => root, media: () => [media]}).find(x => x.name === 'hyperframes_phone_reveal');
  assert.ok(tool);
  assert.equal(tool.inputSchema.additionalProperties, false);
  const args = {name: 'reveal', screen: make(screen, '640x360'), reel: make('reel.mp4', '144x256'),
    x: 440, y: 48, width: 144, height: 256, accent: '#50edcd', background: '#17191c', lift: 1.2, duration: 6};
  return {root, make, tool, args, index: join(root, args.name, 'index.html')};
}

test('hyperframes_phone_reveal carries one playing reel out of a still editor and back without overwriting a composition', {skip: !ffmpeg && 'no ffmpeg'}, async t => {
  const {args, tool, index} = phoneFixture(t);
  const originals = [args.screen, args.reel].map(f => readFileSync(f));
  const saved = await tool.direct({...args, returnAt: 4.6});
  assert.deepEqual(saved.check.at, [0, 1.6, 2, 5, 5.96]);
  const html = readFileSync(index, 'utf8');
  assert.match(html, /<video id="picture"[^>]* muted/);
  assert.deepEqual(H.contractNotes(html), []);
  assert.equal(html.match(/<video\b/gi)?.length, 1);
  assert.equal(html.match(/gsap\.timeline\s*\(/g)?.length, 1);
  assert.match(html, /gsap\.timeline\s*\(\s*\{[^}]*paused\s*:\s*true/);
  assert.ok(!html.includes(args.screen) && !html.includes(args.reel));
  await assert.rejects(tool.direct({...args, accent: '#ff0000'}));
  assert.equal(readFileSync(index, 'utf8'), html);
  assert.deepEqual([args.screen, args.reel].map(f => readFileSync(f)), originals);
});

test('hyperframes_phone_reveal accepts a screen recording and can finish on the phone', {skip: !ffmpeg && 'no ffmpeg'}, async t => {
  const {args, tool, index} = phoneFixture(t, 'editor.mp4');
  const reel = join(dirname(args.reel), 'voice.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-i', args.reel, '-f', 'lavfi', '-i', 'sine=duration=6', '-c:v', 'copy', '-c:a', 'aac', reel]);
  await tool.direct({...args, reel});
  const html = readFileSync(index, 'utf8');
  assert.match(html, /<video id="editor"[^>]* muted/);
  assert.match(html, /<video id="picture"[^>]* data-has-audio="true"/);
  assert.deepEqual(H.contractNotes(html), []);
  assert.equal(html.match(/<video\b/gi)?.length, 2);
});

test('hyperframes_phone_reveal rejects outside files, bad geometry, injected styles and impossible timing before writing', {skip: !ffmpeg && 'no ffmpeg'}, async t => {
  const {args, tool, make, root} = phoneFixture(t);
  const outside = folder(t), screen = join(outside, 'editor.png'), reel = join(outside, 'reel.mp4');
  copyFileSync(args.screen, screen); copyFileSync(args.reel, reel);
  for (const bad of [
    {screen}, {reel}, {reel: make('wide.mp4', '256x144')}, {reel: make('wrong.mp4', '144x192')},
    {reel: make('short.mp4', '144x256', 2)}, {screen: make('brief.mp4', '640x360', 2)},
    {x: -1}, {x: 540}, {y: 150}, {height: 0}, {accent: '#112233;display:none'}, {background: 'red</style>'},
    {duration: 1.9}, {duration: 121}, {lift: -1}, {lift: 5.6}, {returnAt: 2.2}, {returnAt: 5.5}
  ]) {
    await assert.rejects(tool.direct({...args, ...bad}), JSON.stringify(bad));
    assert.ok(!existsSync(join(root, args.name)), 'no partial composition for ' + JSON.stringify(bad));
  }
});

test('the agent tools: guide, compose, check with stills and render, with closed schemas', async t => {
  const root = folder(t), {bin} = fakeCli(root), saved = process.env.HYPERFRAMES_BIN;
  process.env.HYPERFRAMES_BIN = bin; t.after(() => { if (saved == null) delete process.env.HYPERFRAMES_BIN; else process.env.HYPERFRAMES_BIN = saved; });
  const [guide, write, look, make, add] = tools({root: () => join(root, 'hf')});
  assert.deepEqual([guide, write, look, make, add].map(x => x.name), ['hyperframes_guide', 'hyperframes_compose', 'hyperframes_check', 'hyperframes_render', 'hyperframes_add']);
  for (const x of [guide, write, look, make, add]) assert.equal(x.inputSchema.additionalProperties, false);
  assert.deepEqual(add.inputSchema.required, ['name', 'block']);
  const g = await guide.direct({topic: 'gsap'});
  assert.deepEqual([g.engine.installed, g.engine.pinned, g.topic.text], [true, H.PIN.version, 'docs for gsap']);
  assert.ok(g.contract.length && g.skeleton.includes('window.__timelines') && g.credit.includes('hyperframes:<name>') && g.skills.includes('heygen-com/hyperframes'));
  assert.match(g.renders, /Modal/);
  const w = await write.direct({name: 'hook', html: page()});
  assert.match(w.next, /hyperframes_check/);
  const c = await look.direct({name: 'hook', at: [1]});
  assert.equal(c.stills.files.length, 1);
  const r = await make.direct({name: 'hook', where: 'local'});
  assert.match(r.next, /add_broll[\s\S]*hyperframes:hook/);
  const o = await make.direct({name: 'hook', format: 'webm', where: 'local'});
  assert.match(o.next, /see-through overlay/);
  await assert.rejects(make.direct({name: 'hook', track: 'no-such-track-here'}), /motion_new_track/);
  assert.deepEqual((await guide.direct({})).compositions, ['hook']);
});

test('the effect library offers the engine three ways, each optional guidance with the credit', () => {
  const ids = effectsIndex({q: 'hyperframes-engine:'}).items.map(i => i.id);
  assert.deepEqual(ids, ['hyperframes-engine:scene', 'hyperframes-engine:overlay', 'hyperframes-engine:layer']);
  for (const id of ids) assert.match(effectDetail(id).how, /hyperframes_guide[\s\S]*hyperframes_compose[\s\S]*hyperframes_check[\s\S]*hyperframes_render[\s\S]*hyperframes:<composition-name>/);
  assert.match(effectDetail('hyperframes-engine:layer').how, /build_scene/);
  const text = read('skills/aigent-studio/topics/hyperframes.md');
  for (const word of ['hyperframes_guide', 'hyperframes_compose', 'hyperframes_read', 'hyperframes_add', 'hyperframes_check', 'hyperframes_render', 'hyperframes:<name>', 'HyperFrames: <name>', 'npm run hyperframes:setup', 'Modal']) assert.ok(text.includes(word), word);
  assert.ok(!text.includes('\u2014'), 'no em dashes');
  assert.ok(read('skills/aigent-studio/SKILL-INDEX.md').includes('topics/hyperframes.md'));
});

const skill = 'video-ai-skills/designing-with-type/SKILL.md';
const base = {skill, source: 'transition:cut', why: 'Hold on the speaker through the question.'};
const line = {n: 1, said: 'Launch it', start: 0, end: 4};

test('a hyperframes source is a valid credit, reads as HyperFrames: <name> on the card, and a nudge asks for stills', t => {
  const place = source => author([line], null, {beats: [{...line, ...base, placements: [{kind: 'B-roll', id: 'hook.mp4', ...base, source}]}]}, editsOf);
  for (const source of ['hyperframes:hook', 'hyperframes:hook,outro']) assert.equal(place(source).beats[0].placements[0].source, source);
  for (const bad of ['hyperframes:', 'hyperframes:Bad', 'hyperframe:hook']) assert.throws(() => place(bad), /source/);
  assert.deepEqual([sourceText('hyperframes:hook,outro'), sourceKind('hyperframes:hook'), sourceKind('lucide:zap'), sourceKind('3@00:01'), sourceText('lucide:zap')],
    ['HyperFrames: hook, outro', 'Composition', 'Icon', 'Reference', 'Lucide: zap']);
  const root = folder(t), s = {job: 'demo', drafted: {at: 2}}, dir = join(root, 'jobs', s.job);
  mkdirSync(dir, {recursive: true});
  const events = eventsOf({flips: [{mode: 11, src: 'hook.mp4', start: .5, end: 1.5}], cuts: [], effects: [], cut: {}});
  const placements = [{kind: 'B-roll', id: 'hook.mp4', at: .5, ...base, source: 'hyperframes:hook', why: 'A kinetic hook card.'}];
  const plan = {...author([line], null, {skills: [skill], beats: [{...line, ...base, placements}]}, editsOf), at: 1};
  copyFileSync(new URL('../showcase/source/presenter.jpg', import.meta.url), join(root, 'frame.jpg'));
  const board = {ready: true, cards: [{...line, previews: [{at: .5, file: 'frame.jpg'}], titles: [], graphics: [], effects: [], broll: []}], changedAt: 2, events};
  record(dir, 'studio_read_skill', {id: skill}, {id: skill, text: 'Type.'});
  record(dir, 'studio_effect_index', {}, {total: 1, items: [{}]});
  record(dir, 'find_reference_recipes', {text: 'launch'}, {results: []});
  assert.ok(consultation(dir, plan).nudges.some(n => n.includes('HyperFrames composition hook')));
  record(dir, 'hyperframes_check', {name: 'hook'}, {result: {}});
  assert.ok(consultation(dir, plan).nudges.some(n => n.includes('HyperFrames composition hook')), 'a lint alone shows no stills');
  record(dir, 'hyperframes_check', {name: 'hook', at: [1]}, {result: {}, stills: {files: ['a.png']}});
  assert.ok(!consultation(dir, plan).nudges.some(n => n.includes('HyperFrames composition hook')));
  const shown = prepareBoard(root, s, board, plan, {publish: true});
  assert.equal(shown.missing, undefined, String(shown.why));
  assert.ok(readFileSync(shown.exported.markdown, 'utf8').includes('Composition · HyperFrames: hook'));
  for (const f of ['kit/studio/public/chat.html', 'kit/studio/web/static/chat.html']) {
    const ui = read(f), drawing = ui.slice(ui.indexOf('function decisionHtml'), ui.indexOf('async function drawLib'));
    const html = runInNewContext(drawing + '\ndrawBoard()', {board: shown, cmp: '', ts: String, fileUrl: String, esc: x => String(x).replaceAll('<', '&lt;'), fontsHtml: () => '', motionHtml: () => '', cardEdit: () => ''});
    assert.ok(html.includes('<dt>Composition</dt><dd>HyperFrames: hook</dd>'), f);
  }
});

test('the Modal stage, the MCP list, the setup script and the attribution are wired', () => {
  const pythonSource = file => read(file).replace(/\r\n/g, '\n');
  const stages = pythonSource('kit/cloud/modal_stages.py'), client = pythonSource('kit/cloud/modal_client.py');
  // H6: Node from nodejs.org with its SHA-256 checked, the CLI from the lock with no install scripts, nothing piped into a shell
  const engine = pythonSource('kit/cloud/modal_hyperframes.py');
  assert.match(engine, /NODE = "v22\.19\.0", "[a-f0-9]{64}"[\s\S]*sha256sum -c -[\s\S]*hyperframes\/lock\/package-lock\.json[\s\S]*npm ci --ignore-scripts[\s\S]*browser ensure[\s\S]*hyperframes_task\.py/);
  for (const py of [engine, stages]) assert.ok(!/\| *(?:ba)?sh\b/.test(py), 'no script piped into a shell');
  // H4, H5, H7: the page renders in a Sandbox made from the engine's own image: no network, no volumes, no secrets, a time limit, CPU and
  // memory set; argv only, the options as a file; the output's size checked before it is read; terminated in finally (Titus S1 to S5)
  const fn = engine.slice(engine.indexOf('@app.function'));
  assert.match(fn, /^@app\.function\(image=image, cpu=1, memory=3072, timeout=1900, scaledown_window=10, max_containers=2\)\ndef engine\(archive, opts\):/);
  assert.match(fn, /modal\.Sandbox\.create\(app=app, image=modal\.Image\.from_id\(os\.environ\["MODAL_IMAGE_ID"\]\), block_network=True, timeout=1800, cpu=4, memory=8192\)/);
  assert.ok(!/volume|secret/i.test(fn.replace(/no volumes, no secrets/, '')), 'no volume or secret anywhere in the engine');
  assert.match(fn, /write_bytes\(json\.dumps\(opts\)\.encode\("utf-8"\), "\/work\/opts\.json"\)[\s\S]*box\.exec\("python", "\/studio\/kit\/cloud\/stage_task\.py", "hyperframes", "\/work\/project\.tar\.gz", "\/work\/out", "@\/work\/opts\.json"\)/);
  assert.match(engine, /add_local_file\(kit \/ "cloud\/stage_task\.py", "\/studio\/kit\/cloud\/stage_task\.py", copy=True\)[\s\S]*hyperframes_task\.py", copy=True\)/, 'the task scripts are in the image the Sandbox is made from');
  assert.match(fn, /stat\("\/work\/out"\)\.size > OUTPUT[\s\S]*read_bytes\("\/work\/out"\)\n    finally:\n        box\.terminate\(\)/);
  assert.match(stages, /@app\.function\(image=base, volumes=\{"\/data": volume\}, timeout=1900, max_containers=2\).*\ndef hyperframes\(stage, digest, opts, job\):\n    _check_job\(digest, job\)[\s\S]*aigent-studio-stages\(\?:-\[a-z0-9-\]\+\)\?-hyperframes", name := opts\.pop\("engine", NAME \+ "-hyperframes"\)\): raise ValueError[\s\S]*from_name\(name, "engine"\)\.remote\(Path\("\/data\/" \+ digest\)\.read_bytes\(\), opts\)/);
  assert.match(client, /if stage == "hyperframes":\n        opts\["engine"\] = app \+ "-hyperframes"/, 'the client names the engine app');
  assert.match(read('kit/cloud/setup.mjs'), /\['\.\/modal_stages\.py', '\.\/modal_hyperframes\.py'\]/, 'cloud:setup deploys both');
  const lock = JSON.parse(read('kit/hyperframes/lock/package-lock.json')), deps = JSON.parse(read('kit/hyperframes/lock/package.json')).dependencies;
  assert.deepEqual([deps.hyperframes, lock.packages['node_modules/hyperframes'].version], [H.PIN.version, H.PIN.version], 'the lock is the pin');
  assert.deepEqual(Object.entries(lock.packages).filter(([k, v]) => k && !v.integrity).map(([k]) => k), [], 'every package has its integrity hash');
  assert.match(read('kit/hyperframes/setup.mjs'), /'ci', '--ignore-scripts'/);
  assert.match(read('kit/mcp.mjs'), /\|find_reference_recipes\|hyperframes_check\)\/\.test\(t\.name\)/, 'its stills are recorded (H8)');
  assert.match(client, /"brandmark", "hyperframes", "motion"/);
  assert.ok(!/names = \[[^\]]*"hyperframes"/.test(client), 'the setup probe does not ask for it, so an older deploy still checks out');
  assert.match(read('kit/cloud/stage_task.py'), /stage == "hyperframes"[\s\S]*hyperframes_task/);
  assert.ok(read('kit/smoke-mcp.mjs').includes('hyperframes_guide hyperframes_compose hyperframes_check hyperframes_render'));
  assert.equal(JSON.parse(read('package.json')).scripts['hyperframes:setup'], 'node kit/hyperframes/setup.mjs');
  assert.ok(!JSON.parse(read('package.json')).dependencies?.hyperframes, 'installed on demand, not for everyone');
  assert.match(read('.gitignore'), /^kit\/hyperframes\/runtime\/$/m);
  assert.match(read('kit/hyperframes/LICENSE-hyperframes.txt'), /Apache License[\s\S]*Copyright 2026 HeyGen, Inc\./);
  assert.match(read('NOTICE'), /HyperFrames[\s\S]*Apache-2\.0[\s\S]*HeyGen/);
  assert.match(read('THIRD_PARTY.md'), /HyperFrames[\s\S]*heygen-com\/hyperframes[\s\S]*Apache-2\.0/);
  const modules = JSON.parse(read('kit/modules.json'));
  for (const f of ['index.cjs', 'engine.mjs', 'tools.mjs', 'setup.mjs']) assert.ok(JSON.stringify(modules).includes('kit/hyperframes/' + f), f);
});

const engine = H.status();
test('the real engine lints and renders a one-second composition', {skip: !engine.installed && 'HyperFrames is not installed (npm run hyperframes:setup)'}, async t => {
  const root = folder(t);
  compose(root, {name: 'real', html: page().replace('data-duration="4" data-width', 'data-duration="1" data-width').replace(/data-duration="4">Hi/, 'data-duration="1">Hi')});
  assert.equal((await check(root, 'real')).errorCount, 0);
  const done = await render(root, 'real', {quality: 'draft', fps: 10}, {where: 'local'});
  assert.ok(readFileSync(done.file).length > 1000);
  if (ffmpeg) assert.ok(done.seconds > 0.5 && done.seconds < 1.5, String(done.seconds));
});
