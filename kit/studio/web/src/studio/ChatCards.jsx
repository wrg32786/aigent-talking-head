// The cards the chat answers in place on the new Studio page: the transcript waiting for the person's sign-off and the copied
// reference's colours. Each is answered only by the person's own click on its card (a click a script makes does nothing),
// through the routes the chat page used; the Ask buttons put a question in the chat box, unsent. Colours never ask in AI-first
// mode: the agent picks there.
// In: the view (v), the board's editor mode, note(text), apply(view), ask(text), done() (the focus goes to the chat box,
// where the answer's note lands, once the card has gone). Rules in cards.js.
import { useEffect, useRef, useState } from 'react';
import { call } from './store.jsx';
import { txKey, txCard, colorCard, APPROVE, KEEP } from './cards.js';

const at = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

export function ChatCards({ v, editorMode, note, apply, ask, done }) {
  const [tx, setTx] = useState(null), [busy, setBusy] = useState(''), timer = useRef(0), key = txKey(v);
  const load = (wait = 600) => { clearTimeout(timer.current); timer.current = setTimeout(async () => { try { setTx(await call('/api/transcript')); } catch { setTx(null); } }, wait); };
  useEffect(() => { if (v && v.state && v.state.job) load(); else setTx(null); return () => clearTimeout(timer.current); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const card = txCard(tx), col = colorCard(v, editorMode);
  // the person's own click only: a script's click (isTrusted false) answers nothing
  const approve = async e => {
    if (!e.isTrusted || busy) return; setBusy('tx');
    try { setTx(await call(APPROVE.route, APPROVE.body)); note('Transcript approved. Captions, the storyboard and effects use these words.'); done(); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  const keep = async e => {
    if (!e.isTrusted || busy) return; setBusy('col');
    try { apply(await call(KEEP.route, KEEP.body)); note('Kept the reference\u2019s colours for the titles.'); done(); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  if (!card && !col) return null;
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
  </>;
}
