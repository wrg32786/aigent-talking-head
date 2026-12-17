// A Wide job (cut.json "canvas": [1920, 1080]) is assembled in a 1920x1080 frame, and a job without one stays 1080x1920.
// kit/assemble.cjs runs here as a dry run (ASSEMBLE_PLAN): every ffmpeg call it would make is written to a file and nothing
// is encoded, and the frame sizes in those calls are read back. STUDIO_CLOUD is cleared so nothing goes to the cloud.
// Run: node --test tests/wide-canvas.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
const dir = mkdtempSync(join(tmpdir(), 'wide-canvas-'));
test.after(() => rmSync(dir, { recursive: true, force: true }));

// the frame sizes in every planned ffmpeg call: w:h and wxh pairs of 3 or 4 digits
function sizes(cut, name) {
  const build = join(dir, name, 'build'); mkdirSync(build, { recursive: true });
  writeFileSync(join(build, 'cut.json'), JSON.stringify(cut));
  const plan = join(dir, name, 'plan.json'), env = { ...process.env, ASSEMBLE_PLAN: plan, STUDIO_CLOUD: 'off' };
  for (const k of ['SAMPLE_SCALE', 'SAMPLE_FAST', 'BASE', 'BASEONLY']) delete env[k];
  execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'out.mp4'], { cwd: build, env, stdio: 'pipe' });
  const calls = JSON.parse(readFileSync(plan, 'utf8'));
  assert.ok(calls.length > 0, 'the dry run planned ffmpeg calls');
  return calls.flat().join(' ').match(/\b\d{3,4}[:x]\d{3,4}\b/g) || [];
}
const segs = [0, 1, 2].map((i) => ({ file: '../take.mp4', in: i * 2, out: i * 2 + 2, cropX: 0.5, cropY: 0.4 }));

test('a Wide job is assembled in a 1920x1080 frame, zoom punches included', () => {
  const s = sizes({ canvas: [1920, 1080], segs, tail: 0.3, punch: 0.1 }, 'wide');
  assert.ok(s.some((x) => /^1920[:x]1080$/.test(x)), s.join(' '));
  assert.deepEqual(s.filter((x) => /^1080[:x]1920$|^2160[:x]3840$/.test(x)), [], 'no vertical size left');
});

test('a job with no canvas, or a bad one, stays 1080x1920', () => {
  for (const [name, canvas] of [['none', undefined], ['odd', [1919, 1080]], ['text', ['wide', 'x']]]) {
    const s = sizes({ ...(canvas ? { canvas } : {}), segs, tail: 0.3, punch: 0.1 }, name);
    assert.ok(s.some((x) => /^1080[:x]1920$/.test(x)), name + ': ' + s.join(' '));
    assert.deepEqual(s.filter((x) => /^1920[:x]1080$/.test(x)), [], name + ': no wide size');
  }
});
