// The chat of the new Studio page (studio.html) is the permanent left pane: it resizes from 320 to 560 px, the stage
// beside it always keeps 340 px, the default is 380 px and a double click or Enter goes back to it, all through the plain
// panels.js ('studio'), with no Chrome. And nothing on the page hides or collapses the chat: no control, no key, no rule.
// Run: node --test test/studio-shell-panels.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as P from '../kit/studio/web/src/panels.js';
import { DRAWERS, KEYS } from '../kit/studio/web/src/studio/shell.js';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), SRC = join(ROOT, 'kit', 'studio', 'web', 'src', 'studio');
const read = f => readFileSync(join(SRC, f), 'utf8');
const store = saved => { const m = new Map(saved === undefined ? [] : [[P.KEY, saved]]); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), get saved() { return m.get(P.KEY) ?? null; } }; };
// just enough of a page for mount(): the row, the bar, the chat before it and the stage after it
function page(width, saved) {
  const el = id => ({ id, attrs: {}, on: {}, css: {}, style: { setProperty(k, v) { this.owner.css[k] = v; } }, setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(k, f) { this.on[k] = f; }, removeEventListener(k) { delete this.on[k]; }, setPointerCapture() {} });
  const pg = { width, st: store(saved), row: el('row'), bar: el('bar'), chat: el('chat'), stage: el('stage') };
  for (const e of [pg.row, pg.bar]) e.style.owner = e;
  pg.row.getBoundingClientRect = () => ({ width: pg.width }); pg.bar.parentElement = pg.row; pg.bar.previousElementSibling = pg.chat; pg.bar.nextElementSibling = pg.stage;
  pg.win = { on: {}, matchMedia: () => ({ matches: true }), addEventListener(k, f) { this.on[k] = f; }, removeEventListener(k) { delete this.on[k]; } };
  pg.fire = (type, props = {}) => { const e = { button: 0, buttons: 1, clientX: 0, pointerId: 1, key: '', prevented: false, preventDefault() { this.prevented = true; }, stopPropagation() {}, ...props }; pg.bar.on[type](e); return e; };
  pg.now = () => +pg.bar.attrs['aria-valuenow'];
  P.mount(pg.bar, 'studio', pg.st, pg.win);
  return pg;
}

test('the new page: 380 px by default, from 320 to 560 px, and the stage always keeps 340 px', () => {
  assert.deepStrictEqual(P.PANELS.studio, { size: 380, min: 320, max: 560, rest: 340, grow: 1 });
  assert.strictEqual(P.load('studio', store()), 380);
  for (const w of [901, 1024, 1280, 1440, 1920, 2560]) {
    assert.strictEqual(P.clamp('studio', P.load('studio', store()), w), 380, 'the default at ' + w);
    assert.strictEqual(P.maxOf('studio', w), 560, 'the widest at ' + w); assert.strictEqual(P.clamp('studio', 99999, w), 560);
    assert.strictEqual(P.clamp('studio', 0, w), 320, 'the narrowest at ' + w);
  }
  // from 660 px, where both minimums fit, the stage never gets less than 340 px, whatever the chat asks for
  for (let w = 660; w <= 2560; w++) assert.ok(w - P.clamp('studio', 99999, w) >= 340, 'the stage at ' + w);
  // the browser holds the same two ends, so a saved size still fits a smaller window; the page's CSS starts there
  assert.strictEqual(P.track('studio', 380), 'clamp(320px, 380px, min(560px, 100% - 340px))');
  assert.ok(read('shell.css').includes(`var(--chat-w, ${P.track('studio', 380)})`), 'shell.css starts at the panels.js default');
  // a saved size outside the two ends is not ours: the default
  for (const [saved, want] of [['{"studio":560}', 560], ['{"studio":320}', 320], ['{"studio":561}', 380], ['{"studio":319}', 380], ['{"studio":"500"}', 380], ['{"chat":500}', 380]]) assert.strictEqual(P.load('studio', store(saved)), want, saved);
  assert.strictEqual(P.load('chat', store('{"studio":500}')), 380, 'the chat page keeps its own size');
});

