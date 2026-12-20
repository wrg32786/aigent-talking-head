// Resizable panels (kit/studio/web/src/panels.js), with no Chrome and no server: the default gives the chat less room
// than the old layout, a size is held between its two ends, it is saved and read back, a saved size that is not ours
// gives the default, the bar is wired for the pointer and the keyboard on a stand-in page, a narrow page ignores it,
// and both Studio pages (static/chat.html and the step-by-step page) carry the bar and use it only on a wide page.
// Run: node tests/studio-panels.test.mjs   (npm run check runs it)
import assert from 'assert';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), WEB = join(ROOT, 'kit', 'studio', 'web'), PUB = join(ROOT, 'kit', 'studio', 'public');
const P = await import('../kit/studio/web/src/panels.js');
const read = f => readFileSync(f, 'utf8');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok ' + name); };

// localStorage, and just enough of a page for mount(): a row with the two panels and the bar between them. Each element
// keeps its own styles, and only the row (as wide as the page) and the 12 px bar can be measured, so a size written on
// the wrong element or a width read from the wrong one fails here, not only in Chrome
const store = (saved) => { const m = new Map(saved === undefined ? [] : [[P.KEY, saved]]); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, get saved() { return m.has(P.KEY) ? m.get(P.KEY) : null; } }; };
function page(id, rowWidth, { wide = true, saved } = {}) {
  const st = store(saved), el = (elId, rect) => { const e = { id: elId, attrs: {}, on: {}, css: {}, captured: null,
    style: { setProperty: (k, v) => { e.css[k] = v; } }, setAttribute(k, v) { this.attrs[k] = String(v); },
    addEventListener(k, f) { this.on[k] = f; }, removeEventListener(k, f) { if (this.on[k] === f) delete this.on[k]; },
    setPointerCapture(pid) { this.captured = pid; }, getBoundingClientRect: rect }; return e; };
  const pg = { st, width: rowWidth, row: el('row', () => ({ width: pg.width })), bar: el('bar', () => ({ width: 12 })), before: el(id === 'chat' ? 'chatcol' : 'main'), after: el(id === 'chat' ? 'side' : 'chat'), queries: [] };
  pg.bar.parentElement = pg.row; pg.bar.previousElementSibling = pg.before; pg.bar.nextElementSibling = pg.after;
  pg.win = { on: {}, matchMedia: q => { pg.queries.push(q); return { get matches() { return pg.wide; } }; }, addEventListener(k, f) { this.on[k] = f; }, removeEventListener(k, f) { if (this.on[k] === f) delete this.on[k]; } };
  pg.wide = wide;
  pg.fire = (type, props = {}) => { const e = { button: 0, buttons: 1, clientX: 0, pointerId: 7, key: '', prevented: false, stopped: false, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; }, ...props }; pg.bar.on[type](e); return e; };
  pg.size = () => +/^clamp\(\d+px, (-?[\d.e+]+)px, /.exec(pg.row.css['--chat-w'])[1]; // the size the page was given
  pg.now = () => +pg.bar.attrs['aria-valuenow'];                                        // the size that shows
  pg.off = P.mount(pg.bar, id, st, pg.win);
  return pg;
}

t('the default favors the storyboard: the chat gets clearly less than the old 1 to 1.25 split at every desktop width', () => {
  assert.strictEqual(P.KEY, 'studio.panels');
  assert.deepStrictEqual(Object.keys(P.PANELS), ['chat', 'classic', 'studio'], 'studio: the new page, its rules in test/studio-shell-panels.test.mjs');
  for (const w of [1024, 1280, 1366, 1440, 1536, 1728, 1920, 2560]) {
    const old = Math.max(340, w / 2.25), now = P.clamp('chat', P.load('chat', store()), w);
    assert.strictEqual(now, 380, 'the chat page chat is 380 px wide at ' + w);
    assert.ok(now <= old - 70, `at ${w} the chat was ${Math.round(old)} px and is ${now}`);
    assert.ok(w - now >= w * 0.62, `at ${w} the storyboard gets ${w - now} px, more than 62% of the row`);
  }
  // the step-by-step page: the docked chat was 380 px (340 up to 1180 px wide), now 340 everywhere
  assert.strictEqual(P.load('classic', store()), 340);
  assert.ok(/--chat: 380px/.test(read(join(WEB, 'src', 'studio.css'))), 'the old width is still the fallback in studio.css');
});

