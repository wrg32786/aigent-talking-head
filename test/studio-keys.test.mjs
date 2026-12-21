// The new Studio page's keys and commands (kit/studio/web/src/studio/keys.js, App.jsx, Palette.jsx), with no Chrome:
// Cmd or Ctrl and K, Cmd or Ctrl and Enter, [ and ], B, C, A, Space, J, K, L and Escape do what the plan says, none of
// them while the person types in a field, a control keeps its own Space, the commands never sign a card, A from a key a
// script presses signs nothing, and nothing the keyboard opens animates.
// Run: node --test test/studio-keys.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEYS, keyAction, isTyping, hintOf, JUMP, commandList } from '../kit/studio/web/src/studio/keys.js';

const SRC = join(dirname(dirname(fileURLToPath(import.meta.url))), 'kit', 'studio', 'web', 'src', 'studio'), read = f => readFileSync(join(SRC, f), 'utf8');
const el = (tagName, more = {}) => ({ tagName, ...more }), body = el('BODY');
const key = (k, more = {}) => ({ key: k, target: body, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...more });

test('each key does what the plan says, on Windows and on a Mac', () => {
  const win = 'Win32', mac = 'MacIntel';
  assert.strictEqual(keyAction(key('k', { ctrlKey: true }), win), 'commands');
  assert.strictEqual(keyAction(key('K', { metaKey: true }), mac), 'commands');
  assert.strictEqual(keyAction(key('k', { metaKey: true }), win), null, 'the Windows key is not Ctrl');
  assert.strictEqual(keyAction(key('Enter', { ctrlKey: true }), win), 'send');
  assert.strictEqual(keyAction(key('k', { ctrlKey: true, target: el('TEXTAREA') }), win), 'commands', 'the commands open from the chat box too');
  assert.deepStrictEqual(['[', ']', 'b', 'B', 'c', 'a', ' ', 'j', 'k', 'l', 'Escape'].map(k => keyAction(key(k), win)), ['prev', 'next', 'view', 'view', 'point', 'approve', 'play', 'back', 'pause', 'forward', 'close']);
  assert.strictEqual(keyAction(key('Enter'), win), null, 'Enter alone is a control\u2019s own');
  assert.strictEqual(keyAction(key('b', { altKey: true }), win), null);
  assert.strictEqual(keyAction(key('B', { shiftKey: true }), win), null, 'Shift and a letter is no shortcut');
  assert.strictEqual(keyAction(key('c', { ctrlKey: true }), win), null, 'Ctrl and C stays copy');
  assert.strictEqual(JUMP, 5);
  assert.deepStrictEqual([hintOf('commands', win), hintOf('commands', mac), hintOf('play', win), hintOf('close', win), hintOf('prev', win)], ['Ctrl K', '\u2318K', 'Space', 'Esc', '[']);
});

test('none while the person types in a field; Cmd or Ctrl and Enter and Escape still reach the page', () => {
  for (const t of [el('TEXTAREA'), el('INPUT', { type: 'text' }), el('INPUT', { type: 'search' }), el('SELECT'), el('DIV', { isContentEditable: true })]) {
    assert.ok(isTyping(t), t.tagName);
    for (const k of ['[', ']', 'b', 'c', 'a', ' ', 'j', 'k', 'l']) assert.strictEqual(keyAction(key(k, { target: t }), 'Win32'), null, `${k} in ${t.tagName}`);
    assert.strictEqual(keyAction(key('Enter', { target: t, ctrlKey: true }), 'Win32'), 'send');
    assert.strictEqual(keyAction(key('Escape', { target: t }), 'Win32'), 'close');
  }
  for (const t of [el('INPUT', { type: 'checkbox' }), el('BUTTON'), el('INPUT', { type: 'range' })]) assert.ok(!isTyping(t), t.tagName + ' is no field');
  // Space on a button, a link, a fold or the player's own controls is theirs
  for (const t of [el('BUTTON'), el('A'), el('SUMMARY'), el('MEDIA-PLAY-BUTTON')]) assert.strictEqual(keyAction(key(' ', { target: t }), 'Win32'), null, t.tagName);
  assert.strictEqual(keyAction(key('a', { isComposing: true }), 'Win32'), null, 'a key that composes a character is the field\u2019s');
});

