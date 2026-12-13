// Studio's own ffmpeg (kit/tools.cjs): local/tools.json names it, every kit process puts its folder first on PATH and sets
// FFMPEG / FFPROBE, and the processes it starts, Node or Python, inherit that. No file, a missing program or a relative path
// changes nothing. The Mac case: Homebrew's ffmpeg-full has drawtext but is keg-only, and members' PATH is never touched (Titus 12-13).
// Run: node --test tests/tools-path.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), TOOLS = join(ROOT, 'kit', 'tools.cjs');
const probe = (file, code) => JSON.parse(execFileSync(process.execPath, ['-e', `require(${JSON.stringify(TOOLS)}); ${code}`], { env: { ...process.env, STUDIO_TOOLS: file, FFMPEG: '', FFPROBE: '' }, encoding: 'utf8' }));

test('the ffmpeg named in tools.json is first on PATH, with FFMPEG and FFPROBE, for this process and the ones it starts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tools-')), bin = join(dir, 'ffmpeg-full', 'bin'), exe = process.platform === 'win32' ? '.exe' : '';
  try {
    mkdirSync(bin, { recursive: true }); writeFileSync(join(bin, 'ffmpeg' + exe), ''); writeFileSync(join(bin, 'ffprobe' + exe), '');
    writeFileSync(join(dir, 'tools.json'), JSON.stringify({ ffmpeg: join(bin, 'ffmpeg' + exe) }));
    const r = probe(join(dir, 'tools.json'), `const cp = require('child_process'); console.log(JSON.stringify({ first: process.env.PATH.split(require('path').delimiter)[0], ff: process.env.FFMPEG, fp: process.env.FFPROBE,
      child: cp.execFileSync(process.execPath, ['-e', 'console.log(process.env.PATH.split(require("path").delimiter)[0])'], { encoding: 'utf8' }).trim() }))`);
    assert.equal(r.first, bin); assert.equal(r.ff, join(bin, 'ffmpeg' + exe)); assert.equal(r.fp, join(bin, 'ffprobe' + exe));
    assert.equal(r.child, bin, 'a process the kit starts inherits it');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('no file, a program that is not there, or a relative path: PATH as it was', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tools-'));
  try {
    const before = process.env.PATH.split(delimiter)[0];
    for (const t of [null, { ffmpeg: join(dir, 'nope', 'ffmpeg') }, { ffmpeg: 'bin/ffmpeg' }]) {
      const f = join(dir, 'tools.json'); if (t) writeFileSync(f, JSON.stringify(t)); else rmSync(f, { force: true });
      const r = probe(f, `console.log(JSON.stringify({ first: process.env.PATH.split(require('path').delimiter)[0], ff: process.env.FFMPEG }))`);
      assert.equal(r.first, before, JSON.stringify(t)); assert.equal(r.ff, '', JSON.stringify(t));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('the kit entry points a member or an agent runs all load it first', async () => {
  const { readFileSync } = await import('node:fs');
  for (const f of ['reel.cjs', 'assemble.cjs', 'fx.cjs', 'plan.cjs', 'verify.mjs', 'mcp.mjs', 'studio/server.mjs', 'export.mjs', 'teardown.mjs', 'highlights.mjs', 'setup.mjs', 'manual-cuts.cjs', 'reelmd.cjs'])
    assert.match(readFileSync(join(ROOT, 'kit', f), 'utf8'), /(require\('\.\.?\/tools\.cjs'\)|import '\.\.?\/tools\.cjs')/, f);
});