t('a size is held between the minimum of the chat and the room its neighbour keeps', () => {
  assert.strictEqual(P.clamp('chat', 100, 1440), 320); assert.strictEqual(P.clamp('chat', 320, 1440), 320);
  assert.strictEqual(P.clamp('chat', 5000, 1440), 1020); assert.strictEqual(P.maxOf('chat', 1440), 1020);
  assert.strictEqual(P.clamp('chat', 400.4, 1440), 400, 'whole pixels');
  assert.strictEqual(P.clamp('classic', 0, 1440), 300); assert.strictEqual(P.clamp('classic', 5000, 1000), 440, 'a small window: the steps keep 560 px');
  assert.strictEqual(P.clamp('classic', 5000, 1440), 480, 'a big window: the docked chat stops at 480 px'); assert.strictEqual(P.maxOf('classic', 2560), 480);
  assert.strictEqual(P.clamp('chat', -Infinity, 1440), 320); assert.strictEqual(P.clamp('chat', Infinity, 1440), 1020);
  // a row too narrow for both: the chat keeps its minimum, it never goes under it
  assert.strictEqual(P.maxOf('chat', 600), 320); assert.strictEqual(P.clamp('chat', 500, 600), 320); assert.strictEqual(P.clamp('classic', 500, 0), 300);
  // the two ends fit every page that is wide enough to show the bar, and both sides stay usable there
  for (const [id, p] of Object.entries(P.PANELS)) {
    assert.ok(p.min + p.rest <= P.WIDE - 20, id + ': both minimums fit a 901 px window with a scrollbar');
    // the new page's stage keeps 340 px (its storyboard comes later); the two pages of today keep 420
    assert.ok(p.min >= 300 && p.rest >= (id === 'studio' ? 340 : 420), id + ': messages and the message box fit the chat, the board fits its side');
    assert.ok(p.size >= p.min && p.size <= P.maxOf(id, 1024), id + ': the default fits a small laptop');
  }
  // the step-by-step page names every step in its step bar from 1280 px up: with the widest chat the steps still get 690 px
  // of a 1280 px window that has a scrollbar
  assert.ok(1265 - P.maxOf('classic', 1265) >= 690);
  // CSS gets the same two ends, so the browser holds a saved size inside a smaller window by itself
  assert.strictEqual(P.track('chat', 380), 'clamp(320px, 380px, calc(100% - 420px))');
  assert.strictEqual(P.track('classic', 400), 'clamp(300px, 400px, min(480px, 100% - 560px))');
});

t('a size is saved per browser under studio.panels and read back; a reset forgets it', () => {
  const st = store();
  assert.strictEqual(P.load('chat', st), 380); assert.strictEqual(st.saved, null, 'reading saves nothing');
  P.save('chat', 452, st); assert.strictEqual(st.saved, '{"chat":452}'); assert.strictEqual(P.load('chat', st), 452);
  assert.strictEqual(P.load('classic', st), 340, 'the other page keeps its own size');
  P.save('classic', 400, st); assert.deepStrictEqual(JSON.parse(st.saved), { chat: 452, classic: 400 });
  P.save('chat', null, st); assert.strictEqual(st.saved, '{"classic":400}'); assert.strictEqual(P.load('chat', st), 380);
  P.save('classic', null, st); assert.strictEqual(st.saved, null, 'nothing left, so the key goes');
  // something another version keeps beside ours is left alone
  const other = store('{"future":{"a":1},"chat":500}'); P.save('chat', 600, other); assert.deepStrictEqual(JSON.parse(other.saved), { future: { a: 1 }, chat: 600 });
});

