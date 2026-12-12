// kit/commit-hygiene.mjs: the commits a pull request adds carry no Claude session line, private path, board row id or
// name from COMMIT_HYGIENE_NAMES (stand-in names here); older history is not read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findings } from '../kit/commit-hygiene.mjs';

const SCRIPT = fileURLToPath(new URL('../kit/commit-hygiene.mjs', import.meta.url));
const one = message => findings([{ commit: 'c', subject: message.split('\n')[0], message }], 'Alpha, Beta Gamma').map(f => f.rule);

test('each rule finds its line and a plain message passes', () => {
  assert.deepEqual(one('Person mask: a video quality\n\nSAM 2.1 tracks the person; measured on a 30 s take.'), []);
  assert.deepEqual(one('Fix\n\nClaude-Session: https://claude.ai/code/session_01abc'), ['a Claude session line or link']);
  assert.deepEqual(one('Fix the flicker (Alpha, PR 228 review)'), ['a name kept out of the public history']);
  assert.deepEqual(one("Port beta gamma's flicker.py"), ['a name kept out of the public history']);
  assert.deepEqual(findings([{ commit: 'c', subject: 's', message: 'Alpha said so' }], ''), [], 'no names given, no name rule');
  assert.deepEqual(one('Use the script in C:/dev/some-vault/handoff'), ['a private path']);
  // each branch of a rule on its own, so removing one goes red
  assert.deepEqual(one('Fix\n\nClaude-Session: see the session'), ['a Claude session line or link'], 'the session line without its link');
  assert.deepEqual(one('Open https://claude.ai/code/session_01abc'), ['a Claude session line or link'], 'the link without the line');
  for (const p of ['Built in C:/dev/studio', 'Read D:\\Users\\sam\\notes', 'Ran /c/dev/studio/x', 'Saved to /Users/sam/x', 'Memory at ~/.claude/x', 'See vault/memory/x'])
    assert.deepEqual(one(p), ['a private path'], p);
  for (const n of ['Alpha2 said so', 'Fix for alpha_x', 'Beta Gamma reviewed'])
    assert.deepEqual(one(n), ['a name kept out of the public history'], n);
  assert.deepEqual(one('Follow-up for row 8915673e'), ['a board row id']);
  assert.deepEqual(one('Merge 6d551811 into the branch'), [], 'a commit hash is not a row id');
  assert.deepEqual(one('Alphabet and betamax are other words'), [], 'whole words only');
});

test('only the commits in the range are read, and the exit code says whether they are clean', t => {
  const dir = mkdtempSync(join(tmpdir(), 'hygiene-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...a], { cwd: dir, encoding: 'utf8' });
  const commit = msg => { writeFileSync(join(dir, 'f.txt'), msg); git('add', 'f.txt'); git('commit', '-q', '-m', msg); return git('rev-parse', 'HEAD').trim(); };
  git('init', '-q');
  const old = commit('Old work, Claude-Session: https://claude.ai/code/session_old, from before the check');
  commit('Clean change');
  const clean = spawnSync(process.execPath, [SCRIPT, old + '..HEAD'], { cwd: dir, encoding: 'utf8' });
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  assert.match(clean.stdout, /commit messages clean \(1 commit/);
  commit('Another change\n\nClaude-Session: https://claude.ai/code/session_01xyz');
  const bad = spawnSync(process.execPath, [SCRIPT, old + '..HEAD'], { cwd: dir, encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /"Another change": a Claude session line or link: Claude-Session:/);
  assert.doesNotMatch(bad.stdout, /Old work/, 'history before the range is not read');
  for (const r of ['HEAD; rm -rf /', '--output=x..HEAD', 'HEAD..-p']) assert.equal(spawnSync(process.execPath, [SCRIPT, r], { cwd: dir, encoding: 'utf8' }).status, 1, r + ' is refused');
  assert.equal(spawnSync(process.execPath, [SCRIPT, 'HEAD~1..HEAD'], { cwd: dir, encoding: 'utf8' }).status, 1, 'HEAD~1..HEAD reads the last commit');
});
