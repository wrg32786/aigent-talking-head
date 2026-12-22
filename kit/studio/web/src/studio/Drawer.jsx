// The new Studio page's drawers: one at a time, on the right edge of the stage, never over the chat (under 901 px, a sheet
// from the bottom). Opened from the top bar or the commands; opened or closed from the keyboard, nothing animates (shell.css
// .instant). Escape closes it (App.jsx) and the focus goes back to what opened it. Connectors is the step-by-step page's
// own list (Keys.jsx), its Connect agent steps (Connect.jsx) and its Vault (Vault.jsx); Music and Effects list the kit's
// catalog; Teardowns is BankDrawer.jsx. A "use" puts a line in the chat box, unsent, and the drawer closes. An effect goes on
// a storyboard card: from its "Place on card" list (PlaceList.jsx), or dragged onto the card or one of its frames.
// In: d ({ id, instant, closing }), onClose(instant), onGone(), ask(text), the view (v), apply(view), the board (its music,
// its cards), reload(), which reads the board again, waiting (the effects on their cards, unsent) and place(id, card number)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Lightbox } from '@astryxdesign/core/Lightbox';
import { DRAWERS } from './shell.js';
import { Icon } from './icons.jsx';
import { call } from './store.jsx';
import { onToast, toast } from '../lib.jsx';
import { effectsOf, bedsOf, musicNow } from './drawers.js';
import { FX_TYPE, cardRows } from './place.js';
import { PlaceList, mayFocus } from './PlaceList.jsx';
import { BankDrawer } from './BankDrawer.jsx';
import { KeysBody } from '../Keys.jsx';
import { ConnectBody, Failed } from '../Connect.jsx';
import { Vault } from '../Vault.jsx';

// the kit's catalog, read once for the page (Effects and Music both list from it); a failed read is tried again on Try again
let catalog = null;
const loadCatalog = () => (catalog ||= call('/api/catalog').then(r => r.catalog || r).catch(e => { catalog = null; throw e; }));
function useCatalog() {
  const [cat, setCat] = useState(null), [err, setErr] = useState(''), [n, setN] = useState(0);
  useEffect(() => { let live = true; setErr(''); loadCatalog().then(c => live && setCat(c), e => live && setErr(e.message)); return () => { live = false; }; }, [n]);
  return [cat, err, () => setN(x => x + 1)];
}