t('a saved size that is not ours gives the default, and nothing throws', () => {
  for (const bad of ['', 'not json', '{', 'null', 'true', '42', '"380"', '[380]', '{"chat":"500"}', '{"chat":null}', '{"chat":true}', '{"chat":[500]}', '{"chat":{}}',
    '{"chat":12}', '{"chat":319}', '{"chat":0}', '{"chat":-400}', '{"chat":0.3}', '{"chat":1e999}', '{"chat":-1e999}', '{"chat":10001}', '{"other":500}']) {
    assert.strictEqual(P.load('chat', store(bad)), 380, 'saved as ' + bad);
  }
  assert.strictEqual(P.load('chat', store('{"chat":320}')), 320); assert.strictEqual(P.load('chat', store('{"chat":10000}')), 10000);
  assert.strictEqual(P.load('classic', store('{"classic":480}')), 480); assert.strictEqual(P.load('classic', store('{"classic":481}')), 340, 'over the widest the docked chat goes');
  // a browser that refuses storage: the default, and a save is dropped without an error
  const refuses = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('denied'); } };
  assert.strictEqual(P.load('chat', refuses), 380); P.save('chat', 400, refuses); P.save('chat', null, refuses);
  assert.strictEqual(P.load('chat', null), 380); P.save('chat', 400, null);
  const full = store('{"chat":400}'); full.setItem = () => { throw new Error('quota'); }; P.save('chat', 500, full); assert.strictEqual(P.load('chat', full), 400);
  // a save over rubbish leaves clean data
  const junk = store('not json'); P.save('chat', 410, junk); assert.strictEqual(junk.saved, '{"chat":410}');
  // on the page: a bad saved size shows the default and the bar still works
  const pg = page('chat', 1440, { saved: '{"chat":"wide"}' }); assert.strictEqual(pg.size(), 380); pg.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(pg.st.saved, '{"chat":396}');
});

t('the bar is a focusable separator that says where it is', () => {
  const pg = page('chat', 1440);
  assert.deepStrictEqual(pg.bar.attrs, { role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Resize the chat', 'aria-valuemin': '320', 'aria-valuemax': '1020', 'aria-valuenow': '380',
    'aria-controls': 'chatcol', title: 'Drag or use the arrow keys to resize. Double-click or press Enter to reset.' });
  assert.deepStrictEqual(pg.row.css, { '--chat-w': 'clamp(320px, 380px, calc(100% - 420px))' });
  assert.deepStrictEqual(pg.queries, ['(min-width: 901px)']);
  const cl = page('classic', 1440, { saved: '{"classic":400}' });
  assert.strictEqual(cl.bar.attrs['aria-controls'], 'chat', 'on the step-by-step page the chat is the panel after the bar');
  assert.deepStrictEqual([cl.bar.attrs['aria-valuemin'], cl.bar.attrs['aria-valuenow'], cl.bar.attrs['aria-valuemax']], ['300', '400', '480']);
  assert.strictEqual(cl.row.css['--chat-w'], 'clamp(300px, 400px, min(480px, 100% - 560px))', 'the saved size is on the page at once');
  assert.strictEqual(P.mount(null, 'chat', store(), cl.win), undefined, 'no bar, nothing to wire');
});

t('dragging resizes live, stops at both ends and saves when the pointer lets go', () => {
  const pg = page('chat', 1440);
  pg.fire('pointerdown', { clientX: 381 }); assert.strictEqual(pg.bar.captured, 7, 'the pointer is captured, so the drag goes on outside the bar');
  pg.fire('pointermove', { clientX: 481 }); assert.strictEqual(pg.size(), 480); assert.strictEqual(pg.now(), 480); assert.strictEqual(pg.st.saved, null, 'not saved on every move');
  pg.fire('pointermove', { clientX: 9000 }); assert.strictEqual(pg.size(), 1020, 'the storyboard keeps its 420 px');
  pg.fire('pointermove', { clientX: -50 }); assert.strictEqual(pg.size(), 320, 'the chat keeps its 320 px');
  pg.fire('pointermove', { clientX: 453 }); pg.fire('pointerup'); assert.strictEqual(pg.st.saved, '{"chat":452}');
  pg.fire('lostpointercapture'); pg.fire('pointermove', { clientX: 900 }); assert.strictEqual(pg.size(), 452, 'the drag is over');
  // a click with no move saves nothing; neither does another mouse button
  const b = page('chat', 1440); b.fire('pointerdown', { clientX: 380 }); b.fire('pointerup'); assert.strictEqual(b.st.saved, null);
  b.fire('pointerdown', { clientX: 380, button: 2 }); b.fire('pointermove', { clientX: 600 }); b.fire('pointerup'); assert.strictEqual(b.size(), 380); assert.strictEqual(b.st.saved, null);
  // a cancelled touch keeps what was dragged so far
  b.fire('pointerdown', { clientX: 380 }); b.fire('pointermove', { clientX: 420 }); b.fire('pointercancel'); assert.strictEqual(b.st.saved, '{"chat":420}');
  // the step-by-step page: the chat is right of the bar, so dragging left makes it wider
  const cl = page('classic', 1440); cl.fire('pointerdown', { clientX: 1100 }); cl.fire('pointermove', { clientX: 1000 }); assert.strictEqual(cl.size(), 440);
  cl.fire('pointermove', { clientX: 0 }); assert.strictEqual(cl.size(), 480, 'the docked chat stops at 480 px'); cl.fire('pointermove', { clientX: 1300 }); assert.strictEqual(cl.size(), 300); cl.fire('pointerup');
  assert.strictEqual(cl.st.saved, '{"classic":300}');
  // a page that cannot capture the pointer still starts the drag
  const old = page('chat', 1440); old.bar.setPointerCapture = () => { throw new Error('NotFoundError'); }; old.fire('pointerdown', { clientX: 380 }); old.fire('pointermove', { clientX: 390 }); assert.strictEqual(old.size(), 390);
  // and when its pointerup goes unseen, the next move with no button held ends the drag, so hovering does not resize
  old.fire('pointermove', { clientX: 420, buttons: 0 }); assert.strictEqual(old.size(), 390); assert.strictEqual(old.st.saved, '{"chat":390}', 'what was dragged is kept');
  old.fire('pointermove', { clientX: 450 }); assert.strictEqual(old.size(), 390, 'the drag is over');
});

