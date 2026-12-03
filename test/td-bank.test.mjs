// Teardown bank (kit/studio/td-bank.mjs) and the chat page's copy blocks (kit/studio/public/chat.html).
// node --test test/td-bank.test.mjs   (no server; works in a temp STUDIO_DIR)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync, statSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
process.env.STUDIO_DIR = mkdtempSync(join(tmpdir(), 'tdbank-'));
const TB = await import('../kit/studio/td-bank.mjs');
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

test('slugs are stable per link', () => {
  assert.equal(TB.slugOf('https://www.instagram.com/reel/DgYlA9PoIDC/?utm_source=ig_web_copy_link'), 'ig-dgyla9poidc');
  assert.equal(TB.slugOf('https://instagram.com/p/AbC_1/'), 'ig-abc_1');
  assert.equal(TB.slugOf('https://www.youtube.com/shorts/xyz123ABC'), 'yt-xyz123abc');
  assert.equal(TB.slugOf('https://www.tiktok.com/@a/video/7312'), 'tt-7312');
});

test('spoken lines split on sentence ends and long gaps', () => {
  const l = TB.lines([[0, .3, 'Hello'], [.3, .6, 'there.'], [.7, 1, 'Next'], [2.5, 2.8, 'one']]);
  assert.deepEqual(l.map(x => x.text), ['Hello there.', 'Next', 'one']);
  assert.equal(l[0].start, 0); assert.equal(l[2].start, 2.5);
});

test('record keeps the teardown, words and labelled frames, and indexes it', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'no ffmpeg' }, () => {
  const root = mkdtempSync(join(tmpdir(), 'tdroot-')), out = 'teardown/x';
  mkdirSync(join(root, out), { recursive: true }); writeFileSync(join(root, out, 'Reel.md'), '# r'); writeFileSync(join(root, out, 'teardown.md'), '# t');
  const vid = join(root, 'ref.mp4');
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=108x192:d=3', vid]).status, 0);
  const row = TB.record({ root, url: 'https://www.instagram.com/reel/ABC/', site: 'instagram', title: 'Video by x', out, file: 'ref.mp4', words: [[0, .5, 'Hi.']], extracted: { duration: 3, shots: 1 } });
  assert.equal(row.slug, 'ig-abc'); assert.ok(row.words); assert.ok(!row.script);
  const t = TB.get('ig-abc');
  assert.ok(t.frames.length >= 1 && existsSync(t.frames[0]), 'frame sheet made');
  assert.ok(existsSync(join(t.dir, 'Reel.md')));
  assert.equal(TB.index()[0].slug, 'ig-abc');
  // recording again keeps the first date and one row
  TB.record({ root, url: 'https://www.instagram.com/reel/ABC/', out, file: 'ref.mp4' });
  assert.equal(TB.index().length, 1); assert.equal(TB.get('ig-abc').at, t.at);
});

test('save keeps breakdown, script and cues; the script is spoken lines only', () => {
  const root = mkdtempSync(join(tmpdir(), 'tdroot-'));
  TB.record({ root, url: 'https://www.instagram.com/reel/SAVE1/', title: 's' });
  const r = TB.save('ig-save1', { breakdown: '# Hook\nshot 1 \u2014 wide', script: 'Line one.\nLine two.', cues: 'Look at the lens.' });
  assert.ok(r.breakdown && r.script && r.cues);
  const t = TB.get('ig-save1');
  assert.equal(t.script, 'Line one.\nLine two.\n'); assert.ok(!t.breakdown.includes('\u2014'));
  assert.throws(() => TB.save('ig-save1', { script: '```\nx\n```' }), /no code fences/);
  assert.throws(() => TB.save('../etc', { script: 'x' }), /unknown teardown/);
  assert.throws(() => TB.save('ig-nothere', { script: 'x' }), /no teardown/);
  // leaving a part out keeps what was saved
  TB.save('ig-save1', { cues: 'New cues.' }); assert.equal(TB.get('ig-save1').script, 'Line one.\nLine two.\n');
});

test('chat page shows ```script and ```cues blocks with a Copy button, text escaped', () => {
  const h = readFileSync(join(ROOT, 'kit/studio/public/chat.html'), 'utf8');
  const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const src = h.slice(h.indexOf('const CB_LABEL='), h.indexOf('async function copyText')) + '\nreturn richText;';
  const richText = new Function('esc', src)(esc);
  const html = richText('Here is your script:\n```script\nFirst line.\n<b>Second</b>\n```\n```cues\nLook up.\n```\nDone');
  assert.equal((html.match(/data-copy/g) || []).length, 2);
  assert.match(html, /Script to film/); assert.match(html, /Delivery cues/);
  assert.match(html, /<pre>First line\.\n&lt;b&gt;Second&lt;\/b&gt;<\/pre>/);
  assert.ok(!html.includes('```'));
  assert.equal(richText('plain <i>'), 'plain &lt;i&gt;');
});

test('better keeps the fuller clean read; reads are kept for cross-checking', () => {
  const a = [[0, 1, 'Hello'], [1, 2, 'world.']], b = [[0, 1, 'Hello'], [1, 2, 'big'], [2, 3, 'world.']], junk = [[0, 1, '│ワ'], [1, 2, '=~シ'], [2, 3, '#'], [3, 4, 'hi']];
  assert.equal(TB.better(a, b), b); assert.equal(TB.better(b, a), b); assert.equal(TB.better(a, junk), a);
  const root = mkdtempSync(join(tmpdir(), 'tdroot-'));
  TB.record({ root, url: 'https://www.instagram.com/reel/READS/', words: a });
  TB.saveReads('ig-reads', [{ from: 'teardown', words: a }, { from: 'studio', words: b }]);
  const t = TB.get('ig-reads');
  assert.deepEqual(t.reads.map(r => [r.from, r.words, r.text]), [['teardown', 2, 'Hello world.'], ['studio', 3, 'Hello big world.']]);
});

test('recordAsync keeps a renamed entry under its slug and does not remake the frame sheets', { skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'no ffmpeg' }, async () => {
  const root = mkdtempSync(join(tmpdir(), 'tdroot-'));
  assert.equal(spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=108x192:d=2', join(root, 'drop.mp4')]).status, 0);
  const a = await TB.recordAsync({ root, title: 'Dropped file', file: 'drop.mp4' });
  const t = TB.get(a.slug), sheet = t.frames[0], m1 = statSync(sheet).mtimeMs;
  await new Promise(r => setTimeout(r, 30));
  // renamed later: the title changed, the slug did not; the second call names the slug and finds the sheets made
  const b = await TB.recordAsync({ root, title: 'Renamed', file: 'drop.mp4', slug: a.slug });
  assert.equal(b.slug, a.slug); assert.equal(TB.index().filter(r => r.title === 'Renamed' || r.slug === a.slug).length, 1);
  assert.equal(statSync(sheet).mtimeMs, m1, 'frame sheets were not made again');
  const c = await TB.recordAsync({ root, title: 'Renamed', file: 'drop.mp4' });
  assert.notEqual(c.slug, a.slug, 'without the slug a renamed drop is a second entry (what the slug fixes)');
});
