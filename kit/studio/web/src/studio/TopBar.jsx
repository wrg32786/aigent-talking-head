// The new Studio page's top bar, one row: New video, the four drawers, the commands key, the render status and Quick
// render, the page's one primary button. What it holds and what the status says come from shell.js.
import { useEffect, useState } from 'react';
import { Tooltip } from '@astryxdesign/core/Tooltip';
import { DRAWERS, QUICK_TIP, keyHint, status, busy } from './shell.js';
import { Icon } from './icons.jsx';

// the time now, once a second while a task runs, so the status shows how long it has taken
function useNow(on) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!on) return; setNow(Date.now()); const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [on]);
  return now;
}

// keyboard: a click with detail 0 came from Enter or Space, and opens its drawer with no animation
export function TopBar({ v, online, drawer, onDrawer, onQuick, onNew, onCommands }) {
  const running = busy(v), now = useNow(running), st = status(v, now, online), hint = keyHint(navigator.platform);
  const [starting, setStarting] = useState(false), off = running || starting;
  const quick = async () => { if (off) return; setStarting(true); try { await onQuick(); } finally { setStarting(false); } };
  return <header className="topbar">
    <h1 className="brand">Studio</h1>
    <button type="button" className="btn new" onClick={onNew} title="Start a new video. The last one is saved."><Icon n="plus" /><span>New video</span></button>
    <span className="grow" />
    <div className="tools" role="group" aria-label="Drawers">
      {DRAWERS.map(d => <button key={d.id} type="button" className="btn tool" title={d.label} aria-expanded={drawer === d.id} aria-controls={drawer === d.id ? 'drawer' : undefined}
        onClick={e => onDrawer(d.id, e.detail === 0, e.currentTarget)}><Icon n={d.icon} /><span className="lbl">{d.label}</span></button>)}
    </div>
    <button type="button" className="btn cmdk" aria-label={`Commands, ${hint}`} aria-keyshortcuts={hint === '⌘K' ? 'Meta+K' : 'Control+K'}
      title="Commands. Until the command palette arrives, this goes to the chat box." onClick={onCommands}><Icon n="search" /><kbd>{hint}</kbd></button>
    <p className={'status ' + st.tone} role="status" title={st.title}><span>{st.text}</span>{st.time ? <span className="time" aria-hidden="true">{st.time}</span> : null}</p>
    <Tooltip content={QUICK_TIP} placement="below" alignment="end">
      <button type="button" id="quick" className="btn primary" aria-disabled={off || undefined} onClick={quick}>Quick render</button>
    </Tooltip>
  </header>;
}
