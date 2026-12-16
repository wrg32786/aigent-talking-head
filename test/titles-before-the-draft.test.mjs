// AI-first: the agent may put titles, effects and sounds on the words of the take before the first draft, so the first draft has them. It had to make a draft only to
// have words to point at, about a minute, and threw it away. A phrase nobody says is refused at once, and the gated editor still drafts first.
// No Chrome, no network. Run: node --test test/titles-before-the-draft.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), STATE = mkdtempSync(join(tmpdir(), 'early-titles-')), JOB = 'early-titles-' + process.pid; process.env.STUDIO_DIR = STATE; delete process.env.STUDIO_MODE;
const { placeOnWords } = await import('../kit/studio/memory-tools.mjs'), MEDIA = await import('../kit/studio/media.mjs');

test('titles go on the words of the take before there is a draft', t => {
  const take = `inbox/studio/${JOB}/take.mp4`, saved = join(ROOT, 'jobs', JOB, 'word-edits.json'); mkdirSync(join(ROOT, dirname(take)), { recursive: true }); writeFileSync(join(ROOT, take), 'x'.repeat(2048));
  t.after(() => { for (const d of [STATE, join(ROOT, dirname(take)), join(ROOT, 'jobs', JOB)]) rmSync(d, { recursive: true, force: true }); });
  const s = { job: JOB, footage: [take] }, title = say => ({ titles: [{ say, hero: say.split(' ').pop(), layer: 'behind' }] });
  assert.throws(() => placeOnWords(s, title('you feel behind')), /words of the take are not read yet: get_transcript/);
  writeFileSync(MEDIA.txFile(take), JSON.stringify({ duration: 3, total: 1, done: [0], aligned: 0, words: 'let me guess you feel behind'.split(' ').map((w, i) => [i * 0.4, i * 0.4 + 0.3, w]) }));
  placeOnWords(s, title('you feel behind')); assert.equal(JSON.parse(readFileSync(saved, 'utf8')).titles[0].say, 'you feel behind');
  assert.throws(() => placeOnWords(s, title('you feel ahead')), /"you feel ahead" is not said in this take\. Read get_transcript/); assert.equal(JSON.parse(readFileSync(saved, 'utf8')).titles.length, 1, 'nothing is saved of it');
  process.env.STUDIO_MODE = 'gated'; t.after(() => { delete process.env.STUDIO_MODE; }); assert.throws(() => placeOnWords(s, title('you feel behind')), /make a draft first/); assert.ok(existsSync(saved));
});