test('the page runs them: the commands list every key but never a sign-off, and A from a script signs nothing', () => {
  const app = read('App.jsx');
  assert.match(app, /const id = keyAction\(e, platform\); if \(!id\) return;/);
  assert.match(app, /if \(document\.querySelector\('\.vault-wrap, dialog\.fb\[open\]'\) \|\| \(id !== 'commands' && \(pal \|\| document\.querySelector\('dialog\[open\], \.aim'\)\)\)\) return;/, 'the Vault, an open dialog or the crosshair takes its own keys');
  assert.match(app, /if \(!k\.mod && k\.key\.length === 1 && !\(e\.target && e\.target\.closest && e\.target\.closest\('#stage'\)\)\) return;/, 'a single key acts on the stage only (WCAG 2.1.4)');
  assert.match(app, /if \(id === 'approve' && !\(e && e\.isTrusted\)\) return;/, 'no event (a command) or a script\u2019s key: no sign-off');
  assert.match(read('keys.js'), /KEYS\.filter\(k => !\['commands', 'send', 'close', 'pause', 'approve'\]\.includes\(k\.id\)\)/, 'Looks good is no command');
  assert.ok(!commandList('Win32').some(c => /sign|approve|looks good/i.test(c.id + ' ' + c.label)), 'no command signs cards');
  assert.match(app, /if \(id === 'commands'\) return openPal\(\);/, 'Ctrl or Cmd and K still opens the palette, an extra with no key in the top bar');
  assert.match(app, /openPal = \(\) => \{ if \(pal\) return; const a = document\.activeElement; palFrom\.current = a && a !== document\.body \? a : null; setPal\(true\); \};/, 'and remembers where the focus was');
  assert.deepStrictEqual(KEYS.map(k => k.id), ['commands', 'send', 'prev', 'next', 'view', 'point', 'approve', 'play', 'back', 'pause', 'forward', 'close']);
  // the commands are Astryx's palette; nothing in it animates, since the keyboard opens it
  assert.match(read('Palette.jsx'), /from '@astryxdesign\/core\/CommandPalette'/);
  assert.match(read('point.css'), /dialog\.palette, dialog\.palette::backdrop, dialog\.palette \* \{ animation: none !important; transition: none !important; \}/);
  assert.doesNotMatch(read('point.css').replace(/\/\*[\s\S]*?\*\//g, ''), /animation:(?!\s*none)|transition:(?!\s*none)/, 'point.css animates nothing');
});

test('[ and ] go card by card from the one playing or last gone to, and stop at the ends', async () => {
  const { stepTo } = await import('../kit/studio/web/src/studio/board.js');
  const cards = [{ n: 1 }, { n: 2 }, { n: 3 }];
  assert.deepStrictEqual([stepTo(cards, 2, 1), stepTo(cards, 2, -1), stepTo(cards, 3, 1), stepTo(cards, 1, -1)], [3, 1, 3, 1]);
  assert.deepStrictEqual([stepTo(cards, null, 1), stepTo(cards, null, -1), stepTo(cards, 9, 1)], [1, 3, 1], 'with no card yet: ] the first, [ the last');
  assert.strictEqual(stepTo([], 1, 1), null);
});

test('Space plays on a card (an ARTICLE is no link), A and the brackets act on the focused card first, and the player keeps no C, J, K or L of its own', () => {
  assert.strictEqual(keyAction(key(' ', { target: el('ARTICLE') }), 'Win32'), 'play');
  assert.strictEqual(keyAction(key(' ', { target: el('ASIDE') }), 'Win32'), 'play');
  assert.strictEqual(keyAction(key(' ', { target: el('A') }), 'Win32'), null);
  const sb = read('Storyboard.jsx');
  assert.match(sb, /const curCard = \(\) => ready && b\.cards\.find\(c => c\.n === \(inFocus\(\) \?\? cur \?\? focused\.current\)\);/);
  assert.match(sb, /act\.ready\(c, true\)\.then\(ok => ok && S\.note\(`Card \$\{c\.n\}: looks good, signed\.`\)\)/, 'A says what it signed');
  assert.match(read('Watch.jsx'), /mc\.current\.setAttribute\('hotkeys', 'noc noj nok nol'\)/);
  assert.match(read('Palette.jsx'), /maxHeight="min\(480px, calc\(100dvh - 32px\)\)"/, 'the commands fit the window at 200% zoom');
});

// Members click and chat and do not run commands, so every command and key names the control on the page
// that does the same (click: its label and the file that draws it), and nothing on the page teaches a key
test('every command and key has a control on the page a member can click, and no text teaches the keys', () => {
  const all = [...commandList('Win32'), ...KEYS.filter(k => k.id !== 'commands')];
  assert.ok(all.length >= 20, String(all.length));
  for (const c of all) {
    assert.ok(c.click && c.click.label && c.click.in, `${c.id}: name the control that does it, or add one`);
    assert.ok(read(c.click.in).includes(c.click.label), `${c.id}: no "${c.click.label}" in ${c.click.in}`);
  }
  assert.ok(!read('TopBar.jsx').includes('cmdk'), 'the commands key is not in the top bar');
  for (const [file, says] of [['BoardCard.jsx', /A does it/], ['Storyboard.jsx', /\[ and \] first/], ['ChatRail.jsx', /sends from anywhere/]]) assert.ok(!says.test(read(file)), `${file} teaches a key`);
});
