// A cloud deployed before a fix runs the old code: take 2 (12-12) had its effects base drawn on a Modal app deployed that morning, so a face
// the local render kept whole was pushed out of the frame again. Modal's assembly stages now answer with the digest of the kit they run, and
// Studio uses their result only when it is its own kit (kit/cloud/stages.mjs staleOf); else the stage runs here and says why.
// The real kit/cloud/modal_client.py runs here against a stand-in `modal` package, so nothing reaches Modal.
// Run: node --test test/cloud-stale-kit.test.mjs   (needs Python 3)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), S = await import('../kit/cloud/stages.mjs');
const PY = [process.env.PYTHON, 'python3', 'python'].find(p => p && spawnSync(p, ['-c', 'import sys; assert sys.version_info >= (3, 11)'], { stdio: 'ignore' }).status === 0);
const work = mkdtempSync(join(tmpdir(), 'stale-kit-')), A = 'a'.repeat(64), B = 'b'.repeat(64);
test.after(() => rmSync(work, { recursive: true, force: true }));

test('the answer names the kit; one that is not this Studio\'s is refused, saying both', () => {
  assert.equal(S.kitOf('stage captions\n3f0c box kit ' + A + '\n'), A); assert.equal(S.kitOf('3f0c box\n'), null);
  assert.equal(S.staleOf('base', A, 'box kit ' + A), null, 'the same kit: used');
  assert.match(S.staleOf('base', A, 'box kit ' + B), /^The Studio cloud runs older code \(bbbbbbbbbbbb; this Studio is aaaaaaaaaaaa\), so the base was made on this computer\. Set the cloud up again in Setup/);
  assert.match(S.staleOf('base', A, 'box'), /\(deployed before Studio checked; this Studio is aaaaaaaaaaaa\)/, 'an app from before the check answers no kit');
  assert.equal(S.staleOf('base', '', 'box'), null, 'no kit of its own to compare (no git): as before');
});

const pack = root => spawnSync(PY, ['-c', 'import sys, tempfile, pathlib; sys.path.insert(0, sys.argv[1]); from runtime import pack; print(pack(pathlib.Path(sys.argv[2]), tempfile.mkdtemp())[1])', join(ROOT, 'kit', 'cloud'), root], { encoding: 'utf8' }).stdout.trim();
test('the kit digest is of the files, the same on every pack', { skip: !PY && 'no Python 3.11 here' }, () => {
  const a = pack(ROOT); assert.match(a, /^[a-f0-9]{64}$/); assert.equal(pack(ROOT), a);
});

test('a Windows clone (CRLF) and an LF clone of one kit give one digest; a one-character change gives another', { skip: !PY && 'no Python 3.11 here' }, () => {
  const clone = (name, text) => { const r = join(work, name); mkdirSync(join(r, 'kit'), { recursive: true }); writeFileSync(join(r, 'kit', 'a.cjs'), text); writeFileSync(join(r, 'kit', 'b.json'), '{"x": 1}\n');
    for (const a of [['init', '-q'], ['-c', 'core.autocrlf=false', '-c', 'core.safecrlf=false', 'add', 'kit']]) assert.equal(spawnSync('git', a, { cwd: r }).status, 0); return pack(r); };
  const crlf = clone('crlf', 'one\r\ntwo\r\n'), lf = clone('lf', 'one\ntwo\n'), other = clone('other', 'one\ntwo!\n');
  assert.match(crlf, /^[a-f0-9]{64}$/); assert.equal(crlf, lf, 'the same kit with other line ends'); assert.notEqual(other, lf, 'one character changed');
});

test('a stage on the cloud: used when it ran this kit, made here when it did not, and said in the log', { skip: !PY && 'no Python 3.11 here' }, async () => {
  // a stand-in `modal`: the app answers FAKE_BOX and hands back "made on the cloud"
  mkdirSync(join(work, 'fake', 'modal'), { recursive: true });
  writeFileSync(join(work, 'fake', 'modal', '__init__.py'), [
    'import os', 'class exception:', '    class NotFoundError(Exception): pass', 'def is_local(): return True',
    'class Function:', '    @classmethod', '    def from_name(c, app, name): return c()', '    def hydrate(self): return self', '    def remote(self, *a): return os.environ["FAKE_BOX"]',
    'class _Vol:', '    def listdir(self, p): return [p]', '    def read_file(self, job): yield b"made on the cloud"', '    def remove_file(self, job): pass',
    'class Volume:', '    @staticmethod', '    def from_name(n): return _Vol()', ''].join('\n'));
  const src = join(work, 'input'); writeFileSync(src, 'the packed job');
  // kit/check.mjs sets STUDIO_TEST, which makes modal_client.py exit before `import modal`; this run lets it through to the stand-in only
  const env = box => ({ ...process.env, STUDIO_TEST: '1', STUDIO_TEST_CLOUD: '1', STUDIO_CLOUD: 'modal', MODAL_TOKEN_ID: 'x', MODAL_TOKEN_SECRET: 'y', STUDIO_CLOUD_PYTHON: PY, PYTHONPATH: [join(work, 'fake'), process.env.PYTHONPATH].filter(Boolean).join(delimiter), FAKE_BOX: box });
  const warn = console.warn, said = []; console.warn = m => said.push(m);
  try {
    const run = async (box, n) => { const dst = join(work, 'out' + n); return [await S.attempt('base', src, dst, { kit: A }, env(box)), existsSync(dst) ? readFileSync(dst, 'utf8') : null, S.staleKit]; };
    assert.deepEqual(await run('box kit ' + A, 1), [true, 'made on the cloud', null], 'its own kit: the cloud\'s result is used');
    const [ok, file, why] = await run('box', 2);
    assert.deepEqual([ok, file], [false, null], 'an app deployed before the check: its result is not used'); assert.match(why, /deployed before Studio checked/);
    assert.deepEqual((await run('box kit ' + B, 3)).slice(0, 2), [false, null], 'another kit: not used');
    // a step the cloud did not finish says which one, in words: "the base result" was read as the cut-out of the person (night test, 12-16)
    assert.equal(await S.attempt('base', join(work, 'not-there'), join(work, 'out4'), { kit: A }, env('box kit ' + A)), false); assert.match(said.at(-1), /^Modal did not finish this step: the cut picture with its color grade\. Studio does it on this computer\.$/);
    assert.equal(said.filter(m => /^The Studio cloud runs older code/.test(m)).length, 2, 'and the log says so each time: ' + JSON.stringify(said));
  } finally { console.warn = warn; }
});

test('the base assembly sends its kit and writes the refusal into the job\'s notes', () => {
  const src = readFileSync(join(ROOT, 'kit', 'cloud', 'assembly.mjs'), 'utf8');
  assert.match(src, /attempt\(stage, input, result, \{ kit \}, env\)/); assert.match(src, /NOTES\.log\(job, \{ kind: 'render', text: staleKit \}\)/);
  // with no digest of its own it never uses the cloud unchecked: it says so and makes it here
  assert.match(src, /if \(!\/\^\[a-f0-9\]\{64\}\$\/\.test\(kit\)\) \{ console\.warn\(`Studio could not read its own kit to check the cloud against, so the \$\{stage\} is made on this computer\.`\); return false; \}/);
  assert.match(readFileSync(join(ROOT, 'kit', 'cloud', 'modal_stages.py'), 'utf8'), /return BOX \+ \(" kit " \+ os\.environ\["STUDIO_KIT_DIGEST"\] if stage in \{"base","sound","picture","preview"\}/);
});
