// What a file under /files/ is sent as (kit/studio/file-headers.mjs): video and audio play (nosniff, no sandbox), everything else opens
// sandboxed, an unknown or missing extension included, and the type and the headers come from one lookup whatever the case of the extension.
// Run: node --test test/file-headers.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { typeOf, fileHeaders } from '../kit/studio/file-headers.mjs';

const SANDBOX = { 'content-security-policy': 'sandbox' }, MEDIA = { 'x-content-type-options': 'nosniff' };

test('video and audio play: nosniff and no sandbox, whatever the case of the extension', () => {
  for (const f of ['jobs/a/reel-v2.mp4', 'jobs/a/REEL.MP4', 'b.webm', 'c.mov', 'd.mp3', 'e.WAV', 'f.m4a']) {
    assert.deepStrictEqual(fileHeaders(f), MEDIA, f);
    assert.match(typeOf(f), /^(video|audio)\//, f);
  }
});

test('pages, SVG, scripts, pictures, an unknown type and no extension stay sandboxed', () => {
  for (const f of ['jobs/a/page.html', 'x.SVG', 'y.js', 'z.json', 'notes.md', 'still.png', 'w.webp', 'clip.mkv', 'tune.flac', 'thing.xyz', 'README', 'mp4']) assert.deepStrictEqual(fileHeaders(f), SANDBOX, f);
  assert.strictEqual(typeOf('thing.xyz'), 'application/octet-stream');
  assert.strictEqual(typeOf('README'), 'application/octet-stream');
});
