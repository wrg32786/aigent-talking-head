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
import {check, cli, compose, list, pack, render, snapshot, toFrames} from '../kit/hyperframes/engine.mjs';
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

// a stand-in hyperframes CLI: logs its arguments, prints the JSON the real one prints and writes the files it would
function fakeCli(dir, {fail = false} = {}) {
  const bin = join(dir, 'hyperframes'), log = join(dir, 'calls.jsonl');
  writeFileSync(bin, `#!/usr/bin/env node
const fs = require('fs'), path = require('path'), a = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: a, telemetry: process.env.HYPERFRAMES_NO_TELEMETRY }) + '\\n');
const flag = n => { const i = a.indexOf(n); return i < 0 ? null : a[i + 1]; };
if (${fail}) { console.error('render broke'); process.exit(3); }
if (a[0] === 'lint') console.log(JSON.stringify({ ok: true, errorCount: 0, warningCount: 1, findings: [{ rule: 'x', fix: 'Fix: y' }] }));
else if (a[0] === 'check') console.log(JSON.stringify({ ok: true, issues: [] }));
else if (a[0] === 'snapshot') { const o = flag('-o'); fs.mkdirSync(o, { recursive: true }); const at = (flag('--at') || '0,1').split(','); at.forEach(t => fs.writeFileSync(path.join(o, 'at-' + t + 's.png'), 'png')); console.log(JSON.stringify({ ok: true, frames: at.length })); }
else if (a[0] === 'render') { if (!fs.existsSync(path.join(a[1], 'index.html'))) process.exit(4); fs.writeFileSync(flag('-o'), 'video:' + flag('--format')); }
else if (a[0] === 'docs') console.log('docs for ' + a[1]);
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
  assert.equal(H.findBin({PATH: dir + ':/nonexistent'})?.from ?? 'PATH', H.findBin({PATH: dir})?.from ?? 'PATH');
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
  mkdirSync(dirname(js), {recursive: true}); writeFileSync(js, '');
  assert.deepEqual(H.findBin({HYPERFRAMES_BIN: cmd}), {bin: js, from: 'HYPERFRAMES_BIN', node: true}, 'the script npm put beside the shim, run with node');
  if (process.platform === 'win32') assert.deepEqual(H.findBin({PATH: dir, PATHEXT: '.CMD'}), {bin: js, from: 'PATH', node: true}, 'the same for a shim found on PATH');
  assert.doesNotMatch(read('kit/hyperframes/engine.mjs'), /shell\s*:/, 'no engine call runs through a shell');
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
    const listed = execFileSync('tar', ['-tzf', src], {encoding: 'utf8'});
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

test('the cloud task checks the flags again, unpacks the project safely and renders with the CLI', {skip: !py && 'no Python'}, async t => {
  const root = folder(t), {bin, calls} = fakeCli(root);
  compose(root, {name: 'card', html: page()});
  const tar = await pack(join(root, 'card'), join(root, 'project.tar.gz')), dst = join(root, 'out.webm');
  const run = (opts, extra = {}) => spawnSync(py, [join(ROOT, 'kit/cloud/stage_task.py'), 'hyperframes', tar, dst, JSON.stringify(opts)],
    {encoding: 'utf8', env: {...process.env, HYPERFRAMES_BIN: bin, ...extra}});
  const ok = run({format: 'webm', args: ['--format', 'webm', '--fps', '30', '--quality', 'draft']});
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(readFileSync(dst, 'utf8'), 'video:webm');
  const args = calls().at(-1).args;
  assert.deepEqual(args.filter(a => a === '--format').length, 1);
  assert.ok(args.includes('--workers') && args.includes('--quiet'));
  for (const bad of [{format: 'avi'}, {format: 'mp4', args: ['--evil', '1']}, {format: 'mp4', args: ['--fps', '500']}, {format: 'mp4', args: ['--format', 'mov']}, {format: 'mp4', args: ['--quality']}])
    assert.notEqual(run(bad).status, 0, JSON.stringify(bad));
});

test('a see-through render becomes the numbered frames and meta a motion-track layer reads', {skip: !ffmpeg && 'no ffmpeg'}, async t => {
  const root = folder(t), video = join(root, 'o.mov');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=red@0.5:s=64x96:r=10:d=0.5,format=rgba', '-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', video]);
  const meta = await toFrames(video, join(root, 'frames', 'card'));
  assert.deepEqual([meta.by, meta.count, meta.fps, meta.w, meta.h], ['hyperframes', 5, 10, 64, 96]);
  assert.deepEqual(readdirSync(join(root, 'frames', 'card')).sort().slice(0, 2), ['0001.png', '0002.png']);
  assert.deepEqual(JSON.parse(readFileSync(join(root, 'frames', 'card', 'meta.json'), 'utf8')).count, 5);
});

test('the agent tools: guide, compose, check with stills and render, with closed schemas', async t => {
  const root = folder(t), {bin} = fakeCli(root), saved = process.env.HYPERFRAMES_BIN;
  process.env.HYPERFRAMES_BIN = bin; t.after(() => { if (saved == null) delete process.env.HYPERFRAMES_BIN; else process.env.HYPERFRAMES_BIN = saved; });
  const [guide, write, look, make] = tools({root: () => join(root, 'hf')});
  assert.deepEqual([guide, write, look, make].map(x => x.name), ['hyperframes_guide', 'hyperframes_compose', 'hyperframes_check', 'hyperframes_render']);
  for (const x of [guide, write, look, make]) assert.equal(x.inputSchema.additionalProperties, false);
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
  for (const word of ['hyperframes_guide', 'hyperframes_compose', 'hyperframes_check', 'hyperframes_render', 'hyperframes:<name>', 'HyperFrames: <name>', 'npm run hyperframes:setup', 'Modal']) assert.ok(text.includes(word), word);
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
  const stages = read('kit/cloud/modal_stages.py'), client = read('kit/cloud/modal_client.py');
  assert.match(stages, /hyperframes_image = \(base\.apt_install[\s\S]*hyperframes@" \+ json\.loads\(\(kit \/ "hyperframes\/pin\.json"[\s\S]*browser ensure[\s\S]*hyperframes_task\.py/);
  assert.match(stages, /@app\.function\(image=hyperframes_image, \*\*resources\)\ndef hyperframes\(stage, digest, opts, job\):/);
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
