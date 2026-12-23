// The new Studio page (studio.html), shown only behind the switch (/?ui=next, or STUDIO_UI=next for the server): the
// top bar, the chat as the permanent left pane, the bar that resizes it and the stage beside it. The chat never hides;
// the stage holds the storyboard and the video (Storyboard.jsx). The step-by-step page and the chat page are untouched.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { aigentTheme } from '../theme.js';
import { barRef } from '../panels.js';
import { onToast, toast } from '../lib.jsx';
import { hasDraft, busy } from './shell.js';
import { useStudio, call } from './store.jsx';
import { KEYS, keyAction, commandList } from './keys.js';
import { routeOf } from './point.js';
import { queuedSaid } from './thread.js';
import { nameOf, waitSaid } from './place.js';
import { usePlace } from './usePlace.jsx';
import { TopBar } from './TopBar.jsx';
import { ChatRail, tell } from './ChatRail.jsx';
import { Storyboard } from './Storyboard.jsx';
import { Drawer } from './Drawer.jsx';
import { Palette } from './Palette.jsx';
import { ChatCards } from './ChatCards.jsx';
import { Shelf } from './Shelf.jsx';
import { modeOf } from './cards.js';
import { useAdd, DropCue } from './useAdd.jsx';
import { RecordPanel } from './RecordPanel.jsx';
import { losesEdit } from './files.js';

