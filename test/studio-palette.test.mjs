// The new Studio page's commands (kit/studio/web/src/studio/keys.js, Palette.jsx, App.jsx), with no Chrome: one list
// whatever the video's state, so the palette's search never runs again under the person; Enter with no row chosen runs
// the first match only for typed words, and by its id, never by a click a script makes; Quick render from the list says
// why it cannot start, as the top bar's button refuses.
// Run: node --test test/studio-palette.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { commandList, paletteEnter } from '../kit/studio/web/src/studio/keys.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');

test('one list of commands: Quick render always in it, the drawers, never signing a card or the palette\u2019s own keys', () => {
  const ids = commandList('Win32').map(c => c.id);
  assert.deepStrictEqual(ids.slice(0, 7), ['quick', 'new', 'drawer:connectors', 'drawer:music', 'drawer:effects', 'drawer:teardowns', 'chat']);
  for (const id of ['approve', 'send', 'close', 'pause', 'commands']) assert.ok(!ids.includes(id), id);
  assert.deepStrictEqual(commandList('Win32'), commandList('Win32'), 'the same list each time');
  assert.strictEqual(commandList('MacIntel').find(c => c.id === 'prev').hint, '[');
  // the page builds it from the platform alone: nothing about the video can change it
  assert.match(read('App.jsx'), /const commands = useMemo\(\(\) => commandList\(platform\), \[platform\]\);/);
});

test('Enter with no row chosen: the first match for typed words, nothing for an empty search', () => {
  assert.strictEqual(paletteEnter({ typed: 'tear', active: null, first: 'drawer:teardowns' }), 'drawer:teardowns');
  assert.strictEqual(paletteEnter({ typed: '', active: null, first: 'quick' }), null);
  assert.strictEqual(paletteEnter({ typed: '   ', active: null, first: 'quick' }), null);
  assert.strictEqual(paletteEnter({ typed: 'tear', active: 'opt-3', first: 'drawer:teardowns' }), null, 'the arrows chose one: the palette runs it');
  assert.strictEqual(paletteEnter({ typed: 'zzz', active: null, first: null }), null);
  const pal = read('Palette.jsx');
  assert.ok(!/\.click\(\)/.test(pal), 'no click made by a script');
  assert.match(pal, /data-cmd=\{item\.id\}/);
});

test('Open a drawer from the commands opens it, never closes it, and the focus comes back to where the person was', () => {
  const app = read('App.jsx');
  assert.match(app, /if \(drawer && drawer\.id === id\.slice\(7\) && !drawer\.closing\) return document\.getElementById\('drawer-h'\)\?\.focus\(\);/);
  assert.match(app, /f && f\.isConnected && !f\.closest\('#drawer'\) \? f : document\.querySelector\('\.btn\.cmdk'\)/, 'not a field inside a drawer that is gone by then');
});

test('Quick render from the commands says why it cannot start, as the top bar refuses', () => {
  const app = read('App.jsx'), q = app.slice(app.indexOf("if (id === 'quick')"));
  assert.match(q, /^if \(id === 'quick'\) return !hasDraft\(S\.v\) \? S\.note\('Quick render needs a draft first\. Ask for one in the chat\.'\) : busy\(S\.v\) \? S\.note\(/);
  assert.match(q, /: S\.quick\(\);/);
});
