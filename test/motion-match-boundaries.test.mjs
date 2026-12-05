// The module-boundaries rule for kit/motion-match: small single-purpose modules behind one door, nothing added to the big files,
// no style decided here, Windows-safe, and the reanimate MIT notice kept. Run: node --test test/motion-match-boundaries.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), MM = join(ROOT, 'kit', 'motion-match'), BUDGET = 400;
const code = readdirSync(MM).filter(f => f.endsWith('.mjs')), text = f => readFileSync(join(MM, f), 'utf8');
const BIG = ['kit/studio/server.mjs', 'kit/reel.cjs', 'kit/studio/core.mjs', 'kit/smoke.mjs'];
const walk = (d, out = []) => { for (const n of readdirSync(d)) { if (n === 'node_modules' || n === '.git' || n === '.venv' || n === 'jobs') continue; const p = join(d, n), s = statSync(p); if (s.isDirectory()) walk(p, out); else out.push(p); } return out; };

test('every module is under the size budget, and the folder has the modules it should', () => {
  for (const f of code) assert.ok(text(f).split('\n').length <= BUDGET, `${f} is over ${BUDGET} lines: split it, do not grow it`);
  for (const f of ['frames', 'compare', 'easing', 'sheets', 'png', 'timeline', 'judge-rows', 'index', 'cli']) assert.ok(code.includes(f + '.mjs'), `${f}.mjs is missing`);
});
test('every module says what it does and what it takes at the top of the file', () => {
  for (const f of code) { const head = text(f).split('\n').slice(0, 3).join('\n'); assert.match(head, /^\/\/ (motion-match|motion-match\/\w[\w-]*)[: ]/, `${f} must open with a comment that names the module`); }
});
test('inside, a module imports only node builtins and its own siblings; never the big files', () => {
  for (const f of code) for (const m of text(f).matchAll(/(?:from|import\()\s*['"]([^'"]+)['"]/g)) {
    const to = m[1]; assert.ok(to.startsWith('node:') || /^\.\/[\w-]+\.mjs$/.test(to), `${f} imports ${to}: only node: modules and ./sibling.mjs are allowed`);
    assert.ok(!/server\.mjs|reel\.cjs|core\.mjs|smoke\.mjs/.test(to), `${f} must not import ${to}`);
  }
});
test('outside, only index.mjs is imported (and only the judge does so); the big files got nothing', () => {
  const files = walk(join(ROOT, 'kit')).filter(f => /\.(mjs|cjs|js)$/.test(f) && !f.startsWith(MM + sep));
  for (const f of files) { const t = readFileSync(f, 'utf8'); for (const m of t.matchAll(/motion-match\/([\w.-]+)/g)) if (!/^motion-match/.test(m[1])) assert.equal(m[1], 'index.mjs', `${relative(ROOT, f)} reaches into kit/motion-match/${m[1]}: use index.mjs`); }
  for (const f of BIG) assert.ok(!readFileSync(join(ROOT, f), 'utf8').includes('motion-match'), `${f} must not mention motion-match: add to a module, not to this file`);
  const judge = readFileSync(join(ROOT, 'kit/studio/judge.mjs'), 'utf8');
  assert.equal([...judge.matchAll(/motion-match/g)].length, 1, 'judge.mjs imports motion-match once');
  assert.equal([...judge.matchAll(/\bMM\./g)].length, 1, 'judge.mjs makes one tiny call: MM.rows(...)');
  assert.match(judge, /import \* as MM from '\.\.\/motion-match\/index\.mjs';/);
});
test('the door exports the documented names', async () => {
  const I = await import('../kit/motion-match/index.mjs');
  for (const n of ['compareRegions', 'compareFiles', 'regionsFromFrames', 'fit', 'compareSeries', 'buildSheets', 'pickFrames', 'fromFrames', 'validate', 'fillRecipe', 'fillFromFiles', 'rows', 'probe', 'decodeGray', 'grabRgb', 'LIMITS']) assert.ok(n in I, `index.mjs does not export ${n}`);
  assert.equal(I.LIMITS.timing, 0.08, 'motion-faithful: 80 ms is the default');
});
test('no style is decided here: no hex colors, no fonts, no brand', () => {
  for (const f of code) { const t = text(f); assert.ok(!/#[0-9a-fA-F]{6}\b/.test(t.replace(/\/\/.*$/gm, '')), `${f} has a hex color: colors come from kit/look.cjs`); assert.ok(!/font-family|\.ttf|\.otf|brand/i.test(t.replace(/\/\/.*$/gm, '')), `${f} names a font or a brand`); }
});
test('Windows-safe: no shell strings, no shell-only tools, no hard-coded posix paths', () => {
  const bad = [/\bexecSync\s*\(/, /\bexec\s*\(/, /shell\s*:\s*true/, /\bspawnSync\(\s*['"](sh|bash)['"]/, /['"`]\/tmp\b/, /\/dev\/null/, /\|\s*(grep|head|tail|sed|awk)\b/, /\bchmod\b/, /process\.env\.HOME\b/, /\bwhich\b\s*\(/];
  for (const f of code) { const t = text(f).replace(/^\s*\/\/.*$/gm, ''); for (const re of bad) assert.ok(!re.test(t), `${f} matches ${re}`) }
  for (const f of code.filter(f => /cli|sheets|judge-rows/.test(f))) assert.ok(/node:path/.test(text(f)), `${f} builds paths with node:path`);
  assert.ok(text('frames.mjs').includes('execFileSync') && !text('frames.mjs').replace(/^\s*\/\/.*$/gm, '').includes('shell'), 'external programs run with an argument list');
});
test('the reanimate MIT notice is kept, and nothing of its example sites is in the repo', () => {
  const lic = readFileSync(join(MM, 'LICENSE-reanimate.txt'), 'utf8');
  assert.match(lic, /^MIT License/); assert.match(lic, /Copyright \(c\) 2026 Niaz Morshed/); assert.match(lic, /Permission is hereby granted/);
  assert.match(readFileSync(join(ROOT, 'THIRD_PARTY.md'), 'utf8'), /NiazMorshed2007\/reanimate/); assert.match(readFileSync(join(ROOT, 'NOTICE'), 'utf8'), /reanimate/);
  const stray = readdirSync(MM).filter(f => !/\.(mjs|md|txt)$/.test(f)); assert.deepEqual(stray, [], 'only code, notes and the license belong in kit/motion-match');
  assert.ok(!existsSync(join(ROOT, 'site')) && !walk(ROOT).some(f => /clerk-bento|vercel\.html|demo\.webp|Geist-Variable/.test(f)), 'no reanimate example assets');
});
test('the skill and the docs exist, say the workflow, and carry no em dash', () => {
  const sk = readFileSync(join(ROOT, 'skills/motion-match/SKILL.md'), 'utf8'), docs = readFileSync(join(ROOT, 'docs/motion-match.md'), 'utf8');
  assert.match(sk, /^---\nname: motion-match\ndescription: /); assert.ok(sk.split('\n').length <= 200);
  for (const w of ['motion-faithful', 'pixel-faithful', '0.08', 'every sheet', '5 rounds']) assert.ok(sk.includes(w), `SKILL.md lacks "${w}"`);
  for (const t of [sk, docs]) assert.ok(!t.includes('\u2014'), 'no em dash');
  assert.ok(docs.includes('motion_timeline') && docs.includes('MM.rows'));
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts['motion-match'], 'node kit/motion-match/cli.mjs');
});
