// A reference reel is read once (kit/read-cache.cjs). Every fresh job of laps 4 and 5 read the same two reels again, 12 to 15 minutes each time: the
// teardown, the frame log, the font match and the agent's frame by frame read. Now what a reading leaves in its folder is found again by the reel's own
// bytes and the reader's version, and copied into the next job's folder:
// - the same bytes under another name hit, other bytes miss, a reading of an older reader misses, a folder that is gone misses
// - the second job's teardown (kit/teardown.mjs) reuses the reading and runs no reader at all; --fresh reads again
// - the agent's frame by frame read of the first job counts for the second (kit/studio/ref-effects.mjs coverage)
// Run: node tests/read-cache.test.mjs   (no Python, no network)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { createRequire } from 'module';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), work = mkdtempSync(join(tmpdir(), 'read-cache-'));
process.env.READ_CACHE_DIR = join(work, 'cache');
const require = createRequire(import.meta.url), RC = require('../kit/read-cache.cjs');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const reel = join(work, 'bakery-reel.mp4'); writeFileSync(reel, Buffer.from('a stand-in reel: '.repeat(2000) + Math.random()));
// the first job's reading, as a teardown, the frame log, the font match and the agent's frame by frame read leave it
const first = join(work, 'teardown', 'studio-job-a-r1'); mkdirSync(join(first, 'fonts'), { recursive: true });
writeFileSync(join(first, 'Reel.md'), '# Reel\n'); writeFileSync(join(first, 'frames.json'), JSON.stringify({ frames: 240, fps: 24, seconds: 10 }));
writeFileSync(join(first, 'fonts.json'), JSON.stringify({ roles: { hero: { font: 'anton' } } })); writeFileSync(join(first, 'fonts', '1.000.png'), 'png');
writeFileSync(join(first, 'effects.json'), JSON.stringify({ ref: 'studio-job-a-r1-bakery-reel-mp4', effects: [{ id: 'one-word-top' }] }));
writeFileSync(join(first, 'frames-read.json'), JSON.stringify({ 'job-a': { read: [[0, 239]], notes: [{ frames: [0, 239], saw: 'a gold word swaps on every beat' }] } }));

try {
  await t('the same bytes under another name hit; other bytes, an older reader and a folder that is gone miss', () => {
    RC.remember(reel, first);
    const again = join(work, 'ref-2.mp4'), second = join(work, 'teardown', 'studio-job-b-r1'); copyFileSync(reel, again);
    assert.ok(RC.restore(again, second), 'the same reel, downloaded again for another job');
    for (const f of ['Reel.md', 'frames.json', 'fonts.json', 'fonts/1.000.png', 'frames-read.json']) assert.ok(existsSync(join(second, f)), f);
    const other = join(work, 'other.mp4'); writeFileSync(other, 'another reel'); assert.strictEqual(RC.restore(other, join(work, 'x')), false);
    const idx = JSON.parse(readFileSync(join(process.env.READ_CACHE_DIR, '.reads.json'), 'utf8')), k = RC.key(reel);
    assert.ok(idx[k] && idx[k].ver === RC.version(), 'kept by the bytes and the version of the reader');
    writeFileSync(join(process.env.READ_CACHE_DIR, '.reads.json'), JSON.stringify({ [k]: { ...idx[k], ver: 'an-older-reader' } }));
    assert.strictEqual(RC.restore(reel, join(work, 'y')), false, 'a reading of another version of the reader is read again');
    writeFileSync(join(process.env.READ_CACHE_DIR, '.reads.json'), JSON.stringify({ [k]: { ...idx[k], dir: join(work, 'teardown', 'gone') } }));
    assert.strictEqual(RC.restore(reel, join(work, 'z')), false, 'a folder that is gone is read again');
    RC.remember(reel, first);
  });

  await t('a second job with the same reel: its teardown reuses the reading and runs no reader; --fresh reads again', () => {
    const out = join(work, 'teardown', 'studio-job-c-r1'), env = { ...process.env, STUDIO_CLOUD: '' };
    const log = execFileSync(process.execPath, [join(ROOT, 'kit', 'teardown.mjs'), reel, '--out', out, '--name', 'studio-job-c-r1'], { cwd: ROOT, env, encoding: 'utf8', timeout: 60e3 });
    assert.match(log, /reused the reading of this reel/); assert.match(log, /^Teardown: /m, 'Studio reads the end of the teardown from this line');
    assert.ok(!/^> /m.test(log), 'no reader ran: ' + log.split('\n').filter(l => /^> /.test(l)).join(' | '));
    assert.ok(existsSync(join(out, 'Reel.md')) && existsSync(join(out, 'fonts.json')) && existsSync(join(out, 'frames.json')));
    const k = RC.key(reel); assert.strictEqual(JSON.parse(readFileSync(join(process.env.READ_CACHE_DIR, '.reads.json'), 'utf8'))[k].dir, out, 'the newest folder is the one found next time');
    let fresh = ''; try { fresh = execFileSync(process.execPath, [join(ROOT, 'kit', 'teardown.mjs'), reel, '--out', join(work, 'f'), '--fresh', '--engine', 'nothing-here'], { cwd: ROOT, env, encoding: 'utf8', stdio: 'pipe', timeout: 60e3 }); } catch (e) { fresh = String(e.stdout) + String(e.stderr); }
    assert.ok(!/reused the reading/.test(fresh), '--fresh reads it again');
  });

  await t('the agent\'s frame by frame read of the first job counts for the second', async () => {
    const RFX = await import('../kit/studio/ref-effects.mjs'), dir = join(work, 'teardown', 'studio-job-c-r1');
    const c = RFX.coverage({ dir, video: reel }, 'job-c');
    assert.ok(c && c.left.length === 0 && c.notes.length === 1, JSON.stringify(c));
    assert.deepStrictEqual((RFX.get({ dir, key: 'studio-job-c-r1-bakery-reel-mp4' }) || {}).effects, [{ id: 'one-word-top' }], 'and so does its list of effects');
  });
  console.log(`\nread cache: ${n} tests passed`);
} finally { rmSync(work, { recursive: true, force: true }); }
