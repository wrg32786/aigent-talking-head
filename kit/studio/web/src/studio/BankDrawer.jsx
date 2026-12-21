// The Teardowns drawer: every reel Studio has torn down (the chat page's drawBank). The list, newest first; one of them
// opens in the drawer with its script and cues to copy, its breakdown and its frame sheets. Back gives the focus to the
// row it came from. Nothing here changes a teardown. Rules in drawers.js.
// In: GET /api/teardowns/bank and /api/teardowns/bank/<slug>
import { useEffect, useRef, useState } from 'react';
import { call } from './store.jsx';
import { Icon } from './icons.jsx';
import { bankRows, bankOne } from './drawers.js';
import { copyText } from '../Connect.jsx';

// what failed, in words, and the way on (the Effects and Music drawers use it too)
// (Try again hands the focus to the drawer's name first: the button goes while it loads)
export const said = t => { t = String(t || '').trim(); if (!t) return ''; if (/^[a-z]+(\s|$)/.test(t)) t = t[0].toUpperCase() + t.slice(1); return /[.!?]$/.test(t) ? t : t + '.'; }; // a file name keeps its case
export const Failed = ({ what, err, retry }) => <div className="failed" role="alert"><p>Could not load {what}.</p><p className="hint">{said(err)}</p>
  <button type="button" className="btn sm" onClick={() => { document.getElementById('drawer-h')?.focus({ preventScroll: true }); retry(); }}>Try again</button></div>;

// copied: the button says so for a moment, and the chat's thread says it too (copyText's toast)
function Words({ id, title, text }) {
  const [done, setDone] = useState(false), t = useRef(0);
  useEffect(() => () => clearTimeout(t.current), []);
  const copy = async () => { await copyText(text, title + ' copied.'); setDone(true); clearTimeout(t.current); t.current = setTimeout(() => setDone(false), 2000); };
  return <section className="dsec" aria-labelledby={id}>
    <div className="dsec-h"><h4 id={id}>{title}</h4><button type="button" className="btn sm ghost" onClick={copy}><Icon n="copy" /><span>{done ? 'Copied' : 'Copy'}<span className="vh"> the {title.toLowerCase()}</span></span></button></div>
    <pre className="words" tabIndex={0}>{text}</pre>
  </section>;
}

export function BankDrawer() {
  const [rows, setRows] = useState(null), [one, setOne] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(''), [n, setN] = useState(0);
  const from = useRef(''), head = useRef(null), moved = useRef(false);
  useEffect(() => { setErr(''); call('/api/teardowns/bank').then(r => setRows(bankRows(r)), e => setErr(e.message)); }, [n]);
  // the focus follows: to the teardown's name when it opens, back to its row when it closes
  useEffect(() => {
    if (!moved.current) return;
    if (one) head.current?.focus({ preventScroll: true }); else document.querySelector(`#drawer [data-bank="${CSS.escape(from.current)}"]`)?.focus();
  }, [one]);
  const open = async slug => {
    if (busy) return; setBusy(slug); setErr(''); from.current = slug;
    try { const r = await call('/api/teardowns/bank/' + encodeURIComponent(slug)); moved.current = true; setOne(bankOne(r.teardown)); } catch (e) { setErr(e.message); } finally { setBusy(''); }
  };
  if (one) return <>
    <button type="button" className="btn sm ghost" onClick={() => { moved.current = true; setOne(null); }}><Icon n="back" /><span>All teardowns</span></button>
    <h3 className="bank-t" tabIndex={-1} ref={head}>{one.title}</h3>
    <p className="hint">{one.line}{one.url ? <>{one.line ? ', ' : ''}<a href={one.url} target="_blank" rel="noreferrer">the reel<span className="vh">, opens in a new tab</span></a></> : null}</p>
    {one.script ? <Words id="bk-script" title="Script" text={one.script} /> : <p className="hint">No script saved yet. Ask the agent in the chat for the script.</p>}
    {one.cues ? <Words id="bk-cues" title="Cues" text={one.cues} /> : null}
    {one.breakdown ? <section className="dsec" aria-labelledby="bk-bd"><h4 id="bk-bd">Breakdown</h4><pre className="words" tabIndex={0}>{one.breakdown}</pre></section> : null}
    {one.frames.length ? <section className="dsec" aria-labelledby="bk-fr"><h4 id="bk-fr">Frames</h4>
      <ul className="dlist frames">{one.frames.map((f, i) => <li key={f}><a href={f} target="_blank" rel="noreferrer" aria-label={`Frame sheet ${i + 1}, opens in a new tab`}><img src={f} alt="" loading="lazy" /></a></li>)}</ul></section> : null}
  </>;
  if (err && !rows) return <Failed what="the teardowns" err={err} retry={() => setN(x => x + 1)} />;
  if (!rows) return <p className="hint" role="status">Loading the teardowns</p>;
  if (!rows.length) return <p className="hint">No teardowns yet. Paste an Instagram, TikTok or YouTube link in the chat and Studio tears it down and keeps it here.</p>;
  return <>
    <p className="hint">Every reel Studio has torn down. Open one to see its frames, and its breakdown and script when it has them.</p>
    {err ? <div className="failed" role="alert"><p>Could not open that teardown. Choose it again to retry.</p><p className="hint">{said(err)}</p></div> : null}
    <ul className="dlist bank">{rows.map(x => <li key={x.slug}>
      <button type="button" className="bank-row" data-bank={x.slug} aria-busy={busy === x.slug || undefined} onClick={() => open(x.slug)}>
        <img src={x.img} alt="" loading="lazy" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} />
        <span><b>{x.title}</b><small>{x.line}</small>{x.has.length ? <small className="has">Has a {x.has.join(' and ')}</small> : null}</span>
      </button></li>)}</ul>
  </>;
}