// a preview moves only while its row is pointed at or focused, and never with reduced motion; otherwise its still
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function Effects({ ask, board, waiting, place, sheet }) {
  const [cat, err, retry] = useCatalog(), [q, setQ] = useState(''), [live, setLive] = useState(''), list = effectsOf(cat, q), rows = cardRows(board, waiting);
  // the list of cards takes the effects' place; on the way back the effects are where they were, with the focus on the same button
  const [pick, setPick] = useState(null), [big, setBig] = useState(null), from = useRef(null), top = useRef(null), box = () => top.current?.closest('.drawer-b');
  const open = x => { from.current = { id: x.id, y: box()?.scrollTop || 0 }; setPick(x); };
  useLayoutEffect(() => { const b = box(); if (!b || !from.current) return; b.scrollTop = pick ? 0 : from.current.y; if (!pick && mayFocus()) document.getElementById('place-' + from.current.id)?.focus({ preventScroll: true }); }, [pick]);
  useEffect(() => { if (pick && !rows.length) setPick(null); }, [pick, rows.length]); // the storyboard is being drawn again: back to the effects, and it stays there
  if (err) return <Failed what="the effects" err={err} retry={retry} />;
  if (!cat) return <p className="hint" role="status">Loading the effects</p>;
  return <><span ref={top} hidden />{pick && rows.length ? <PlaceList x={pick} rows={rows} place={n => place(pick.id, n)} ask={ask} back={() => setPick(null)} /> : <>
    <input type="search" className="find" placeholder="Find an effect" aria-label="Find an effect" aria-describedby="fx-hint" value={q} onChange={e => setQ(e.target.value)} />
    <p className="hint">{`All ${effectsOf(cat).length} effects are in this list. Click a picture to see it bigger.`}</p>
    <p className="hint" id="fx-hint">{!rows.length ? 'Choosing one puts it in the chat box.' : sheet ? 'Place one on a card of your storyboard.' : 'Place one on a card of your storyboard, or drag it onto the card or one of its frames.'} Nothing is sent until you press Send{rows.length ? ' to your agent' : ''}.</p>
    <p className="vh" role="status">{q ? `${list.length} ${list.length === 1 ? 'effect' : 'effects'}` : ''}</p>
    {list.length ? <><ul className="dlist fx-list">{list.map((x, i) => <li key={x.id} className="fx" draggable={rows.length > 0 && !sheet} onDragStart={e => { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData(FX_TYPE, x.id); e.dataTransfer.setData('text/plain', x.ask); }}
      onPointerEnter={e => { if (e.pointerType === 'mouse') setLive(x.id); }} onPointerLeave={() => setLive('')} onFocus={() => setLive(x.id)} onBlur={() => setLive('')}>
      <button type="button" className="fx-see" aria-label={`See ${x.name} bigger`} onClick={() => setBig(i)}>
        <img draggable={false} src={live === x.id && !still() ? x.src : x.still || x.src} alt="" loading="lazy" onError={e => { if (x.still && !e.currentTarget.src.endsWith(x.still)) e.currentTarget.src = x.still; }} /></button>
      <div><b>{x.name}</b><small>{x.label}</small>
        <button type="button" className="btn sm" id={'place-' + x.id} aria-describedby="fx-hint" onClick={() => (rows.length ? open(x) : ask(x.ask))}>{rows.length ? 'Place on card\u2026' : 'Use'}<span className="vh"> {x.name}</span></button></div>
    </li>)}</ul>
      {q ? null : <div className="fx-end"><p>That&rsquo;s all of them. Want one that isn&rsquo;t here?</p><button type="button" className="btn sm" onClick={() => ask('Make a new effect: ')}>Ask for a new effect</button></div>}
      {/* the sample plays big, over the page, with the ones before and after it; with reduced motion, its still */}
      {big != null && <Lightbox isOpen index={Math.min(big, list.length - 1)} onIndexChange={setBig} onOpenChange={o => { if (!o) setBig(null); }}
        media={list.map(x => ({ src: still() ? x.still || x.src : x.src, alt: `A sample of ${x.name}`, caption: <span className="lb-cap"><span><b>{x.name}</b>. {x.label}</span></span> }))} />}</>
      : <p className="hint">{q ? `No effect has “${q}” in its name or what it does. Try fewer words, or ask the chat for it.` : 'This kit has no effects yet. Ask the chat for one.'}</p>}
  </>}</>;
}

// One player for the drawer, so one bed plays at a time, the video's own music included; each bed has one Play button (one
// tab stop, and Escape still closes the drawer, which a native player's own controls keep for themselves)
// a file that will not play says so in the drawer's status line, and the way on
function usePlayer() {
  const el = useRef(null), [on, setOn] = useState(''), cur = useRef('');
  const failed = () => { setOn(''); if (cur.current) toast(`Could not play ${cur.current}. Ask the chat for other music.`, false); cur.current = ''; };
  const toggle = (id, src, title) => {
    const a = el.current; if (!a) return; if (on === id) { a.pause(); return; }
    cur.current = title; for (const v of document.querySelectorAll('#stage video, #stage audio')) v.pause(); a.src = src; a.play().then(() => { setOn(id); toast(''); }, e => { if (e && e.name === 'AbortError') return; failed(); }); // toast: a bed that plays clears an old "could not play"
  };
  // and the stage's video starting pauses the bed: one sound at a time
  useEffect(() => { const st = document.getElementById('stage'), stop = () => el.current?.pause(); st?.addEventListener('play', stop, true); return () => st?.removeEventListener('play', stop, true); }, []);
  return { on, toggle, audio: <audio ref={el} preload="none" onPause={() => setOn('')} onEnded={() => setOn('')} onError={failed} hidden /> };
}
const Play = ({ p, id, src, title }) => <button type="button" className="btn sm ghost" onClick={() => p.toggle(id, src, title)}>
  <Icon n={p.on === id ? 'pause' : 'play'} /><span>{p.on === id ? 'Pause' : 'Play'}</span><span className="vh"> {title}</span></button>;

