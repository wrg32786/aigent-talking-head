// A test's cleanup outlasts what its server left running: an ffmpeg still writing a cut when the folder is deleted.
// tests/fixtures/stop.mjs. Run: node --test test/stop-and-clean.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stopAndClean } from '../tests/fixtures/stop.mjs';

// writes files into <dir>/cuts as fast as it can, for a second and a half after it starts; it outlives the "server" that started it
const WRITER = "const fs = require('fs'), end = Date.now() + 1500; let n = 0; while (Date.now() < end) { try { fs.writeFileSync(process.argv[1] + '/cuts/' + n++ + '.mp4', 'x'); } catch {} }";
const SERVER = `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(WRITER)}, process.argv[1]], { detached: true, stdio: 'ignore' }).unref(); setInterval(() => {}, 1e3);`;

test('a folder still written into is deleted, and the server is gone first', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'stop-clean-')); mkdirSync(join(dir, 'cuts'));
  const srv = spawn(process.execPath, ['-e', SERVER, dir], { stdio: 'ignore' });
  while (readdirSync(join(dir, 'cuts')).length < 20) await new Promise(ok => setTimeout(ok, 10));
  await stopAndClean(srv, [dir]);
  assert.ok(srv.signalCode || srv.exitCode !== null, 'the server is gone');
  assert.equal(existsSync(dir), false);
});

test('a server that already ended, and a folder that was never made, are fine', async () => {
  const srv = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' }); await new Promise(ok => srv.once('exit', ok));
  await stopAndClean(srv, [join(tmpdir(), 'never-made-' + process.pid)]);
});