t('the keyboard moves a focused bar: arrows by 16 px, Home and End to the ends, and every move is saved', () => {
  const pg = page('chat', 1440);
  let e = pg.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(pg.size(), 396); assert.ok(e.prevented); assert.strictEqual(pg.st.saved, '{"chat":396}');
  assert.ok(e.stopped, 'a key the bar used does not reach the page as well (the recorder moves its teleprompter on the arrows)');
  pg.fire('keydown', { key: 'ArrowLeft' }); pg.fire('keydown', { key: 'ArrowLeft' }); assert.strictEqual(pg.size(), 364);
  e = pg.fire('keydown', { key: 'Home' }); assert.strictEqual(pg.size(), 320); assert.ok(e.prevented, 'Home does not scroll the page');
  pg.fire('keydown', { key: 'ArrowLeft' }); assert.strictEqual(pg.size(), 320, 'not under the minimum');
  e = pg.fire('keydown', { key: 'End' }); assert.strictEqual(pg.size(), 1020); assert.ok(e.prevented); assert.strictEqual(pg.st.saved, '{"chat":1020}');
  pg.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(pg.size(), 1020, 'not over the maximum');
  for (const key of ['Tab', 'a', ' ', 'ArrowUp', 'ArrowDown', 'Escape']) { e = pg.fire('keydown', { key }); assert.ok(!e.prevented && !e.stopped, key + ' is left to the page'); assert.strictEqual(pg.size(), 1020); }
  // browser shortcuts stay the browser's: Alt and left is Back
  for (const mod of ['altKey', 'ctrlKey', 'metaKey']) for (const key of ['ArrowLeft', 'Home', 'Enter']) { e = pg.fire('keydown', { key, [mod]: true }); assert.ok(!e.prevented && !e.stopped, mod + ' ' + key); assert.strictEqual(pg.size(), 1020); }
  e = pg.fire('keydown', { key: 'ArrowLeft', shiftKey: true }); assert.strictEqual(pg.size(), 1004, 'Shift changes nothing');
  // the arrows move the bar the way they point: on the step-by-step page left makes the chat on the right wider
  const cl = page('classic', 1440); cl.fire('keydown', { key: 'ArrowLeft' }); assert.strictEqual(cl.size(), 356); cl.fire('keydown', { key: 'ArrowRight' }); cl.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(cl.size(), 324);
  cl.fire('keydown', { key: 'Home' }); assert.strictEqual(cl.size(), 300); cl.fire('keydown', { key: 'End' }); assert.strictEqual(cl.size(), 480); assert.strictEqual(cl.st.saved, '{"classic":480}');
  const small = page('classic', 960); small.fire('keydown', { key: 'End' }); assert.strictEqual(small.size(), 400, 'in a small window the steps keep their 560 px');
});

