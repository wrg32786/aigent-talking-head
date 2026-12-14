// Every tar the kit runs names its archive by a relative path, with cwd set (12-13: take 3A's cloud final picture failed on Windows with
// "tar: Cannot connect to C: resolve failed": Git's GNU tar, first on PATH, reads the "C:" of an absolute -f path as a remote host, so every
// Windows render made its final picture locally). kit/hyperframes/engine.mjs already did this; kit/cloud/render-chunks.mjs and shards.mjs did not.
// The scan: each tar call in kit/ whose flags end in f (-cf, -xf, -czf, -chf) takes a string or template literal, or relative(...), next.
// On a Windows PC with Git's tar on PATH, the second part shows the failure itself and that a relative path works.
// Run: node tests/tar-relative.test.mjs
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, relative } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), KIT = join(ROOT, 'kit');
const files = (d) => readdirSync(d).flatMap(f => { const p = join(d, f); return f === 'node_modules' ? [] : statSync(p).isDirectory() ? files(p) : /\.(mjs|cjs|js)$/.test(f) ? [p] : []; });
const bad = [];
let calls = 0;
for (const f of files(KIT)) {
  const src = readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\(\s*'tar'\s*,\s*\[\s*'(-[A-Za-z]*f)'\s*,\s*([^,\]]+)/g)) {
    calls++;
    const arg = m[2].trim();
    if (!/^['`]/.test(arg) && !/^relative\(/.test(arg)) bad.push(`${relative(ROOT, f)}: tar ${m[1]} ${arg}`);
  }
}
assert.ok(calls >= 4, `the scan finds the kit's tar calls (${calls})`);
assert.deepStrictEqual(bad, [], 'an archive path that may be absolute (C:\\ on Windows):\n' + bad.join('\n'));
console.log(`ok all ${calls} tar archive paths in kit/ are relative`);

// the failure itself, where it can happen: GNU tar on Windows
let gnu = false; try { gnu = process.platform === 'win32' && /GNU tar/.test(execFileSync('tar', ['--version'], { encoding: 'utf8' })); } catch { /* no tar */ }
if (gnu) {
  const d = mkdtempSync(join(tmpdir(), 'tar-relative-'));
  try {
    mkdirSync(join(d, 'stage')); writeFileSync(join(d, 'stage', 'a.txt'), 'x');
    assert.throws(() => execFileSync('tar', ['-chf', join(d, 'abs.tar'), '-C', join(d, 'stage'), '.'], { stdio: 'pipe' }), /Cannot connect to C|resolve failed|Command failed/);
    execFileSync('tar', ['-chf', 'rel.tar', '-C', join(d, 'stage'), '.'], { cwd: d, stdio: 'pipe' });
    console.log('ok on this PC GNU tar refuses an absolute C:\\ archive path and takes a relative one');
  } finally { rmSync(d, { recursive: true, force: true }); }
}
