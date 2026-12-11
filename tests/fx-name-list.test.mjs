// The running list of effect names (effects/fx_runner.py name_list, the job's name-list.json).
// Through the runner on a synthetic frame (needs Python with numpy, OpenCV and Pillow: effects/.venv here; without them
// it says so and skips): the caller's exact path and no folder climb; a wrong file is named in one note and the pass
// goes on without the list; a panel past an edge is clipped, never wrapped; rows that start together land together;
// an effect with no frame on screen gets no row; the widest name sets the size and one that still does not fit is cut
// short; nothing before the first row; gone under a "hide" effect; the lit row as solid as the card.
// In Node (CI runs it): the preview signature and the quick preview's effects clip key change with the file.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const venv = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const PY = process.env.PYTHON || (existsSync(venv) ? venv : process.platform === 'win32' ? 'python' : 'python3');
const env = { ...process.env, PYTHONUTF8: '1' };

test('the preview signature and the effects clip key change with name-list.json; no file keeps the old signature', async t => {
  const { sigOf } = await import('../kit/studio/board-preview.mjs');
  const job = mkdtempSync(join(tmpdir(), 'names-sig-')), build = join(job, 'build'), f = join(job, 'name-list.json'); mkdirSync(build);
  t.after(() => rmSync(job, { recursive: true, force: true }));
  writeFileSync(join(build, 'cut.json'), '{"segs":[]}');
  const none = sigOf(build);
  writeFileSync(f, '{"names":{"glitch":"GLITCH"}}'); const one = sigOf(build);
  writeFileSync(f, '{"names":{"glitch":"GLITCH!"}}'); const edited = sigOf(build);
  rmSync(f); const gone = sigOf(build);
  assert.equal(new Set([none, one, edited]).size, 3, 'adding and editing the file are edits');
  assert.equal(gone, none, 'removing it is too, back to the signature with no file');
  const qr = readFileSync(join(ROOT, 'kit', 'studio', 'quick-render.mjs'), 'utf8');
  assert.match(qr, /once\('fx-' \+ key\(basename\(picture0\), fx, SIZE, \.\.\.namesOf\(build\)\)/, 'the effects clip key carries the file');
  assert.match(qr, /'--names', join\(dirname\(build\), 'name-list\.json'\)/, 'the quick preview passes the job\'s file');
});

test('kit/fx.cjs: the cut-out cache is the input clip\'s folder whatever the order, and the runner gets --names beside the plan', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'fx-args-')), rec = join(dir, 'rec.cjs'), log = join(dir, 'calls.jsonl'), clips = join(dir, 'clips'), plans = join(dir, 'plans');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(clips); mkdirSync(plans); writeFileSync(join(clips, 'in.mp4'), ''); writeFileSync(join(plans, 'fx.json'), JSON.stringify({ effects: [{ fx: 'slow-push', start: 0.5, end: 2 }] }));
  // node stands in for the effects Python: when it is asked to run fx_runner.py it writes down what it got and stops
  writeFileSync(rec, `if (/fx_runner\\.py$/.test(process.argv[1] || '')) { require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify({ args: process.argv.slice(2), cache: process.env.FX_MATTE_CACHE }) + '\\n'); process.exit(0); }`);
  for (const still of [[], ['--still', '1']]) {
    const r = spawnSync(process.execPath, [join(ROOT, 'kit', 'fx.cjs'), join(clips, 'in.mp4'), '--plan', join(plans, 'fx.json'), '--mask', 'birefnet', '--out', join(dir, 'out.mp4'), ...still], { encoding: 'utf8', env: { ...process.env, FX_PYTHON: process.execPath, NODE_OPTIONS: '--require ' + JSON.stringify(rec).slice(1, -1) } });
    assert.equal(r.status, 0, r.stderr);
  }
  const calls = readFileSync(log, 'utf8').trim().split('\n').map(l => JSON.parse(l));
  assert.equal(calls.length, 2);
  for (const c of calls) {
    assert.equal(c.cache, clips, 'the cut-out cache is the input clip\'s folder');
    assert.equal(c.args[c.args.indexOf('--names') + 1], join(plans, 'name-list.json'));
  }
});

