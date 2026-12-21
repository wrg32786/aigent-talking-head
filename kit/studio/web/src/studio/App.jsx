// The new Studio page (studio.html), shown only behind the switch (/?ui=next, or STUDIO_UI=next for the server): the
// top bar, the chat as the permanent left pane, the bar that resizes it and the stage beside it. The chat never hides;
// the stage holds the storyboard and the video (Storyboard.jsx). The step-by-step page and the chat page are untouched.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { aigentTheme } from '../theme.js';
import { barRef } from '../panels.js';
import { DRAWERS, hasDraft } from './shell.js';
import { useStudio, call } from './store.jsx';
import { KEYS, keyAction, hintOf } from './keys.js';
import { routeOf } from './point.js';
import { TopBar } from './TopBar.jsx';
import { ChatRail } from './ChatRail.jsx';
import { Icon } from './icons.jsx';
import { Storyboard } from './Storyboard.jsx';
import { Palette } from './Palette.jsx';
import { ChatCards } from './ChatCards.jsx';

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

export function App() {
  const S = useStudio(), say = useRef(null), opener = useRef(null);
  const [text, setText] = useState(''), [drawer, setDrawer] = useState(null), [pal, setPal] = useState(false), [pinned, setPinned] = useState(null), [editorMode, setMode] = useState(null);
  const boardKeys = useRef({}), sendRef = useRef(null), platform = navigator.platform;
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
  // the storyboard's Ask buttons: the question goes in the chat box, unsent, and the focus goes there
  const askChat = q => { setText(cur => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + q); focusSay(); };
  // a point on the picture sent from the picture, or with the words of the chat box when it was pinned there
  const sendPoint = async (route, body) => { const r = await call(route, body); if (r && r.state) S.apply(r); if (r && r.via === 'agent' && !(r.agent && r.agent.listening)) S.note('Queued for the agent. It is not listening right now; it reads this when it next checks.'); return r; };
  // a point pinned to the chat box, with any words typed beside it; focus: the chat box takes the focus
  // One point waits in the chat box at a time: pointing again first says so (Watch.jsx), so a new point never replaces it
  const pointWaits = () => { S.note('A point already waits in the chat box. Send it, or take it out, before you point again.'); showSay(); };
  // the chat box comes into view with its chip, then takes the focus (on a phone the column may be scrolled away from it)
  const showSay = () => { say.current?.closest('.composer')?.scrollIntoView({ block: 'nearest' }); focusSay(); };
  const pin = (p, words, focus = true) => { setPinned(p); if (words) setText(cur => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + words); if (focus) showSay(); };
  const sendPinned = async words => { try { await sendPoint(...routeOf(pinned, words)); setPinned(null); return true; } catch (e) { S.note('Could not send: ' + e.message); return false; } };
  // The commands, as the palette lists them; the keys do the same (keys.js). Signing cards is never one of them.
  const draft = hasDraft(S.v), commands = useMemo(() => [
    ...(draft ? [{ id: 'quick', label: 'Quick render' }] : []), { id: 'new', label: 'New video' },
    ...DRAWERS.map(d => ({ id: 'drawer:' + d.id, label: 'Open ' + d.label })), { id: 'chat', label: 'Go to the chat box' },
    ...KEYS.filter(k => !['commands', 'send', 'close', 'pause', 'approve'].includes(k.id)).map(k => ({ id: k.id, label: k.says, hint: hintOf(k.id, platform) })),
  ], [draft, platform]); // one list while it stays the same: a new one runs the palette's search again
  const run = (id, e) => {
    if (id === 'commands') return setPal(true);
    if (id === 'send') return sendRef.current && sendRef.current();
    if (id === 'quick') return S.quick();
    if (id === 'new') return S.newVideo();
    if (id === 'chat') return focusSay();
    if (id.startsWith('drawer:')) return openDrawer(id.slice(7), true, document.querySelector('.btn.cmdk')); // the palette is gone by the time it closes
    if (id === 'approve' && !(e && e.isTrusted)) return; // only the person's own key signs; a script's, or a command, never does
    const f = boardKeys.current[id]; if (f) f();
  };
  // The page's keys. None while the person types in a field (keys.js), and none while a dialog of its own is open (the
  // commands, the enlarged frame): those take their own keys. Escape closes the drawer; everything else closes itself.
  useEffect(() => {
    const onKey = e => {
      if (e.defaultPrevented) return;
      const id = keyAction(e, platform); if (!id) return;
      if (id === 'close') { if (drawer && !drawer.closing) { e.preventDefault(); close(true); } else if (boardKeys.current.unpoint && boardKeys.current.unpoint()) e.preventDefault(); return; }
      if (id !== 'commands' && (pal || document.querySelector('dialog[open], .aim'))) return; // the commands, the enlarged frame or the crosshair take their own keys
      const k = KEYS.find(x => x.id === id); if (!k.mod && k.key.length === 1 && !(e.target && e.target.closest && e.target.closest('#stage'))) return; // a single key acts on the stage only
      e.preventDefault(); run(id, e);
    };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  });
  return <Theme theme={aigentTheme} mode={mode}>
    <div className="shell">
      <a className="skip" href="#say" onClick={e => { e.preventDefault(); focusSay(); }}>Skip to the chat box</a>
      <TopBar v={S.v} online={S.online} drawer={drawer && !drawer.closing ? drawer.id : null} onDrawer={openDrawer} onQuick={S.quick} onNew={S.newVideo} onCommands={() => setPal(true)} />
      <main className="row">
        <ChatRail v={S.v} online={S.online} notes={S.notes} send={S.send} text={text} setText={setText} sayRef={say} pinned={pinned} unpin={() => { setPinned(null); focusSay(); }} sendPinned={sendPinned} sendRef={sendRef}
          cards={<ChatCards v={S.v} editorMode={editorMode} note={S.note} apply={S.apply} ask={askChat} done={focusSay} />} />
        <div className="resizer" ref={barRef('studio')} />
        <Storyboard S={S} ask={askChat} keysRef={boardKeys} onPin={pin} send={sendPoint} onMode={setMode} pinWaiting={!!pinned} onPinWaiting={pointWaits} />
        {drawer && <Drawer d={drawer} onClose={close} onGone={gone} onAsk={ask} />}
      </main>
      {/* closed with the focus nowhere (the box it came from is gone): the chat box takes it, once the dialog has handed it back */}
      <Palette open={pal} onOpenChange={o => { setPal(o); if (!o) setTimeout(() => { if (document.activeElement === document.body) focusSay(); }, 60); }} commands={commands} run={run} />
    </div>
  </Theme>;
}
