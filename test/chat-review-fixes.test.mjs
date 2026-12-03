// Guards for review fixes on the chat page and the reel CLI that need no browser or render:
// the storyboard pane is not redrawn when nothing changed or while a note is typed / a clip plays, and
// --motion-track is its own valued flag that works on a draft and on --rebuild (--motion stays the camera-move size).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'fs';
const rd = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('chat page: draw skips unchanged HTML and waits while a note has text or media plays', () => {
  const h = rd('kit/studio/web/static/chat.html');
  assert.match(h, /if\(h===drawnPane\.h&&drawnPane\.tab===want\)return/);
  assert.match(h, /paneBusy\(p\)/);
  assert.match(h, /input\[data-note\],textarea/);
  assert.match(h, /!m\.paused&&!m\.ended/);
});

test('reel: --motion-track is valued, in the contract, and applied on a rebuild', () => {
  const r = rd('kit/reel.cjs'), c = JSON.parse(rd('contract.json'));
  assert.match(r, /const VALUED = new Set\(\['motion-track'/);
  assert.match(r, /flag\('rebuild'\) && \(opt\('motion-track'\)[^\n]*motionInto\(cut, cut\.segs, build, job\)/);
  assert.match(r, /the motion panel is taken out/);
  assert.ok(JSON.stringify(c).includes('"motion-track"'));
});
