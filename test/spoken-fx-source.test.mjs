// A redraw of the spoken effects keeps the effects pass's layer (kit/spoken-fx.cjs sourceFor, row a437ebdb). In a render the spoken pass draws on
// top of the effects pass's reel-fx-vN.mp4 and takes its name; run again by hand it saw its own file and started from the plain reel-vN.mp4, so the
// effects layer was lost (take 1, 12-11: BUSINESS, spotlight and BUSYWORK gone after the 12:40 redraw). Now the effects pass's file is kept and
// every redraw starts from it.
// Run: node --test test/spoken-fx-source.test.mjs
import test from 'node:test';
import assert from 'node:assert';
import { mkdtempSync, mkdirSync, rmSync, utimesSync, writeFileSync, readFileSync, existsSync, renameSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const SF = createRequire(import.meta.url)('../kit/spoken-fx.cjs'), job = mkdtempSync(join(tmpdir(), 'spoken-src-')), work = join(job, 'build', 'spoken-fx');
test.after(() => rmSync(job, { recursive: true, force: true }));
const at = (f, s) => utimesSync(f, s, s), file = (f, text, s) => { writeFileSync(f, text); at(f, s); };
const plain = join(job, 'reel-v2.mp4'), out = join(job, 'reel-fx-v2.mp4');
// what the spoken pass does after it draws: its file takes the name, and made.json records its time (kit/spoken-fx.cjs main)
const draw = (src, s) => { mkdirSync(work, { recursive: true }); file(join(work, 'out-v2.mp4'), 'spoken on ' + readFileSync(src, 'utf8'), s); renameSync(join(work, 'out-v2.mp4'), out); SF.markMade(work, 2, out); };

test('no effects pass: the plain reel; then the effects pass; then every redraw from the effects pass, never doubled', () => {
  file(plain, 'plain', 1000);
  assert.strictEqual(SF.sourceFor(job, 2), plain, 'no effects pass yet');
  file(out, 'effects', 1100);                                   // the effects pass (kit/fx.cjs) of this render
  const first = SF.sourceFor(job, 2);
  assert.strictEqual(readFileSync(first, 'utf8'), 'effects', 'the first spoken pass draws on the effects pass');
  draw(first, 1200);
  const again = SF.sourceFor(job, 2);
  assert.strictEqual(readFileSync(again, 'utf8'), 'effects', 'a redraw starts from the effects pass again, not the plain reel');
  draw(again, 1300);
  assert.strictEqual(readFileSync(SF.sourceFor(job, 2), 'utf8'), 'effects', 'and again');
  file(out, 'effects 2', 1400);                                 // a new effects pass of the same reel
  assert.strictEqual(readFileSync(SF.sourceFor(job, 2), 'utf8'), 'effects 2', 'a new effects pass is the new base');
});

test('a newer plain reel than the kept effects pass: the kept one is from an old render and is not used', () => {
  file(plain, 'plain again', 2000);                             // the reel was rendered again with no effects pass
  draw(plain, 2100);
  assert.strictEqual(SF.sourceFor(job, 2), plain);
});
