// Stopping Studio in the middle of a render ends the render too. It ended only the server on a Mac and on Linux: the engine and
// its ffmpeg went on, and after a restart two renders wrote into one build folder.
// kit/studio/launch.mjs stop(). Run: node --test test/studio-stop.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'studio-stop-')); process.env.STUDIO_DIR = dir;
const { stop } = await import('../kit/studio/launch.mjs');
const wait = ms => new Promise(ok => setTimeout(ok, ms)), alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async pid => { for (let i = 0; i < 40 && alive(pid); i++) await wait(100); return !alive(pid); };
const read = async f => { for (let i = 0; i < 100 && !(existsSync(f) && readFileSync(f, 'utf8')); i++) await wait(50); return +readFileSync(f, 'utf8'); };
// a server that runs an engine, which runs a writer: the shape of server.mjs, kit/reel.cjs and ffmpeg
const WRITER = "require('fs').writeFileSync(process.argv[1], String(process.pid)); setTimeout(() => {}, 60e3)";
const ENGINE = `require('child_process').spawnSync(process.execPath, ['-e', ${JSON.stringify(WRITER)}, process.argv[1]])`;
const SERVER = `import { spawn } from 'node:child_process'; spawn(process.execPath, ['-e', ${JSON.stringify(ENGINE)}, process.argv[2]]); setInterval(() => {}, 1e3);`;
const start = file => { const f = join(dir, file), out = join(dir, file + '.writer'); writeFileSync(f, SERVER); const p = spawn(process.execPath, [f, out], { detached: true, stdio: 'ignore' }); p.unref(); writeFileSync(join(dir, 'server.pid'), String(p.pid)); return [p.pid, out]; };
test.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));

test('stop ends the server, the engine and its writer', async () => {
  const [server, out] = start('server.mjs'), writer = await read(out);
  assert.deepEqual(stop(), { stopped: true, pid: server });
  const ended = [await gone(server), await gone(writer)]; try { process.kill(writer, 'SIGKILL'); } catch {}
  assert.deepEqual(ended, [true, true], 'the server is gone, and so is the process that writes the video');
  assert.deepEqual(stop(), { stopped: false }, 'a second stop has nothing to do');
});

test('a left over number that is another program now is let alone', { skip: process.platform === 'win32' && 'Windows ends one process, not a group' }, async () => {
  const [other, out] = start('someone-elses.mjs'), writer = await read(out);
  assert.deepEqual(stop(), { stopped: false, pid: other });
  await wait(300); const left = [alive(other), alive(writer)]; process.kill(-other, 'SIGKILL');
  assert.deepEqual(left, [true, true]);
});
