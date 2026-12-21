// The new Studio page's top bar, one row: New video, the four drawers and the commands key on the left; the render
// status and Quick render, the page's one primary button, on the right. The space between them takes up a status that
// grows, so the buttons on the left never move. What it holds and what the status says come from shell.js.
import { useEffect, useRef, useState } from 'react';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { DRAWERS, QUICK_TIP, NO_DRAFT_TIP, keyHint, status, busy, hasDraft } from './shell.js';
import { Icon } from './icons.jsx';

// the time now, once a second while a task runs, so the status shows how long it has taken
function useNow(on) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [on]);
  return now;
}
// under 1024 px the drawer buttons show their icon only, and their name shows as a tooltip on hover and focus
function useNarrow() {
  const q = '(max-width: 1023px)', [narrow, setNarrow] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), on = () => setNarrow(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  return narrow;
}

// keyboard: a click with detail 0 came from Enter or Space, and opens its drawer with no animation
export function TopBar({ v, online, drawer, onDrawer, onQuick, onNew, onCommands }) {
  const running = busy(v), now = useNow(running), st = status(v, now, online), hint = keyHint(navigator.platform), narrow = useNarrow();
  const [starting, setStarting] = useState(false), draft = hasDraft(v), off = running || starting || !draft;
  const quick = async () => { if (off) return; setStarting(true); try { await onQuick(); } finally { setStarting(false); } };
  // its height, as it wraps on a phone: a drawer's sheet stops below it (shell.css --top-h)
  const bar = useRef(null);
  useEffect(() => { const h = bar.current; if (!h || typeof ResizeObserver !== 'function') return; const ro = new ResizeObserver(() => document.documentElement.style.setProperty('--top-h', h.offsetHeight + 'px')); ro.observe(h); return () => ro.disconnect(); }, []);
  return <header className="topbar" ref={bar}>
    <h1 className="brand">Studio</h1>
    <button type="button" className="btn new" onClick={onNew} title="Start a new video. The last one is saved."><Icon n="plus" /><span>New video</span></button>
    <div className="tools" role="group" aria-label="Drawers">
      {DRAWERS.map(d => <Tooltip key={d.id} content={d.label} placement="below" isEnabled={narrow}>
        <button type="button" className="btn tool" aria-expanded={drawer === d.id} aria-controls={drawer === d.id ? 'drawer' : undefined}
          onClick={e => onDrawer(d.id, e.detail === 0, e.currentTarget)}><Icon n={d.icon} /><span className="lbl">{d.label}</span></button>
      </Tooltip>)}
    </div>
    <button type="button" className="btn cmdk" aria-label={`Commands, ${hint}`} aria-keyshortcuts={hint === '⌘K' ? 'Meta+K' : 'Control+K'}
      title="Commands, by name, with their keys" onClick={onCommands}><Icon n="search" /><kbd>{hint}</kbd></button>
    <span className="grow" />
    <p className={'status ' + st.tone} role="status" title={st.title}><span>{st.text}</span>{st.time ? <span className="time" aria-hidden="true">{st.time}</span> : null}</p>
    <Tooltip content={draft ? QUICK_TIP : NO_DRAFT_TIP} placement="below" alignment="end">
      <button type="button" id="quick" className="btn primary" aria-disabled={off || undefined} onClick={quick}>Quick render</button>
    </Tooltip>
  </header>;
}
