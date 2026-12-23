// The shelf over the message box of the new Studio page: the person's saved looks and the open video's files, each a button
// that opens its list upward, one at a time. It is always in the same place, whatever the chat holds, and it asks nothing.
// Only the person's own click uses a look (a click a script makes does nothing); the Ask buttons put a question in the chat
// box, unsent.
// In: the view (v), note(text), apply(view), ask(text), done() (the focus goes to the chat box). Rules in cards.js.
import { useEffect, useRef, useState } from 'react';
import { call } from './store.jsx';
import { looksCard, filesCard, useLook } from './cards.js';

export function Shelf({ v, note, apply, ask, done }) {
  const s = (v && v.state) || {}, [shown, setShown] = useState(''), [looks, setLooks] = useState(null), [busy, setBusy] = useState(''), box = useRef(null);
  // read again when the looks open and when the chat grows (a look is saved by asking there), so one saved meanwhile is there; and on another video, which starts with the shelf closed
  const said = (s.chat || []).length;
  useEffect(() => { if (!s.job) return; let live = true; call('/api/style-looks').then(r => live && setLooks(r.looks || []), () => {}); return () => { live = false; }; }, [s.job, said, shown === 'looks']); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setShown(''), [s.job]);
  const lk = looksCard(v, looks), files = filesCard(v), is = shown === 'looks' ? lk && 'looks' : shown === 'files' ? files && 'files' : '';
  const go = q => { setShown(''); ask(q); };
  // the person's own click only: a script's click (isTrusted false) uses nothing
  const use = async (e, name) => {
    if (!e.isTrusted || busy) return; setBusy(name); const u = useLook(name);
    try { const r = await call(u.route, u.body); apply(r); note(r.note || 'The look is on this video.'); setShown(''); done(); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  const esc = e => { if (e.key !== 'Escape' || !is) return; e.preventDefault(); box.current.querySelector('[aria-expanded="true"]')?.focus(); setShown(''); };
  const tab = (id, label) => <button type="button" className="btn sm" aria-expanded={is === id} aria-controls={is === id ? 'shelf-in' : undefined} onClick={() => setShown(is === id ? '' : id)}>{label}</button>;
  if (!lk && !files) return null;
  return <div className="shelf" ref={box} onKeyDown={esc}>
    <div className="shelf-b">{lk && tab('looks', lk.title)}{files && tab('files', 'Files of this video' + (files.ask ? ', with open flags' : ''))}</div>
    {is === 'looks' && <section id="shelf-in" aria-label="Your looks" tabIndex={-1}>
      <p>{lk.says}</p>
      <ul className="qlooks">{lk.looks.map(l => <li key={l.name}>
        {l.thumb ? <img src={l.thumb} alt="" loading="lazy" /> : <span className="ph" aria-hidden="true" />}
        <span><b>{l.label}</b>{l.from ? <small>From {l.from}</small> : null}</span>
        <button type="button" className="btn sm" aria-disabled={!!busy || undefined} onClick={e => use(e, l.name)}>{busy === l.name ? 'Using' : 'Use'}<span className="vh"> {l.label}</span></button>
      </li>)}</ul>
      {lk.more.length ? <p className="hint">Also saved: {lk.more.join(', ')}. Name one in the chat to use it.</p> : null}
      <button type="button" className="btn sm" onClick={() => go('Make it look like ')}>Ask for another look</button>
    </section>}
    {is === 'files' && <section id="shelf-in" className="files" aria-label="Files of this video" tabIndex={-1}>
      {files.footage.length ? <><h3>Footage</h3><ul>{files.footage.map((f, i) => <li key={i}>{f}</li>)}</ul></> : null}
      {files.takes.length ? <><h3>Takes recorded here</h3><ul>{files.takes.map((t, i) => <li key={i}>{t}</li>)}</ul></> : null}
      {files.ref ? <><h3>Reference</h3><ul><li>{files.ref.name}{files.ref.status ? `, ${files.ref.status}` : ''}</li></ul></> : null}
      {files.renders.length ? <><h3>Renders</h3><ul>{files.renders.map(x => <li key={x.url}><a href={x.url} target="_blank" rel="noreferrer">{x.name}<span className="vh">, opens in a new tab</span></a>{x.checks ? <span className={x.open ? 'warn' : 'hint'}><span className="vh">. </span>{x.checks}</span> : null}</li>)}</ul></> : null}
      {files.ask ? <button type="button" className="btn sm" onClick={() => go(files.ask)}>Ask about the flags</button> : null}
    </section>}
  </div>;
}