t('a double click, or Enter on a focused bar, goes back to the default and forgets the saved size', () => {
  const pg = page('chat', 1440, { saved: '{"chat":700,"classic":400}' }); assert.strictEqual(pg.size(), 700);
  pg.fire('dblclick'); assert.strictEqual(pg.size(), 380); assert.strictEqual(pg.now(), 380); assert.strictEqual(pg.st.saved, '{"classic":400}', 'only this bar is reset');
  pg.fire('keydown', { key: 'End' }); const e = pg.fire('keydown', { key: 'Enter' }); assert.ok(e.prevented); assert.strictEqual(pg.size(), 380); assert.strictEqual(pg.st.saved, '{"classic":400}');
  // the two clicks of a double click save nothing of their own
  const b = page('chat', 1440, { saved: '{"chat":500}' }); for (let i = 0; i < 2; i++) { b.fire('pointerdown', { clientX: 500 }); b.fire('pointerup'); } b.fire('dblclick'); assert.strictEqual(b.st.saved, null);
  assert.strictEqual(P.load('chat', b.st), 380, 'and the next load is the default');
});

t('a saved size wider than the window is held by the page, kept for a bigger window, and moves from what shows', () => {
  const pg = page('chat', 1100, { saved: '{"chat":900}' });
  assert.strictEqual(pg.size(), 900, 'the saved size stays; the CSS clamp shows 680'); assert.strictEqual(pg.now(), 680); assert.strictEqual(pg.bar.attrs['aria-valuemax'], '680');
  pg.width = 1440; pg.win.on.resize(); assert.strictEqual(pg.now(), 900, 'a bigger window shows it again'); assert.strictEqual(pg.bar.attrs['aria-valuemax'], '1020'); assert.strictEqual(pg.st.saved, '{"chat":900}');
  pg.width = 1100; pg.win.on.resize(); pg.fire('keydown', { key: 'ArrowLeft' }); assert.strictEqual(pg.size(), 664, 'one step from the 680 on screen, not from 900');
  pg.fire('pointerdown', { clientX: 664 }); pg.fire('pointermove', { clientX: 654 }); pg.fire('pointerup'); assert.strictEqual(pg.st.saved, '{"chat":654}');
});