function Music({ ask, board, reload }) {
  const [cat, err, retry] = useCatalog(), now = musicNow(board), beds = bedsOf(cat, board && board.music), p = usePlayer();
  return <>
    {p.audio}
    <section className="dsec" aria-labelledby="mu-now">
      <h3 id="mu-now">This video</h3>
      {board && board.failed ? <Failed what="this video's music" err={board.failed} retry={reload} /> : <div className="bed-h"><p><b>{now.title}</b>{now.line ? <span className="hint">, {now.line.toLowerCase()}</span> : null}</p>
        {now.file ? <Play p={p} id="now" src={now.file} title={now.title} /> : null}</div>}
      <button type="button" className="btn sm" onClick={() => ask('Change the music: ')}>Ask for other music</button>
    </section>
    <section className="dsec" aria-labelledby="mu-kit">
      <h3 id="mu-kit">Music in the kit</h3>
      {err ? <Failed what="the kit's music" err={err} retry={retry} /> : !cat ? <p className="hint" role="status">Loading the music</p> : <>
        <p className="hint" id="mu-hint">Play one to hear it. Use puts it in the chat box. Nothing is sent until you press Send.</p>
        {!beds.length ? <p className="hint">This kit has no music yet. Ask the chat for music.</p> : null}
        <ul className="dlist beds">{beds.map(b => <li key={b.id} className={b.on ? 'on' : undefined}>
          <p><b>{b.title}</b> <span className="hint">{b.line}</span>{b.on ? <> <span className="tag">On this video</span></> : null}</p>
          <div className="bed-btns"><Play p={p} id={b.id} src={b.file} title={b.title} />
            <button type="button" className="btn sm" aria-describedby="mu-hint" onClick={() => ask(b.ask)}>Use<span className="vh"> {b.title}</span></button></div>
        </li>)}</ul>
      </>}
    </section>
  </>;
}

// the page's view not here yet (Studio starting, or gone): read it again, or say so with Try again
function NoView({ apply }) {
  const [err, setErr] = useState(''), [n, setN] = useState(0);
  useEffect(() => { let live = true; setErr(''); call('/api/state').then(j => live && apply(j), e => live && setErr(e.message)); return () => { live = false; }; }, [n]);
  return <div className="drawer-b">{err ? <Failed what="your connectors" err={err} retry={() => setN(x => x + 1)} /> : <p className="hint" role="status">Loading your connectors</p>}</div>;
}

// the step-by-step page's Connectors list, its Connect agent steps in the same drawer, and its Vault over the page
function Connectors({ v, apply, close, ask }) {
  const [view, setView] = useState('keys'), [vault, setVault] = useState(null), back = useRef(null), moved = useRef(false), steps = view === 'connect';
  // the focus follows a move between the list and the steps: to Back, or to the button that opened the steps
  useEffect(() => { if (!moved.current) return; if (view === 'connect') back.current?.focus(); else document.getElementById('conn-agent-open')?.focus(); }, [view]);
  const go = to => { moved.current = true; setView(to); };
  if (!v) return <NoView apply={apply} />;
  // the list stays mounted under the steps, so what was typed in it is still there on the way back
  return <>
    {steps && <><div className="drawer-sub"><button type="button" className="btn sm ghost" ref={back} onClick={() => go('keys')}><Icon n="back" /><span>All connectors</span></button>
      <h3>Connect your agent</h3></div>
      <ConnectBody V={v} apply={apply} open /></>}
    <div className="conn-list" hidden={steps}>
      <KeysBody V={v} apply={apply} open close={e => close(!!e && e.detail === 0)} openConnect={() => go('connect')} openVault={() => setVault({ beat: null })} ask={ask} /></div>
    <Vault at={vault} close={() => setVault(null)} apply={apply} />
  </>;
}

