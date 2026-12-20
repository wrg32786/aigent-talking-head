// The new Studio page (studio.html), shown only behind the switch (/?ui=next, or STUDIO_UI=next for the server): the
// top bar, the chat as the permanent left pane, the bar that resizes it and the stage beside it. The chat never hides;
// the stage holds the storyboard from the next step on. The step-by-step page and the chat page are untouched.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { aigentTheme } from '../theme.js';
import { barRef } from '../panels.js';
import { DRAWERS, isCommands } from './shell.js';
import { useStudio } from './store.jsx';
import { TopBar } from './TopBar.jsx';
import { ChatRail } from './ChatRail.jsx';
import { Icon } from './icons.jsx';

// One drawer at a time, on the right edge of the stage, never over the chat. It says what it is for and gives a real
// way in until a later step fills it. instant: opened or closed from the keyboard, so nothing animates.
function Drawer({ d, onClose, onGone, onAsk }) {
  const info = DRAWERS.find(x => x.id === d.id), h = useRef(null);
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, [d.id]);
  useEffect(() => { if (!d.closing) return; if (d.instant) return onGone(); const t = setTimeout(onGone, 160); return () => clearTimeout(t); }, [d.closing, d.instant, onGone]);
  return <aside id="drawer" className={'drawer' + (d.instant ? ' instant' : '') + (d.closing ? ' out' : '')} role="dialog" aria-modal="false" aria-labelledby="drawer-h"
    onAnimationEnd={e => { if (d.closing && e.target === e.currentTarget) onGone(); }}>
    <div className="drawer-h"><h2 id="drawer-h" tabIndex={-1} ref={h}>{info.label}</h2>
      <button type="button" className="btn icon" aria-label={'Close ' + info.label} onClick={e => onClose(e.detail === 0)}><Icon n="x" /></button></div>
    <p>{info.says}</p>
    {info.link ? <a className="btn" href={info.link.href}>{info.link.label}</a>
      : <><button type="button" className="btn" onClick={() => onAsk(info.ask)}>Ask in the chat</button><p className="hint">Puts “{info.ask}” in the chat box. Nothing is sent until you press Send.</p></>}
  </aside>;
}

// the stage: the open video, and where its storyboard comes in the next step
function Stage({ v, online }) {
  const job = v && v.state && v.state.job;
  return <section className="stage" id="stage" aria-label="Storyboard">
    <div className="empty">
      <Icon n="film" />
      {/* offline first, then loading, then the open video: one message at a time */}
      <h2 id="stage-h">{!online ? 'Studio is not running' : !v ? 'Loading Studio' : job || 'No video yet'}</h2>
      {!online ? <p>Start Studio again and this page reconnects by itself.</p>
        : !v ? null
          : <p>{job ? 'The storyboard and the player come here in the next update. Until then, the chat does everything and the current page shows the storyboard.'
            : 'Say what the video is in the chat to start one. The storyboard shows here once there is a draft.'}</p>}
      {v && online && job ? <a className="btn" href="/chat">Open the current storyboard</a> : null}
    </div>
  </section>;
}

export function App() {
  const S = useStudio(), say = useRef(null), opener = useRef(null);
  const [text, setText] = useState(''), [drawer, setDrawer] = useState(null);
  const mode = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const focusSay = () => say.current?.focus({ preventScroll: true });
  // the button that opened a drawer gets the focus back when it closes; pressing it again closes it
  const openDrawer = (id, instant, from) => {
    if (drawer && drawer.id === id && !drawer.closing) return setDrawer({ ...drawer, closing: true, instant });
    opener.current = from; setDrawer({ id, instant });
  };
  const close = useCallback(instant => setDrawer(d => (d && !d.closing ? { ...d, closing: true, instant } : d)), []);
  const gone = useCallback(() => { setDrawer(null); opener.current?.focus?.({ preventScroll: true }); opener.current = null; }, []);
  // Ask in the chat: the question goes in the chat box, unsent, and the focus goes there when the drawer closes
  const ask = q => { setText(cur => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + q); opener.current = say.current; close(true); };
  // the commands key goes to the chat box until the palette comes (shell.js KEYS); Escape closes the drawer
  useEffect(() => {
    const onKey = e => {
      if (isCommands(e, navigator.platform)) { e.preventDefault(); focusSay(); }
      else if (e.key === 'Escape' && drawer && !drawer.closing) { e.preventDefault(); close(true); }
    };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  }, [drawer, close]);
  return <Theme theme={aigentTheme} mode={mode}>
    <div className="shell">
      <a className="skip" href="#say" onClick={e => { e.preventDefault(); focusSay(); }}>Skip to the chat box</a>
      <TopBar v={S.v} online={S.online} drawer={drawer && !drawer.closing ? drawer.id : null} onDrawer={openDrawer} onQuick={S.quick} onNew={S.newVideo} onCommands={focusSay} />
      <main className="row">
        <ChatRail v={S.v} online={S.online} notes={S.notes} send={S.send} text={text} setText={setText} sayRef={say} />
        <div className="resizer" ref={barRef('studio')} />
        <Stage v={S.v} online={S.online} />
        {drawer && <Drawer d={drawer} onClose={close} onGone={gone} onAsk={ask} />}
      </main>
    </div>
  </Theme>;
}
