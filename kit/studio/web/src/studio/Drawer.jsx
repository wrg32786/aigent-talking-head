// The new Studio page's drawers: one at a time, on the right edge of the stage, never over the chat (under 901 px, a sheet
// from the bottom). Opened from the top bar or the commands; opened or closed from the keyboard, nothing animates (shell.css
// .instant). Escape closes it (App.jsx) and the focus goes back to what opened it. Connectors is the step-by-step page's
// own list (Keys.jsx), its Connect agent steps (Connect.jsx) and its Vault (Vault.jsx); Music and Effects list the kit's
// catalog; Teardowns is BankDrawer.jsx. A "use" puts a line in the chat box, unsent, and the drawer closes.
// In: d ({ id, instant, closing }), onClose(instant), onGone(), ask(text), the view (v), apply(view), the board's music
import { useEffect, useRef, useState } from 'react';
import { DRAWERS } from './shell.js';
import { Icon } from './icons.jsx';
import { call } from './store.jsx';
import { effectsOf, bedsOf, musicNow } from './drawers.js';
import { BankDrawer, Failed } from './BankDrawer.jsx';
import { KeysBody } from '../Keys.jsx';
import { ConnectBody } from '../Connect.jsx';
import { Vault } from '../Vault.jsx';

// the kit's catalog, read once for the page (Effects and Music both list from it); a failed read is tried again on Try again
let catalog = null;
const loadCatalog = () => (catalog ||= call('/api/catalog').then(r => r.catalog || r).catch(e => { catalog = null; throw e; }));
function useCatalog() {
  const [cat, setCat] = useState(null), [err, setErr] = useState(''), [n, setN] = useState(0);
  useEffect(() => { let live = true; setErr(''); loadCatalog().then(c => live && setCat(c), e => live && setErr(e.message)); return () => { live = false; }; }, [n]);
  return [cat, err, () => setN(x => x + 1)];
}

function Effects({ ask }) {
  const [cat, err, retry] = useCatalog(), [q, setQ] = useState(''), list = effectsOf(cat, q);
  if (err) return <Failed what="the effects" err={err} retry={retry} />;
  if (!cat) return <p className="hint" role="status">Loading the effects</p>;
  return <>
    <input type="search" className="find" placeholder="Find an effect" aria-label="Find an effect" aria-describedby="fx-hint" value={q} onChange={e => setQ(e.target.value)} />
    <p className="hint" id="fx-hint">Choosing one puts it in the chat box. Nothing is sent until you press Send.</p>
    <p className="vh" role="status">{q ? `${list.length} ${list.length === 1 ? 'effect' : 'effects'}` : ''}</p>
    {list.length ? <ul className="dlist fx-list">{list.map(x => <li key={x.id}>
      <button type="button" className="fx" aria-describedby="fx-hint" onClick={() => ask(x.ask)}>
        <img src={x.src} alt="" loading="lazy" onError={e => { if (x.still && !e.currentTarget.src.endsWith(x.still)) e.currentTarget.src = x.still; }} />
        <span><b>{x.id}</b><small>{x.label}</small></span>
      </button></li>)}</ul>
      : <p className="hint">No effect has “{q}” in its name or what it does.</p>}
  </>;
}

// one bed plays at a time, the video's own music included
const solo = e => { for (const a of document.querySelectorAll('#drawer audio')) if (a !== e.currentTarget) a.pause(); };

function Music({ ask, music }) {
  const [cat, err, retry] = useCatalog(), now = musicNow(music), beds = bedsOf(cat, music);
  return <>
    <section className="dsec" aria-labelledby="mu-now">
      <h3 id="mu-now">This video</h3>
      <p><b>{now.title}</b>{now.line ? <span className="hint">, {now.line.toLowerCase()}</span> : null}</p>
      {now.file ? <audio src={now.file} controls preload="none" onPlay={solo} aria-label={'Play ' + now.title} /> : null}
      <button type="button" className="btn sm" onClick={() => ask('Change the music: ')}>Ask for other music</button>
    </section>
    <section className="dsec" aria-labelledby="mu-kit">
      <h3 id="mu-kit">Music in the kit</h3>
      {err ? <Failed what="the kit's music" err={err} retry={retry} /> : !cat ? <p className="hint" role="status">Loading the music</p> : <>
        <p className="hint" id="mu-hint">Play one to hear it. Use puts it in the chat box. Nothing is sent until you press Send.</p>
        <ul className="dlist beds">{beds.map(b => <li key={b.id} className={b.on ? 'on' : undefined}>
          <div className="bed-h"><p><b>{b.title}</b> <span className="hint">{b.line}</span>{b.on ? <> <span className="tag">On this video</span></> : null}</p>
            <button type="button" className="btn sm" aria-describedby="mu-hint" onClick={() => ask(b.ask)}>Use<span className="vh"> {b.title}</span></button></div>
          <audio src={b.file} controls preload="none" onPlay={solo} aria-label={'Play ' + b.title} />
        </li>)}</ul>
      </>}
    </section>
  </>;
}