// Under 901 px the drawer is a sheet over most of the page: what is behind it is inert, so the focus never lands under it.
// In a short window (shell.css: 480 px tall or less) the sheet covers the top bar too, so that goes inert as well
const SHEET = '(max-width: 900px)', FULL = '(max-width: 900px) and (max-height: 480px)';
function useMatch(q) {
  const [on, setOn] = useState(() => matchMedia(q).matches);
  useEffect(() => { const m = matchMedia(q), f = () => setOn(m.matches); f(); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, [q]);
  return on;
}
function useSheet() {
  const sheet = useMatch(SHEET), full = useMatch(FULL);
  // after every render: the stage's element can change under the sheet (its loading, failed and ready states)
  // (the focus in a pane that goes inert, as when the window turns narrow: the drawer's name takes it)
  useEffect(() => {
    const set = (q, on) => document.querySelectorAll(q).forEach(el => { el.inert = on; }), a = document.activeElement;
    const lost = sheet && a && a.closest && a.closest(full ? '#chat, #stage, .resizer, .topbar' : '#chat, #stage, .resizer');
    set('#chat, #stage, .resizer', sheet); set('.topbar', full); if (lost) document.getElementById('drawer-h')?.focus({ preventScroll: true });
    return () => { set('#chat, #stage, .resizer, .topbar', false); };
  });
  return sheet;
}

export function Drawer({ d, onClose, onGone, ask, v, apply, board, reload, waiting, place }) {
  const info = DRAWERS.find(x => x.id === d.id), h = useRef(null), sheet = useSheet(), [said, setSaid] = useState(null);
  // what the drawer's parts say (a key saved or refused, a folder picked, words copied) shows in the drawer itself,
  // where the person is: under 901 px the chat is behind the sheet (App.jsx sends toasts there only with no drawer open)
  useEffect(() => onToast(setSaid), []);
  useEffect(() => setSaid(null), [d.id]);
  useEffect(() => { if (!said || said.ok === false) return; const t = setTimeout(() => setSaid(null), 4000); return () => clearTimeout(t); }, [said]); // a done line goes; a failure stays
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, [d.id]);
  useEffect(() => { if (!d.closing) return; if (d.instant) return onGone(); const t = setTimeout(onGone, 160); return () => clearTimeout(t); }, [d.closing, d.instant, onGone]);
  return <>{sheet && <div className={'drawer-scrim' + (d.instant ? ' instant' : '') + (d.closing ? ' out' : '')} aria-hidden="true" onClick={() => onClose(false)} />}<div id="drawer" data-d={d.id} className={'drawer' + (d.instant ? ' instant' : '') + (d.closing ? ' out' : '')} role="dialog" aria-modal={sheet} aria-labelledby="drawer-h"
    onAnimationEnd={e => { if (d.closing && e.target === e.currentTarget) onGone(); }}>
    <div className="drawer-h"><h2 id="drawer-h" tabIndex={-1} ref={h}>{info.label}</h2>
      <button type="button" className="btn icon" aria-label={'Close ' + info.label} onClick={e => onClose(e.detail === 0)}><Icon n="x" /></button></div>
    {d.id === 'connectors' ? <Connectors v={v} apply={apply} close={onClose} ask={ask} />
      : <div className="drawer-b">{d.id === 'music' ? <Music ask={ask} board={board} reload={reload} /> : d.id === 'effects' ? <Effects ask={ask} board={board} waiting={waiting} place={place} sheet={sheet} /> : <BankDrawer ask={ask} />}</div>}
    {/* after the list, so what it says never moves the rows the person is reaching for */}
    <p className={'drawer-said' + (said && said.ok === false ? ' bad' : '')} role="status">{said && said.msg ? <span key={said.at}>{said.msg}</span> : ''}</p>
  </div></>;
}