test('the bar: drag, arrows, Home and End stop at 320 and 560 px; a double click or Enter resets to 380 and forgets', () => {
  const pg = page(1440);
  assert.strictEqual(pg.bar.attrs.role, 'separator'); assert.strictEqual(pg.bar.attrs['aria-label'], 'Resize the chat'); assert.strictEqual(pg.bar.attrs['aria-controls'], 'chat');
  assert.deepStrictEqual([pg.bar.attrs['aria-valuemin'], pg.bar.attrs['aria-valuenow'], pg.bar.attrs['aria-valuemax']], ['320', '380', '560']);
  assert.strictEqual(pg.row.css['--chat-w'], 'clamp(320px, 380px, min(560px, 100% - 340px))');
  pg.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(pg.now(), 396); assert.strictEqual(pg.st.saved, '{"studio":396}');
  pg.fire('keydown', { key: 'End' }); assert.strictEqual(pg.now(), 560); pg.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(pg.now(), 560, 'not over 560');
  pg.fire('keydown', { key: 'Home' }); assert.strictEqual(pg.now(), 320); pg.fire('keydown', { key: 'ArrowLeft' }); assert.strictEqual(pg.now(), 320, 'not under 320');
  const e = pg.fire('keydown', { key: 'Enter' }); assert.ok(e.prevented); assert.strictEqual(pg.now(), 380); assert.strictEqual(pg.st.saved, null, 'Enter forgets the saved size');
  pg.fire('pointerdown', { clientX: 380 }); pg.fire('pointermove', { clientX: 5000 }); assert.strictEqual(pg.now(), 560, 'dragging stops at 560');
  pg.fire('pointermove', { clientX: -100 }); assert.strictEqual(pg.now(), 320, 'and at 320'); pg.fire('pointermove', { clientX: 480 }); pg.fire('pointerup');
  assert.strictEqual(pg.st.saved, '{"studio":480}'); pg.fire('dblclick'); assert.strictEqual(pg.now(), 380); assert.strictEqual(pg.st.saved, null, 'a double click forgets it too');
  // a small window: the widest the chat goes leaves the stage its 340 px
  const small = page(900); small.fire('keydown', { key: 'End' }); assert.strictEqual(small.now(), 560); assert.ok(900 - small.now() >= 340);
  const tiny = page(700); tiny.fire('keydown', { key: 'End' }); assert.strictEqual(tiny.now(), 360); assert.strictEqual(tiny.bar.attrs['aria-valuemax'], '360');
});

test('nothing hides or collapses the chat: no control, no key, no rule', () => {
  const app = read('App.jsx'), files = readdirSync(SRC).filter(f => /\.(jsx?|css)$/.test(f)), all = files.map(read).join('\n');
  // the chat is drawn once, always: never behind a condition
  assert.strictEqual(app.split('<ChatRail ').length, 2, 'one chat'); assert.doesNotMatch(app, /(&&|\?|:)\s*<ChatRail/, 'never drawn only sometimes');
  assert.strictEqual(app.split("barRef('studio')").length, 2, 'one bar, which only resizes');
  // the top bar opens four drawers, none of them the chat, and the keys do not touch it
  assert.deepStrictEqual(DRAWERS.map(d => d.id), ['connectors', 'music', 'effects', 'teardowns']);
  assert.deepStrictEqual(Object.keys(KEYS), ['commands', 'send', 'newLine', 'closeDrawer']);
  // no words or state for putting it away (the step-by-step page keeps studio.chat = away; this page has none)
  assert.doesNotMatch(all, /\b(hide|collapse|minimi[sz]e|put away|close)\b[^\n'"`]{0,24}\bchat\b|\bchat\b[^\n'"`]{0,24}\b(hide|hidden|collapse|minimi[sz]e|away)\b/i);
  assert.doesNotMatch(all, /studio\.chat|chatAway|setOpen|aria-expanded=\{[^}]*chat/i);
  // and no rule hides the chat pane or shrinks it to nothing at any width
  const css = read('shell.css').replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) if (/\.chat\b/.test(sel)) assert.doesNotMatch(body, /display:\s*none|visibility:\s*hidden|(^|;)\s*(width|max-width|flex-basis):\s*0|transform|clip/, sel.trim());
});