const PROBE = `
import contextlib, io, json, os, shutil, sys, tempfile
sys.dont_write_bytecode = True; sys.path.insert(0, sys.argv[1])
import numpy as np, fx_runner
g = fx_runner.load({'effects': []}); load, draw = g['_name_list_load'], g['_name_list_draw']
class F:   # a plan entry as the effects pass sees it
    def __init__(s, name, start, end): s.name, s.start, s.end = name, start, end
fxs = [F('glitch', 5.0, 6.0), F('zoom-punch', 1.0, 2.0), F('led-sign', 3.0, 4.0)]
root = tempfile.mkdtemp(); plan = os.path.join(root, 'build', 'fx', 'fx.json'); os.makedirs(os.path.dirname(plan))
def put(path, cfg):
    with open(path, 'w', encoding='utf-8') as fh: fh.write(cfg if isinstance(cfg, str) else json.dumps(cfg))
def quiet(*a):
    o = io.StringIO()
    with contextlib.redirect_stdout(o): r = load(*a)
    return r, o.getvalue().strip()
GOOD = {'names': {'zoom-punch': 'ZOOM PUNCH', 'glitch': 'GLITCH'}, 'hide': 'led-sign'}
out = {}
put(os.path.join(root, 'name-list.json'), GOOD)   # two folders above the plan: never searched
out['climb'] = quiet(None, plan, fxs, 300, 30)[0]
side = os.path.join(os.path.dirname(plan), 'name-list.json'); put(side, GOOD)
out['sibling'] = quiet(None, plan, fxs, 300, 30)[0]['rows']
named = os.path.join(root, 'job-names.json'); put(named, {'names': {'glitch': 'ONLY GLITCH'}})
out['named'] = quiet(named, plan, fxs, 300, 30)[0]['rows']
out['none'] = quiet('', plan, fxs, 300, 30)[0]
out['missing'] = quiet(os.path.join(root, 'nope.json'), plan, fxs, 300, 30)[0]
out['bad'] = {}
for k, cfg in [('json', '{"names": {'), ('rows', {**GOOD, 'rows': 'eleven'}), ('x', {**GOOD, 'x': 'left'}), ('y', {**GOOD, 'y': None}), ('names', {'names': ['GLITCH']}), ('hide', {**GOOD, 'hide': 3})]:
    put(named, cfg); r, note = quiet(named, plan, fxs, 300, 30); out['bad'][k] = [r, note]
# an effect planned past the end (8 s at 30 fps) gets no row
put(named, GOOD); out['played'] = quiet(named, plan, [F('zoom-punch', 1.0, 2.0), F('glitch', 9.0, 10.0)], 240, 30)[0]['rows']
def frame(nl, bg, t, act=()):
    c = g['Ctx'](); c.W, c.H = 1080, 1920; c.img = np.full((1920, 1080, 3), bg, np.float32); draw(c, t, list(act), nl); return c.img
nl = quiet(named, plan, fxs, 300, 30)[0]
out['before'] = float(np.abs(frame(nl, 0.5, 0.5) - 0.5).max())
out['shown'] = float(np.abs(frame(nl, 0.5, 1.5) - 0.5).max())
out['hidden'] = float(np.abs(frame(nl, 0.5, 3.5, [fxs[2]]) - 0.5).max())
x0, y0 = int(1080 * 0.022), int(1920 * 0.245)
see = lambda b, w, x, y: float(np.abs(w[y, x] - b[y, x]).max())   # how much of the frame shows through
b, w = frame(nl, 0.0, 1.5), frame(nl, 1.0, 1.5); out['lit'], out['card'] = see(b, w, x0 + 327, y0 + 78), see(b, w, x0 + 170, y0 + 8)
# past or before an edge: drawn clipped or not at all, never wrapped
edge = {}
for k, xy in [('right', {'x': 1.01}), ('left', {'x': -0.5}), ('top', {'y': -0.5}), ('part', {'x': -0.1})]:
    put(named, {**GOOD, **xy}); e = quiet(named, plan, fxs, 300, 30)[0]; d = np.abs(frame(e, 0.5, 1.5) - 0.5).max(axis=2)
    cols = np.nonzero(d.max(axis=0) > 0)[0]; edge[k] = [int(cols.min()), int(cols.max())] if len(cols) else None
out['edge'] = edge
# two rows on the same start land together: just after it, nothing yet where the first row goes
put(named, {'names': {'zoom-punch': 'ZOOM PUNCH', 'glitch': 'GLITCH'}}); tie = quiet(named, plan, [F('zoom-punch', 1.0, 2.0), F('glitch', 1.0, 2.0)], 300, 30)[0]
b, w = frame(tie, 0.0, 1.001), frame(tie, 1.0, 1.001); out['tie'] = [len(tie['rows']), see(b, w, x0 + 170, y0 + 78)]
# widths are measured: many narrow letters against fewer wide ones, and one too wide even at the smallest size
put(named, {'names': {'zoom-punch': 'I' * 16, 'glitch': 'W' * 12, 'led-sign': 'W' * 60}}); wide = quiet(named, plan, fxs, 300, 30)[0]
b, w = frame(wide, 0.0, 5.5), frame(wide, 1.0, 5.5)
pad = [see(b, w, x0 + x, y0 + 56 + j * 48 + 22) for j in range(3) for x in range(326, 336)]
out['pad'] = [max(pad), see(b, w, x0 + 330, y0 + 8)]
# the size the rows are drawn at fits the widest name by measure (16 narrow letters against 12 wide ones, no cut needed)
sizes, real = [], g['font']; g2 = {**g, 'font': lambda name, s: (sizes.append(s) if name == 'anton' else None, real(name, s))[1]}; load2, draw2 = fx_runner.name_list(g2)
put(named, {'names': {'zoom-punch': 'I' * 16, 'glitch': 'W' * 12}}); nl2 = load2(named, plan, fxs, 300, 30)
c = g['Ctx'](); c.W, c.H = 1080, 1920; c.img = np.zeros((1920, 1080, 3), np.float32); draw2(c, 5.5, [], nl2)
out['wfit'] = [real('anton', sizes[-1]).getlength('W' * 12), 340 - 84]
# rows asks for more than the frame holds: the card is never taller than the frame
hs, rr = [], g['rrect']; load3, draw3 = fx_runner.name_list({**g, 'rrect': lambda w, h, *r: (hs.append(h), rr(w, h, *r))[1]})
put(named, {**GOOD, 'rows': 10000}); c = g['Ctx'](); c.W, c.H = 1080, 1920; c.img = np.zeros((1920, 1080, 3), np.float32); draw3(c, 1.5, [], load3(named, plan, fxs, 300, 30)); out['tall'] = max(hs)
shutil.rmtree(root)
print(json.dumps(out))
`;