// the step-by-step page's Connectors list, its Connect agent steps in the same drawer, and its Vault over the page
function Connectors({ v, apply, close }) {
  const [view, setView] = useState('keys'), [vault, setVault] = useState(null), back = useRef(null), moved = useRef(false);
  // the focus follows a move between the list and the steps: to Back, or to the button that opened the steps
  useEffect(() => { if (!moved.current) return; if (view === 'connect') back.current?.focus(); else document.getElementById('conn-agent-open')?.focus(); }, [view]);
  const go = to => { moved.current = true; setView(to); };
  if (!v) return <p className="hint drawer-b" role="status">Loading</p>;
  return view === 'connect' ? <>
    <div className="drawer-sub"><button type="button" className="btn sm ghost" ref={back} onClick={() => go('keys')}><Icon n="back" /><span>All connectors</span></button>
      <h3>Connect your agent</h3></div>
    <ConnectBody V={v} apply={apply} open />
  </> : <>
    <KeysBody V={v} apply={apply} open close={e => close(!!e && e.detail === 0)} openConnect={() => go('connect')} openVault={() => setVault({ beat: null })} />
    <Vault at={vault} close={() => setVault(null)} apply={apply} />
  </>;
}

// Under 901 px the drawer is a sheet over most of the page: what is behind it is inert, so the focus never lands under it
const SHEET = '(max-width: 900px)';
function useSheet() {
  const [sheet, setSheet] = useState(() => matchMedia(SHEET).matches);
  useEffect(() => { const m = matchMedia(SHEET), on = () => setSheet(m.matches); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  // after every render: the stage's element can change under the sheet (its loading, failed and ready states)
  useEffect(() => { const set = on => document.querySelectorAll('#chat, #stage, .resizer').forEach(el => { el.inert = on; }); set(sheet); return () => set(false); });
  return sheet;
}

export function Drawer({ d, onClose, onGone, ask, v, apply, music }) {
  const info = DRAWERS.find(x => x.id === d.id), h = useRef(null), sheet = useSheet();
  useEffect(() => { h.current?.focus({ preventScroll: true }); }, [d.id]);
  useEffect(() => { if (!d.closing) return; if (d.instant) return onGone(); const t = setTimeout(onGone, 160); return () => clearTimeout(t); }, [d.closing, d.instant, onGone]);
  return <>{sheet && <div className={'drawer-scrim' + (d.instant ? ' instant' : '') + (d.closing ? ' out' : '')} aria-hidden="true" onClick={() => onClose(false)} />}<aside id="drawer" data-d={d.id} className={'drawer' + (d.instant ? ' instant' : '') + (d.closing ? ' out' : '')} role="dialog" aria-modal={sheet} aria-labelledby="drawer-h"
    onAnimationEnd={e => { if (d.closing && e.target === e.currentTarget) onGone(); }}>
    <div className="drawer-h"><h2 id="drawer-h" tabIndex={-1} ref={h}>{info.label}</h2>
      <button type="button" className="btn icon" aria-label={'Close ' + info.label} onClick={e => onClose(e.detail === 0)}><Icon n="x" /></button></div>
    {d.id === 'connectors' ? <Connectors v={v} apply={apply} close={onClose} />
      : <div className="drawer-b">{d.id === 'music' ? <Music ask={ask} music={music} /> : d.id === 'effects' ? <Effects ask={ask} /> : <BankDrawer />}</div>}
  </aside></>;
}
