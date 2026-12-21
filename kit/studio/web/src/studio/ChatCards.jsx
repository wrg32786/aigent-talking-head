// The cards the chat answers in place on the new Studio page: the transcript waiting for the person's sign-off, the copied
// reference's colours, the person's saved looks (in a video with none yet) and the open video's files. Each is answered only
// by the person's own click on its card (a click a script makes does nothing), through the routes the chat page used; the
// Ask buttons put a question in the chat box, unsent. Colours and looks never ask in AI-first mode: the agent picks there.
// In: the view (v), the board's editor mode, note(text), apply(view), ask(text), done() (the focus goes to the chat box,
// where the answer's note lands, once the card has gone). Rules in cards.js.
import { useEffect, useRef, useState } from 'react';
import { call } from './store.jsx';
import { txKey, txCard, colorCard, looksCard, filesCard, useLook, APPROVE, KEEP } from './cards.js';

const at = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function ChatCards({ v, editorMode, note, apply, ask, done }) {
  const [tx, setTx] = useState(null), [busy, setBusy] = useState(''), timer = useRef(0), key = txKey(v);
  const load = (wait = 600) => { clearTimeout(timer.current); timer.current = setTimeout(async () => { try { setTx(await call('/api/transcript')); } catch { setTx(null); } }, wait); };
  useEffect(() => { if (v && v.state && v.state.job) load(); else setTx(null); return () => clearTimeout(timer.current); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  // the saved looks, read when the card could show: a video with no look yet, outside AI-first mode
  const s = (v && v.state) || {}, [looks, setLooks] = useState(null), [notNow, setNotNow] = useState('');
  const wantLooks = !!editorMode && editorMode !== 'ai-first' && !!s.job && !s.lookPicked;
  useEffect(() => { if (!wantLooks) return; let live = true; call('/api/style-looks').then(r => live && setLooks(r.looks || []), () => live && setLooks([])); return () => { live = false; }; }, [wantLooks, s.job]);
  const card = txCard(tx), col = colorCard(v, editorMode), lk = notNow && notNow === s.job ? null : looksCard(v, editorMode, looks), files = filesCard(v);
  // the person's own click only: a script's click (isTrusted false) answers nothing
  const approve = async e => {
    if (!e.isTrusted || busy) return; setBusy('tx');
    try { setTx(await call(APPROVE.route, APPROVE.body)); note('Transcript approved. Captions, the storyboard and effects use these words.'); done(); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  const keep = async e => {
    if (!e.isTrusted || busy) return; setBusy('col');
    try { apply(await call(KEEP.route, KEEP.body)); note('Kept the reference\u2019s colours for the titles.'); done(); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  const use = async (e, name) => {
    if (!e.isTrusted || busy) return; setBusy('look:' + name); const u = useLook(name);
    try { const r = await call(u.route, u.body); apply(r); note(r.note || 'The look is on this video.'); done(); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  if (!card && !col && !lk && !files) return null;
  return <>
    {card && <section className="qcard" aria-labelledby="q-tx">
      <h3 id="q-tx">{card.title}</h3>
      <p>{card.says}</p>
      <details className="qwords"><summary>Read the words, {card.count}</summary>
        <p>{card.words.map((w, i) => <span key={i}>{i ? ' ' : ''}<span className={w.changed ? 'chg-w' : undefined} title={at(w.at)}>{w.text}</span>{w.changed ? <span className="vh"> (changed)</span> : null}</span>)}</p>
      </details>
      <div className="qbtns">
        <button type="button" className="btn" aria-disabled={busy === 'tx' || undefined} onClick={approve}>{busy === 'tx' ? 'Approving' : 'Approve the transcript'}</button>
        <button type="button" className="btn ghost" onClick={() => ask('In the transcript, change ')}>Ask for a fix</button>
      </div>
    </section>}
    {col && (col.ask ? <section className="qcard" aria-labelledby="q-col">
      <h3 id="q-col">{col.title}</h3>
      <ul className="qcols">{col.colors.map((c, i) => <li key={i}><span className="swatch" style={{ background: c.hex }} aria-hidden="true" />{c.hex}{c.role ? `, ${c.role}` : ''}</li>)}</ul>
      <div className="qbtns">
        <button type="button" className="btn" aria-disabled={busy === 'col' || undefined} onClick={keep}>{busy === 'col' ? 'Keeping' : 'Keep these'}</button>
        <button type="button" className="btn ghost" onClick={() => ask('Switch the colors to ')}>Switch</button>
      </div>
    </section> : <p className="m note">{col.says}</p>)}
    {lk && <section className="qcard" aria-labelledby="q-look">
      <h3 id="q-look">{lk.title}</h3>
      <p>{lk.says}</p>
      <ul className="qlooks">{lk.looks.map(l => <li key={l.name}>
        {l.thumb ? <img src={l.thumb} alt="" loading="lazy" /> : <span className="ph" aria-hidden="true" />}
        <span><b>{l.label}</b>{l.from ? <small>From {l.from}</small> : null}</span>
        <button type="button" className="btn sm" aria-disabled={!!busy || undefined} onClick={e => use(e, l.name)}>{busy === 'look:' + l.name ? 'Using' : 'Use'}<span className="vh"> {l.label}</span></button>
      </li>)}</ul>
      {lk.more.length ? <p className="hint">Also saved: {lk.more.join(', ')}. Name one in the chat to use it.</p> : null}
      <div className="qbtns">
        <button type="button" className="btn ghost" onClick={() => { setNotNow(s.job); done(); }}>Not now</button>
        <button type="button" className="btn ghost" onClick={() => ask('Make it look like ')}>Ask for another look</button>
      </div>
    </section>}
    {files && <details className="fcard">
      <summary>Files of this video: {files.summary}{files.ask ? ', with open flags' : ''}</summary>
      {files.footage.length ? <><h3>Footage</h3><ul>{files.footage.map((f, i) => <li key={i}>{f}</li>)}</ul></> : null}
      {files.takes.length ? <><h3>Takes recorded here</h3><ul>{files.takes.map((t, i) => <li key={i}>{t}</li>)}</ul></> : null}
      {files.ref ? <><h3>Reference</h3><ul><li>{files.ref.name}{files.ref.status ? `, ${files.ref.status}` : ''}</li></ul></> : null}
      {files.renders.length ? <><h3>Renders</h3><ul>{files.renders.map(x => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.name}<span className="vh">, opens in a new tab</span></a>{x.checks ? <span className={x.open ? 'warn' : 'hint'}><span className="vh">. </span>{x.checks}</span> : null}</li>)}</ul></> : null}
      {files.ask ? <button type="button" className="btn sm" onClick={() => ask(files.ask)}>Ask about the flags</button> : null}
    </details>}
  </>;
}
