// A clip's file can be replaced and the clip keeps its id (fleet 43, brief26 F2): uploading a corrected file made a new library clip, so every
// spot and the colour map had to be pointed at it again. kit/studio/vault.mjs replace(): the same item with the new file, its tags, thumbnail
// and frames made again, the old file kept in the item's folder (nothing deleted). POST /api/broll/replace and the agent's replace_broll_file.
// Run: node tests/broll-replace.test.mjs   (no server, no Chrome; needs ffmpeg)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
const d = mkdtempSync(join(tmpdir(), 'broll-replace-')); process.env.STUDIO_VAULT = join(d, 'vault'); process.env.STUDIO_DIR = join(d, 'studio');
const KIT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit');
let n = 0; const t = async (name, fn) => { await fn(); n++; console.log('ok ' + name); };
const clip = (name, c) => { const f = join(d, name); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=${c}:s=320x568:r=24:d=1`, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', f]); return f; };
try {
  const V = await import('../kit/studio/vault.mjs');
  await t('the same clip with a new file: its id, name and place in the library stay, and nothing is deleted', () => {
    const a = V.add(clip('drain.mp4', 'gray'), { title: 'grey drain', source: 'upload' }), before = V.load().items.length, oldFile = V.pathOf(a);
    const b = V.replace(a.id, clip('drain-fixed.mp4', 'red'), {});
    assert.strictEqual(b.id, a.id); assert.strictEqual(b.name, 'grey drain'); assert.strictEqual(V.load().items.length, before, 'one clip, not two');
    assert.notStrictEqual(b.hash, a.hash); assert.ok(existsSync(V.pathOf(b)) && V.pathOf(b) !== oldFile, 'the new file is where the item points');
    assert.ok(existsSync(oldFile) && b.was.some(w => V.pathOf({ file: w.file }) === oldFile), 'the old file is kept and listed');
    assert.ok(b.thumb && b.thumb !== a.thumb, 'a new thumbnail, so no page shows the old one from its cache');
    const px = execFileSync('ffmpeg', ['-v', 'error', '-i', V.pathOf(V.get(a.id)), '-frames:v', '1', '-vf', 'scale=16:16,format=rgb24', '-f', 'rawvideo', '-']); assert.ok(px[0] > 200 && px[1] < 60, 'what plays is the new file');
  });
  await t('a file of the other kind, or an id that is not there, is refused in plain words', () => {
    const a = V.load().items[0]; assert.throws(() => V.replace('brnothere', clip('x.mp4', 'blue')), /no b-roll/);
    assert.throws(() => V.replace(a.id, join(d, 'missing.mp4')), /no such file/);
  });
  await t('the page and the agent can do it: POST /api/broll/replace and replace_broll_file', () => {
    assert.ok(/'\/api\/broll\/replace'/.test(readFileSync(join(KIT, 'studio', 'broll-api.mjs'), 'utf8')));
    assert.ok(/name: 'replace_broll_file'/.test(readFileSync(join(KIT, 'mcp.mjs'), 'utf8')));
  });
  console.log(`\n${n} replace tests passed`);
} finally { rmSync(d, { recursive: true, force: true }); }
