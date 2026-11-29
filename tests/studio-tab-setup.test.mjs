// 1.32.1 polish, with no Chrome, no keys and no network:
// - the New video tab, clicked while you are already on your video, opens the same New video popover as the plus
// - a "Needs setup" tile says in plain words what is missing and where to install it, with no terminal command
// Run: node tests/studio-tab-setup.test.mjs
import assert from 'assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { needsOf, PLACE_NEEDS } from '../kit/studio/conflicts.mjs';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src');
const app = readFileSync(join(SRC, 'App.jsx'), 'utf8'), opts = readFileSync(join(SRC, 'AllOptions.jsx'), 'utf8');

assert.ok(app.includes("{...(a === 'new' && area === 'new' ? { onClick: openNewVideo, onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') openNewVideo(); } } : {})}"), 'the New video tab opens the popover when you are on your video, by click, Enter or Space');
assert.ok(/openNewVideo = \(\) => setVideoMode\('new'\)/.test(app) && /id="new-video-open"[^>]*onClick=\{openNewVideo\}/.test(app), 'the same popover as the plus');

const off = { effectsReady: false }, items = [{ kind: 'effect', id: 'lean-in' }, { kind: 'titleLayer', id: 'behind' }];
for (const it of items) {
  const say = needsOf(it, off);
  assert.ok(/Effects pass/.test(say) && /not installed yet/.test(say) && /More at the top right, then Setup check/.test(say), say);
  assert.ok(!/npm |python|pip |--|—/.test(say), 'plain words, no terminal command: ' + say);
  assert.strictEqual(needsOf(it, { effectsReady: true }), null);
}
assert.strictEqual(needsOf({ kind: 'titleLayer', id: 'front' }, off), null);
for (const say of Object.values(PLACE_NEEDS)) assert.ok(/More at the top right, then Setup check/.test(say) && !/on Render/.test(say), 'the placement note points at the same place: ' + say);
assert.ok(opts.includes('<span className="sr"> {need}</span>'), 'the tile carries the reason for hover and for screen readers');
// Setup check really has the Install button the line points at
assert.ok(/label: 'Effects pass'/.test(readFileSync(join(SRC, '..', '..', 'fixes.mjs'), 'utf8')) && app.includes("label: 'Setup check'"));
console.log('STUDIO TAB AND SETUP PASS');