export function App() {
  const S = useStudio(), say = useRef(null), opener = useRef(null);
  const [text, setText] = useState(''), [drawer, setDrawer] = useState(null), [pal, setPal] = useState(false), [pinned, setPinned] = useState(null), [board, setBoard] = useState(null);
  const boardKeys = useRef({}), sendRef = useRef(null), platform = navigator.platform;
  const mode = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  const focusSay = () => say.current?.focus({ preventScroll: true }), editorMode = modeOf(board);
  // the commands remember where the focus was, so a drawer they open gives it back there
  const palFrom = useRef(null), openPal = () => { if (pal) return; const a = document.activeElement; palFrom.current = a && a !== document.body ? a : null; setPal(true); };
  // the step-by-step page's parts in the Connectors drawer say what happened in a toast; here it is a line in the chat
  useEffect(() => onToast(t => { if (t.msg && !document.getElementById('drawer')) S.note(t.msg); }), [S.note]); // an open drawer says it itself
  // the button that opened a drawer gets the focus back when it closes; pressing it again closes it
  const openDrawer = (id, instant, from) => {
    if (drawer && drawer.id === id && !drawer.closing) { opener.current = from; return setDrawer({ ...drawer, closing: true, instant }); }
    opener.current = from; setDrawer({ id, instant: instant || !!drawer }); // from one drawer to another: nothing slides
  };
  const close = useCallback(instant => setDrawer(d => (d && !d.closing ? { ...d, closing: true, instant } : d)), []);
  // under 901 px the drawer is a sheet over an inert page: what acts behind it closes the sheet first, then acts (true if so)
  const behind = then => { if (!drawer || drawer.closing || !matchMedia('(max-width: 900px)').matches) return false; opener.current = { focus: then }; close(true); return true; };
  // the focus moves once the drawer is gone: under 901 px the panes behind its sheet are inert until it is (Drawer.jsx)
  const back = useRef(null);
  const gone = useCallback(() => { back.current = opener.current; opener.current = null; setDrawer(null); }, []);
  // (an opener that is gone by then, a field in the Vault: the commands button)
  useEffect(() => { if (drawer || !back.current) return; const to = back.current; back.current = null; (to.isConnected === false ? document.getElementById('say') : to)?.focus?.({ preventScroll: true }); }, [drawer]);
  // Ask in the chat: the question goes in the chat box, unsent, and the focus goes there when the drawer closes
  const ask = q => { setText(cur => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + q); opener.current = { focus: () => showSay() }; close(true); };
  // the storyboard's Ask buttons: the question goes in the chat box, unsent, and the focus goes there
  const askChat = q => { setText(cur => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + q); focusSay(); };
  // a point on the picture sent from the picture, or with the words of the chat box when it was pinned there
  const post = async (route, body) => { const r = await call(route, body); if (r && r.state) S.apply(r); return r; };
  const queued = r => { const q = queuedSaid(r); if (q) S.note(q); };
  const sendPoint = async (route, body) => { const r = await post(route, body); queued(r); return r; };
  // a point pinned to the chat box, with any words typed beside it; focus: the chat box takes the focus
  // One point waits in the chat box at a time: pointing again first says so (Watch.jsx), so a new point never replaces it
  const pointWaits = () => { S.note('A point already waits in the chat box. Send it, or take it out, before you point again.'); showSay(); };
  // the chat box comes into view with its chip, then takes the focus (on a phone the column may be scrolled away from it)
  const showSay = () => { say.current?.closest('.composer')?.scrollIntoView({ block: 'nearest' }); focusSay(); };
  // focus false: the box on the picture closed by itself, so the thread says where the point and the words went
  const pin = (p, words, focus = true) => { setPinned(p); if (words) setText(cur => (cur.trim() ? cur.replace(/\s*$/, '\n') : '') + words); if (focus) showSay(); else S.note('Your point and the words you typed wait in the chat box. Send them from there.'); };
  const sendPinned = async words => { try { await sendPoint(...routeOf(pinned, words)); setPinned(null); return true; } catch (e) { S.note('Could not send: ' + e.message); return false; } };
  // An effect waits on its storyboard card, one per card, until Send to your agent over the chat box (usePlace.jsx). Chosen in
  // the drawer's list, the drawer closes: beside the chat, the card comes into view and its words take the focus; under 901 px
  // the line with Send to your agent does. Dropped on a card, the drawer stays for the next one
  const reload = () => boardKeys.current.retry && boardKeys.current.retry(), P = usePlace({ v: S.v, board, post, queued, note: S.note, reload });
  const waitsOn = (id, n) => P.waiting.find(r => r.n === n && r.id !== id && !r.going), refuse = n => toast(`Card ${n} is locked. Untick Lock on it first.`);
  const placeOn = (id, n) => {
    const said = waitSaid({ id, n }, waitsOn(id, n)); if (!P.place(id, n)) return; close(true);
    opener.current = { focus: () => {
      const phone = matchMedia('(max-width: 900px)').matches, words = !phone && document.getElementById('fx-' + n), bar = document.getElementById('waits');
      if (phone) S.note(said); else tell(said); // on a phone the card is out of sight, so the chat says where it waits
      if (words) { words.closest('.bcard').scrollIntoView({ block: 'nearest' }); words.focus(); } else if (bar) { bar.scrollIntoView({ block: 'nearest' }); bar.querySelector('p').focus({ preventScroll: true }); } else showSay();
    } };
  };
  const takeOff = r => { P.remove(r.key); tell(`Took ${nameOf(r.id)} off card ${r.n}. Put it back is on the card.`); };
  const drop = (id, n, at) => { if (P.place(id, n, at)) toast(waitSaid({ id, n }, waitsOn(id, n))); };
  const add = useAdd({ addFile: S.addFile, note: S.note, behind, done: focusSay, loses: losesEdit(S.v) });
  // The recorder lies over the storyboard until it is closed. A running take is never closed over; closed, the focus goes back
  // to the button that opened it
  const [rec, setRec] = useState(false), live = useRef(null), recFrom = useRef(null);
  const openRec = async (from, script) => {
    try { await (script ? S.prompter(...script) : S.needVideo()); } catch (e) { return S.note((script ? 'Teleprompter: ' : '') + e.message); }
    recFrom.current = from; if (rec) document.getElementById('rec-h')?.focus(); else setRec(true);
  };
  const closeRec = () => { if (live.current) return S.note(live.current.phase === 'saving' ? 'The take is being saved. Close the recorder after that.' : 'Stop the take first, then close the recorder.'); setRec(false); };
  const wasRec = useRef(false);
  useEffect(() => { if (wasRec.current && !rec) { const f = recFrom.current; (f && f.isConnected ? f : document.getElementById('rec'))?.focus(); } wasRec.current = rec; }, [rec]);
  const read = (text, title) => { const a = document.activeElement; return openRec(a === document.body ? null : a, [text, title]); };
  // from the Teardowns drawer, which closes: the recorder has the focus once the drawer is gone
  const readFrom = (text, title) => { opener.current = { focus: () => read(text, title) }; close(true); };
  // The commands, as the palette lists them (keys.js): one list for the page, so the palette's search never runs again under the person
  const commands = useMemo(() => commandList(platform), [platform]);
  const run = (id, e) => {
    if (id === 'commands') return openPal();
    // a sheet closes first; then it runs as the page is, and the focus that had nowhere to go goes to the chat box
    if (!id.startsWith('drawer:') && behind(() => { runNow.current(id, e); if (document.activeElement === document.body) showSay(); })) return;
    if (id === 'send') return sendRef.current && sendRef.current();
    if (id === 'quick') return !hasDraft(S.v) ? S.note('Quick render needs a draft first. Ask for one in the chat.') : busy(S.v) ? S.note('Studio is busy with a task. Quick render can start when it ends.') : S.quick();
    // a take belongs to the video it was started in, from its countdown on
    if (id === 'new' && live.current) { live.hold(); return S.note(live.current.phase === 'saving' ? 'The take is being saved. Start a new video after that.' : 'Stop the take first, then start a new video.'); }
    if (id === 'new') return S.newVideo();
    if (id === 'chat') return focusSay();
    if (id.startsWith('drawer:')) {
      // Open, never close: the drawer already open just takes the focus. The focus comes back to where the person was before
      // the commands, unless that was inside a drawer, which is gone by then
      if (drawer && drawer.id === id.slice(7) && !drawer.closing) return document.getElementById('drawer-h')?.focus();
      const f = palFrom.current; return openDrawer(id.slice(7), true, f && f.isConnected && !f.closest('#drawer') ? f : document.getElementById('say'));
    }
    if (id === 'approve' && !(e && e.isTrusted)) return; // only the person's own key signs; a script's, or a command, never does
    const f = boardKeys.current[id]; if (f) f();
  };
  const runNow = useRef(run); runNow.current = run;
  // The page's keys. None while the person types in a field (keys.js), and none while a dialog of its own is open (the
  // commands, the enlarged frame): those take their own keys. Escape closes the drawer; everything else closes itself.
  useEffect(() => {
    const onKey = e => {
      if (e.defaultPrevented) return;
      const id = keyAction(e, platform); if (!id) return;
      if (id === 'close') { if (document.querySelector('.vault-wrap, dialog[open]')) return; // the Vault or a dialog over the page closes itself (asked of the page: opening an item in it can leave the focus nowhere)
        if (drawer && !drawer.closing) {
          e.preventDefault(); const a = document.activeElement; // the focus is somewhere else on the page: it stays there
          if (a && a !== document.body && !a.closest('#drawer')) opener.current = null; close(true);
        } else if (boardKeys.current.unpoint && boardKeys.current.unpoint()) e.preventDefault(); return; }
      if (document.querySelector('.vault-wrap, dialog.fb[open]') || (id !== 'commands' && (pal || document.querySelector('dialog[open], .aim')))) return; // the Vault, the commands, the enlarged frame or the crosshair take their own keys
      const k = KEYS.find(x => x.id === id); if (!k.mod && k.key.length === 1 && !(e.target && e.target.closest && e.target.closest('#stage'))) return; // a single key acts on the stage only
      e.preventDefault(); run(id, e);
    };
    document.addEventListener('keydown', onKey); return () => document.removeEventListener('keydown', onKey);
  });
  return <Theme theme={aigentTheme} mode={mode}>
    <div className="shell">
      <a className="skip" href="#say" onClick={e => { e.preventDefault(); if (!behind(showSay)) focusSay(); }}>Skip to the chat box</a>
      <TopBar v={S.v} online={S.online} drawer={drawer && !drawer.closing ? drawer.id : null} onDrawer={openDrawer} onQuick={() => run('quick')} onNew={() => run('new')} />
      <main className="row">
        <ChatRail v={S.v} online={S.online} notes={S.notes} send={S.send} text={text} setText={setText} sayRef={say} pinned={pinned} unpin={() => { setPinned(null); focusSay(); }} sendPinned={sendPinned} sendRef={sendRef} place={P} note={S.note} add={add} read={read} rec={{ on: rec, toggle: from => (rec ? closeRec() : openRec(from)) }}
          cards={<ChatCards v={S.v} editorMode={editorMode} note={S.note} apply={S.apply} ask={askChat} done={focusSay} />}
          shelf={<Shelf v={S.v} note={S.note} apply={S.apply} ask={askChat} done={focusSay} />} />
        <div className="resizer" ref={barRef('studio')} />
        <Storyboard S={S} ask={askChat} keysRef={boardKeys} onPin={pin} send={sendPoint} onBoard={setBoard} pinWaiting={!!pinned} onPinWaiting={pointWaits} place={{ ...P, drop, refuse, takeOff }} />
        {rec && <RecordPanel live={live} onClose={closeRec} takes={S.v && S.v.state.takes} loses={losesEdit(S.v)} />}
        {drawer && <Drawer d={drawer} onClose={close} onGone={gone} ask={ask} read={readFrom} v={S.v} apply={S.apply} board={P.board} reload={reload} waiting={P.waiting} place={placeOn} />}
      </main>
      <DropCue A={add} />
      {/* closed with the focus nowhere (the box it came from is gone): the chat box takes it, once the dialog has handed it back */}
      <Palette open={pal} onOpenChange={o => { setPal(o); if (!o) setTimeout(() => { if (document.activeElement === document.body) focusSay(); }, 60); }} commands={commands} run={run} />
    </div>
  </Theme>;
}