if (spawnSync(PY, ['-c', 'import numpy, cv2, PIL'], { env }).status !== 0) console.log(`skipped the name list drawings: ${PY} has no numpy, OpenCV or Pillow`);
else {
  const r = spawnSync(PY, ['-c', PROBE, join(ROOT, 'effects')], { encoding: 'utf8', env, timeout: 120000 });
  const out = r.status === 0 ? JSON.parse(r.stdout.trim().split('\n').pop()) : null;

  test('the file is the one the caller names, else the one beside the plan; never one further up', () => {
    assert.ok(out, r.stderr);
    assert.equal(out.climb, null, 'a name-list.json two folders above the plan is not used');
    assert.deepEqual(out.sibling, [[1, 2, 'ZOOM PUNCH'], [5, 6, 'GLITCH']]);
    assert.deepEqual(out.named, [[5, 6, 'ONLY GLITCH']]);
    assert.equal(out.none, null); assert.equal(out.missing, null);
  });

  test('a wrong file is named in one note and the effects go on without the list', () => {
    assert.ok(out, r.stderr);
    for (const [k, field] of Object.entries({ json: 'not valid JSON', rows: '"rows"', x: '"x"', y: '"y"', names: '"names"', hide: '"hide"' })) {
      const [res, note] = out.bad[k];
      assert.equal(res, null, k); assert.equal(note.split('\n').length, 1, k); assert.ok(note.startsWith('note: ') && note.includes(field), `${k}: ${note}`);
    }
  });

  test('only effects on screen for a frame get a row; rows on the same start land together', () => {
    assert.ok(out, r.stderr);
    assert.deepEqual(out.played, [[1, 2, 'ZOOM PUNCH']]);
    assert.equal(out.tie[0], 2);
    assert.ok(out.tie[1] > 0.9, `where the first row goes, the frame still shows through just after the shared start: ${out.tie[1]}`);
  });

  test('past or before an edge the panel is clipped or not drawn, never wrapped to the other side', () => {
    assert.ok(out, r.stderr);
    assert.equal(out.edge.right, null); assert.equal(out.edge.left, null); assert.equal(out.edge.top, null);
    assert.ok(out.edge.part && out.edge.part[0] === 0 && out.edge.part[1] < 340 - 108, JSON.stringify(out.edge.part));
  });

  test('the widest name sets the size by measure; one that still does not fit is cut short inside the card', () => {
    assert.ok(out, r.stderr);
    assert.ok(Math.abs(out.pad[0] - out.pad[1]) < 0.02, `the card's right margin has no letters: ${out.pad}`);
    assert.ok(out.tall <= 1920, `rows 10000 asks for a card ${out.tall} px tall`);
    assert.ok(out.wfit[0] <= out.wfit[1], `12 wide letters at the size the rows use: ${out.wfit[0]} of ${out.wfit[1]}`);
  });

  test('nothing before the first row, the panel after it, gone under a hide effect; the lit row as solid as the card', () => {
    assert.ok(out, r.stderr);
    assert.equal(out.before, 0); assert.ok(out.shown > 0.2, String(out.shown)); assert.equal(out.hidden, 0);
    assert.ok(out.card > 0 && out.card < 0.15, String(out.card)); assert.ok(Math.abs(out.lit - out.card) < 0.02, `lit ${out.lit} card ${out.card}`);
  });
}
