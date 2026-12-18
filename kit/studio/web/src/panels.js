// Resizable panels for the Studio pages: one bar between the chat and what sits beside it. Drag it, move it with the
// arrow keys (Home and End go to the ends), or double-click it (Enter on the keyboard) to go back to the default.
// The chat page (static/chat.html, not bundled) loads this file as /assets/panels.js; the step-by-step page and the new
// page (studio.html) get it in their bundles, so it has no imports and no React.
// The width of the chat is kept per browser in localStorage under studio.panels, in px. The page's CSS reads it as
// --chat-w and only on a wide page, so a narrow page keeps the layout it had.

export const KEY = 'studio.panels', WIDE = 901, STEP = 16;
// size: the default width of the chat. min: the narrowest it goes. rest: the width its neighbour always keeps.
// max: the widest it goes, for a neighbour that needs more than rest on a big screen.
// grow: 1 when the chat is left of the bar (dragging right widens it), -1 when it is right of it.
export const PANELS = {
  chat: { size: 380, min: 320, rest: 420, grow: 1 }, // the chat page: chat, then the Storyboard side
  // the step-by-step page: the steps, then the docked chat. From 1280px up the step bar names every step and needs
  // about 690px, so the chat stops at 480
  classic: { size: 340, min: 300, max: 480, rest: 560, grow: -1 },
  // the new Studio page (studio.html, behind ?ui=next): the chat is always there and never hides. It goes from 320 to
  // 560 px and the stage beside it always keeps 340 px
  studio: { size: 380, min: 320, max: 560, rest: 340, grow: 1 },
};
const FAR = 10000; // no screen is this wide: a saved size beyond it was not written by us

// the widest the chat may be in a row `width` px wide, and a size held between the two ends
export const maxOf = (id, width) => { const p = PANELS[id]; return Math.max(p.min, Math.min(p.max || FAR, Math.floor(width) - p.rest)); };
export const clamp = (id, size, width) => Math.min(Math.max(Math.round(size), PANELS[id].min), maxOf(id, width));
// what CSS gets: the same two ends, worked out by the browser, so a saved size still fits when the window shrinks
export const track = (id, size) => { const p = PANELS[id]; return `clamp(${p.min}px, ${size}px, ${p.max ? `min(${p.max}px, 100% - ${p.rest}px)` : `calc(100% - ${p.rest}px)`})`; };

const box = () => { try { return localStorage; } catch { return null; } };
const read = st => { try { const j = JSON.parse(st.getItem(KEY)); return j && typeof j === 'object' && !Array.isArray(j) ? j : {}; } catch { return {}; } };
// a saved size that is not ours (not a number, under the minimum, over the maximum or wider than any screen) gives the default
export function load(id, st = box()) {
  const v = read(st)[id], p = PANELS[id];
  return typeof v === 'number' && v >= p.min && v <= (p.max || FAR) ? v : p.size;
}
// size null forgets the saved size, so the default is back
export function save(id, size, st = box()) {
  const j = read(st);
  if (size == null) delete j[id]; else j[id] = size;
  try { if (Object.keys(j).length) st.setItem(KEY, JSON.stringify(j)); else st.removeItem(KEY); } catch {}
}

// Wire one bar. It sits between the two panels in their grid row. Returns a function that unwires it.
export function mount(bar, id, st = box(), win = window) {
  if (!bar) return;
  const p = PANELS[id], row = bar.parentElement, pane = p.grow > 0 ? bar.previousElementSibling : bar.nextElementSibling;
  const wide = win.matchMedia(`(min-width: ${WIDE}px)`);
  let size = load(id, st), drag = null;
  const width = () => row.getBoundingClientRect().width;
  const now = () => clamp(id, size, width()); // what is on screen: CSS holds a saved size inside a smaller window
  const show = () => {
    row.style.setProperty('--chat-w', track(id, size));
    bar.setAttribute('aria-valuemax', maxOf(id, width())); bar.setAttribute('aria-valuenow', now());
  };
  const set = v => { size = clamp(id, v, width()); show(); };
  const reset = () => { size = p.size; save(id, null, st); show(); };
  const drop = () => { if (drag && drag.moved) save(id, size, st); drag = null; };
  const on = {
    pointerdown: e => {
      if (e.button || !wide.matches) return;
      drag = { x: e.clientX, from: now(), moved: false };
      try { bar.setPointerCapture(e.pointerId); } catch {} // the drag goes on when the pointer leaves the bar
    },
    // no button held: the pointerup was missed (no pointer capture), so hovering must not go on resizing
    pointermove: e => { if (!drag) return; if (!e.buttons) return drop(); drag.moved = true; set(drag.from + p.grow * (e.clientX - drag.x)); },
    pointerup: drop, pointercancel: drop, lostpointercapture: drop,
    dblclick: () => { if (wide.matches) reset(); },
    // the arrows move the bar the way they point, so on the step-by-step page left makes the chat wider
    keydown: e => {
      if (!wide.matches || e.altKey || e.ctrlKey || e.metaKey) return; // Alt and left is the browser's Back
      const k = e.key, d = k === 'ArrowRight' ? STEP : k === 'ArrowLeft' ? -STEP : 0;
      if (k === 'Enter') reset();
      else if (d || k === 'Home' || k === 'End') { set(d ? now() + p.grow * d : k === 'Home' ? p.min : maxOf(id, width())); save(id, size, st); }
      else return;
      e.preventDefault(); e.stopPropagation(); // the key is ours: the recorder moves its teleprompter on the same arrows
    },
  };
  const attrs = { role: 'separator', tabindex: '0', 'aria-orientation': 'vertical', 'aria-label': 'Resize the chat', 'aria-valuemin': p.min,
    title: 'Drag or use the arrow keys to resize. Double-click or press Enter to reset.' };
  for (const k in attrs) bar.setAttribute(k, attrs[k]);
  if (pane && pane.id) bar.setAttribute('aria-controls', pane.id);
  for (const k in on) bar.addEventListener(k, on[k]);
  win.addEventListener('resize', show); // the widest it may be follows the window
  show();
  return () => { for (const k in on) bar.removeEventListener(k, on[k]); win.removeEventListener('resize', show); };
}

// React: <div className="resizer" ref={barRef('classic')} />. One function per bar, so a re-render never unwires a drag.
// Passing null (the bar unmounted, or the chat was put away) unwires the last mount, including the window resize listener.
const refs = {}, offs = {};
export const barRef = id => refs[id] || (refs[id] = bar => { offs[id]?.(); offs[id] = bar ? mount(bar, id) : null; });