t('a narrow page does not use the saved size: the bar ignores the pointer and the keys, and nothing is saved or reset', () => {
  const pg = page('chat', 800, { wide: false, saved: '{"chat":500}' });
  pg.fire('pointerdown', { clientX: 400 }); pg.fire('pointermove', { clientX: 300 }); pg.fire('pointerup'); assert.strictEqual(pg.bar.captured, null); assert.strictEqual(pg.size(), 500);
  for (const key of ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Enter']) { const e = pg.fire('keydown', { key }); assert.ok(!e.prevented, key); }
  pg.fire('dblclick'); assert.strictEqual(pg.size(), 500); assert.strictEqual(pg.st.saved, '{"chat":500}', 'the size saved on a wide page is still there for the next wide page');
  // the same page made wide again works at once
  pg.width = 1440; pg.wide = true; pg.fire('keydown', { key: 'ArrowRight' }); assert.strictEqual(pg.size(), 516);
  assert.strictEqual(P.WIDE, 901, 'the breakpoint the step-by-step page already docks its chat at');
});

t('unwiring removes every listener, and React gets one ref function per bar', () => {
  const pg = page('chat', 1440);
  assert.deepStrictEqual(Object.keys(pg.bar.on).sort(), ['dblclick', 'keydown', 'lostpointercapture', 'pointercancel', 'pointerdown', 'pointermove', 'pointerup']);
  assert.deepStrictEqual(Object.keys(pg.win.on), ['resize']);
  pg.off(); assert.deepStrictEqual(pg.bar.on, {}); assert.deepStrictEqual(pg.win.on, {});
  assert.strictEqual(P.barRef('classic'), P.barRef('classic'), 'the same function on every render, so a re-render never unwires a drag');
  assert.notStrictEqual(P.barRef('classic'), P.barRef('chat'));
  const ref = P.barRef('classic');
  globalThis.window = pg.win; // barRef uses the real window; the stand-in is that window in this test
  try {
    ref(pg.bar);
    assert.ok(pg.win.on.resize, 'mounting through the ref wires the window');
    ref(null);
    assert.deepStrictEqual(pg.bar.on, {}); assert.deepStrictEqual(pg.win.on, {}, 'putting the chat away unwires the window too');
  } finally { delete globalThis.window; }
});

// every place `needle` is used in a stylesheet sits inside an @media (min-width: 901px) block
function onlyWide(sheet, needle, what) {
  const css = sheet.replace(/\/\*[\s\S]*?\*\//g, ''), wide = [], re = new RegExp(`@media \\(min-width: ?${P.WIDE}px\\)[^{]*\\{`, 'g');
  for (let m; (m = re.exec(css));) { let i = re.lastIndex, depth = 1; while (depth && i < css.length) { if (css[i] === '{') depth++; else if (css[i] === '}') depth--; i++; } wide.push([m.index, i]); }
  let at = css.indexOf(needle), seen = 0;
  for (; at >= 0; at = css.indexOf(needle, at + 1)) { seen++; assert.ok(wide.some(([a, b]) => at > a && at < b), `${what}: "${needle}" is used outside a ${P.WIDE} px media query`); }
  assert.ok(seen, `${what}: "${needle}" is not there`);
}

t('the chat page: the bar sits between the chat and the storyboard side, and only a wide window uses it', () => {
  const html = read(join(WEB, 'static', 'chat.html')), css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  assert.match(html, /<\/section>\s*<div id="resizer" class="resizer"><\/div>\s*<section id="side">/, 'between #chatcol and #side');
  assert.ok(html.includes(`<script type="module" blocking="render">import{mount}from'/assets/panels.js';mount(document.getElementById('resizer'),'chat')</script>`), 'wired before the first paint, so a saved size never jumps');
  assert.ok(html.indexOf("from'/assets/panels.js'") < html.indexOf('</head>'), 'in the head, where it can hold the first paint');
  // before the script runs the page already has the default, written exactly as panels.js writes it
  assert.ok(css.includes(`main{grid-template-columns:var(--chat-w,${P.track('chat', P.PANELS.chat.size)}) 0 minmax(0,1fr)}`), 'the CSS default is the default in panels.js');
  // a narrow window keeps the two columns it had: the old rule is untouched and everything new is behind the media query
  assert.ok(css.includes('main{flex:1;display:grid;grid-template-columns:minmax(340px,1fr) minmax(420px,1.25fr);min-height:0}'), 'the old two columns are still the base rule');
  assert.ok(css.includes('.resizer{display:none}'), 'no bar unless the window is wide');
  for (const needle of ['--chat-w', '.resizer{display:block', '.resizer:', '#tabs,#ask{flex-wrap:wrap}']) onlyWide(css, needle, 'chat.html');
  assert.ok(/\.resizer\{display:block[^}]*touch-action:none[^}]*\}/.test(css), 'a finger drags the bar instead of scrolling the page');
  assert.ok(/\.resizer\{display:block[^}]*cursor:col-resize/.test(css) && /\(pointer:coarse\)\{\.resizer\{width:28px[;}]/.test(css), 'easy to grab: 12 px for a mouse, 28 px for a finger');
  assert.ok(/\.resizer:hover::after,\.resizer:active::after,\.resizer:focus-visible::after\{/.test(css), 'the grip lights up on hover, while dragging and on keyboard focus');
  assert.ok(css.includes('.resizer:focus-visible{outline:2px solid transparent;') && /\(forced-colors:active\)\{\.resizer::after\{background:CanvasText[;}]/.test(css), 'high contrast still shows the focus mark and the grip');
  assert.ok(css.includes('@media (min-width:901px) and (prefers-reduced-motion:reduce){.resizer::after{transition:none}}'));
});

t('the step-by-step page: the bar is drawn only while the chat is docked, and only a wide page uses it', () => {
  const app = read(join(WEB, 'src', 'App.jsx')), css = read(join(WEB, 'src', 'panels.css'));
  assert.match(app, /<\/main>\s*(\{\/\*[^*]*\*\/\}\s*)?\{!chatAway && <div className="resizer" ref=\{barRef\('classic'\)\} \/>\}\s*<Chat /, 'between the steps and the chat, and gone with the chat');
  assert.ok(app.includes("import { barRef } from './panels.js';"));
  assert.ok(read(join(WEB, 'src', 'main.jsx')).includes("import './panels.css';"));
  // Close, the chat button and the phone sheet are as they were
  assert.ok(app.includes("localStorage.getItem('studio.chat') !== 'open'") && app.includes("localStorage.setItem('studio.chat', 'away')") && app.includes("<div className={'layout' + (chatAway ? ' nochat' : '')}>"));
  assert.ok(/^\.resizer \{ display: none; \}$/m.test(css), 'no bar unless the page is wide');
  for (const needle of ['--chat-w', '.layout', '.resizer { display: block', '.resizer:']) onlyWide(css, needle, 'panels.css');
  assert.ok(css.includes('.layout:not(.nochat) { grid-template-columns: minmax(0, 1fr) 0 var(--chat-w, var(--chat)); }'), 'the chat track is the saved size; with the chat away the layout is the old one');
  assert.ok(!css.includes(':has('), 'no :has(): a browser without it would drop the columns and still draw the bar');
  assert.ok(css.includes('.resizer:focus-visible { outline: 2px solid transparent;') && /\(forced-colors: active\) \{ \.resizer::after \{ background: CanvasText;/.test(css), 'high contrast still shows the focus mark and the grip');
  assert.ok(/\.resizer \{ display: block;[^}]*position: sticky;[^}]*touch-action: none;/.test(css) && /\(pointer: coarse\) \{ \.resizer \{ width: 28px; \} \}/.test(css));
  assert.ok(/\.resizer:hover::after, \.resizer:active::after, \.resizer:focus-visible::after \{[^}]*var\(--primary\)/.test(css), 'the accent of both themes');
  // the resize logic lives in its own small file; the big files only call it
  assert.ok(read(join(WEB, 'src', 'panels.js')).split('\n').length < 150);
  assert.strictEqual(app.split('barRef(').length, 2, 'App.jsx: one import and one line');
  assert.ok(!/panels|barRef/.test(read(join(WEB, 'src', 'Chat.jsx'))), 'Chat.jsx is untouched');
});

t('the build: panels.js is an entry of its own that keeps every export, for the chat page to load', () => {
  const vite = read(join(WEB, 'vite.config.mjs'));
  assert.ok(/panels: 'src\/panels\.js'/.test(vite) && /preserveEntrySignatures: 'exports-only'/.test(vite));
});

// the built file is checked last: it is an ES module inside a CommonJS package, so it is read as text and loaded from a data: URL
{
  const built = await import('data:text/javascript;base64,' + Buffer.from(read(join(PUB, 'assets', 'panels.js'))).toString('base64'));
  t('the built page: /assets/panels.js exports what chat.html imports and holds the same sizes as the source', () => {
    const stale = 'kit/studio/public is older than kit/studio/web/src/panels.js: run npm run studio:build';
    assert.strictEqual(typeof built.mount, 'function', stale); assert.strictEqual(typeof built.barRef, 'function', stale);
    assert.deepStrictEqual(built.PANELS, P.PANELS, stale); assert.deepStrictEqual([built.KEY, built.WIDE, built.STEP], [P.KEY, P.WIDE, P.STEP], stale);
    const pub = read(join(PUB, 'chat.html')), app = read(join(PUB, 'assets', 'app.js'));
    assert.ok(pub.includes("import{mount}from'/assets/panels.js'") && pub.includes('<div id="resizer" class="resizer"></div>'), 'kit/studio/public/chat.html is built from the source page');
    assert.ok(/from\s*["']\.\/panels\.js["']/.test(app), 'the step-by-step page loads the same file, not a copy');
    assert.ok(read(join(PUB, 'index.html')).includes('href="/assets/panels.js"'));
  });
}

t('the docs and the Studio skill say the bar is there', () => {
  for (const f of ['docs/chat-first.md', 'docs/studio.md', 'skills/aigent-studio/SKILL.md']) {
    const md = read(join(ROOT, f)); assert.ok(/drag/i.test(md) && /double-click/i.test(md) && /browser/i.test(md), f + ' says drag, double-click to reset, remembered in the browser');
  }
});

t('no em dashes in the new files', () => {
  for (const f of [join(WEB, 'src', 'panels.js'), join(WEB, 'src', 'panels.css'), join(WEB, 'static', 'chat.html'), fileURLToPath(import.meta.url)]) assert.ok(!/\u2014/.test(read(f)), f);
});

console.log(`\n${n} checks passed`);
