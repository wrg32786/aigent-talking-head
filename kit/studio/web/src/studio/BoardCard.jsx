// One card of the new Studio page's storyboard: its frames (a row in time order, sized by the slider), what it says and what
// happens on it, its checks (Looks good, Lock), playing it and pointing at it, what to look at first, the credits of its
// choices, Edit by hand and a note to the agent. An effect dragged from the Effects drawer lands on the card, or on the moment
// of one frame, and shows as "Requested" until the board has it; the x on an effect, or on a request, asks the agent to take it
// off (place.js). Every rule is in board.js and place.js; this only draws it.
// In: the board and the card, the frame size, whether the player is in this card, the board actions (useBoard),
//     the player (Watch apiRef), onEnlarge(index of a frame in the whole board), the effects being placed (usePlace)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ts, fileUrl, framesOf, pointT, tagsOf, creditsOf, keptOf, doublesOf, uncheckedOf, stopsOf, editRows, mineCount } from './board.js';
import { FX_TYPE, nameOf, asksOf, whySaid, offNote } from './place.js';
import { Icon } from './icons.jsx';

function Frames({ c, size, first, onEnlarge, over }) {
  const fr = framesOf(c);
  if (!fr.length) return <div className="frames none"><p className="hint">No picture of this card yet</p></div>;
  return <ul className="frames" style={{ '--fw': size + 'px' }} aria-label={`Frames of card ${c.n}, in time order`}>
    {fr.map((f, k) => <li key={k} className={'fr' + (f.at != null && over === f.at ? ' drop' : '')} data-at={f.at ?? undefined}>
      <button type="button" className="frbtn" aria-label={`Enlarge ${f.alt}`} onClick={() => onEnlarge(first + k)}>
        <img loading={first + k < 6 ? 'eager' : 'lazy'} src={fileUrl(f.file)} alt="" />
      </button>
      {(f.at != null || f.fires.length > 0) && <p className="frcap">{f.at != null && <span className="time">{ts(f.at)}</span>}{f.fires.length > 0 && <span className="fx">{f.fires.join(', ')}</span>}</p>}
    </li>)}
  </ul>;
}

function Credits({ c }) {
  const cr = creditsOf(c);
  if (!cr.length) return null;
  return <details className="credits"><summary>Credits<span className="vh"> for card {c.n}</span>, {cr.length === 1 ? 'one choice' : cr.length + ' choices'}</summary>
    {cr.map((d, i) => <section key={i} className="credit"><h4>{d.label}</h4>
      {d.credits.map((r, j) => <dl key={j}>{r.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>)}
    </section>)}
  </details>;
}

// Edit by hand: each field names what it is, when and on which card, for a screen reader as much as on screen
function EditByHand({ c, act }) {
  const rows = editRows(c), mine = mineCount(c), [unfolded, setUnfolded] = useState(false), [lib, setLib] = useState(null), [busy, setBusy] = useState('');
  const [vals, setVals] = useState({}), [undo, setUndo] = useState(null);
  if (!rows.length) return null;
  const onToggle = async e => { const o = e.currentTarget.open; setUnfolded(o); if (o && !lib && rows.some(r => r.kind === 'broll')) setLib(await act.library()); };
  // once the server answers, the field shows what it holds again, not what was typed
  const drop = id => setVals(x => { const { [id]: _, ...rest } = x; return rest; });
  const save = async r => { const v = String(vals[r.id] ?? r.value).trim(); if (!v || busy) return; setBusy(r.id); try { if (await act.pin(r.set(v))) { drop(r.id); setUndo(null); } } finally { setBusy(''); } };
  // Take back removes the person's own change, so it says what it did and can put it back (the pin route keeps no version of it)
  const clear = async r => { if (busy) return; setBusy(r.id); try { if (await act.pin(r.clear)) { drop(r.id); setUndo(r.was ? { r, was: r.was } : null); } } finally { setBusy(''); } };
  const putBack = async () => { if (!undo || busy) return; setBusy(undo.r.id); try { if (await act.pin(undo.r.set(undo.was))) { drop(undo.r.id); setUndo(null); } } finally { setBusy(''); } };
  return <details className="edit" open={unfolded} onToggle={onToggle}>
    <summary>Edit by hand<span className="vh">, card {c.n}</span>{mine ? `, ${mine} of yours` : ''}</summary>
    <p className="hint">What you change here is saved as yours: the agent&rsquo;s later drafts put it back instead of wiping it. It shows in the video on the next draft.</p>
    {rows.map(r => <div key={r.id} className="er">
      {r.kind === 'broll'
        ? <><label htmlFor={`e-${c.n}-${r.id}`}>{r.shown}<span className="vh">{r.more}</span></label>
          <select id={`e-${c.n}-${r.id}`} value={vals[r.id] ?? ''} onChange={e => setVals(x => ({ ...x, [r.id]: e.target.value }))}>
            <option value="">Swap for…</option>{(lib || []).map(o => <option key={o.id} value={o.id}>{o.name || o.title || o.id}</option>)}
          </select></>
        : <><label htmlFor={`e-${c.n}-${r.id}`}>{r.shown}<span className="vh">{r.more}</span></label>
          <input id={`e-${c.n}-${r.id}`} type="text" maxLength={80} value={vals[r.id] ?? r.value}
            onChange={e => setVals(x => ({ ...x, [r.id]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); save(r); } }} /></>}
      <button type="button" className="btn sm" aria-label={`${r.kind === 'broll' ? 'Swap' : 'Save'} the ${r.label.toLowerCase()} at ${ts(r.at)}`} aria-disabled={busy === r.id || undefined} onClick={() => save(r)}>{r.kind === 'broll' ? 'Swap' : 'Save'}</button>
      {r.clear && <button type="button" className="btn sm" aria-label={`Take back your ${r.label.toLowerCase()} at ${ts(r.at)}`} aria-disabled={busy === r.id || undefined} onClick={() => clear(r)}>Take back</button>}
    </div>)}
    <p className="hint" role="status">{undo ? <>Took back your {undo.r.label.toLowerCase()} at {ts(undo.r.at)}. <button type="button" className="link" onClick={putBack}>Put it back</button></> : null}</p>
  </details>;
}

function Note({ c, act, watch, cur }) {
  const [t, setT] = useState(''), [busy, setBusy] = useState(false), id = `note-${c.n}`;
  const go = async e => { e.preventDefault(); const text = t.trim(); if (!text || busy) return; setBusy(true);
    try { if (await act.sendNote(c, text, watch.current && watch.current.watching ? watch.current.watching(c.n) : null)) setT(cur2 => (cur2 === t ? '' : cur2)); } finally { setBusy(false); } };
  return <form className="note" onSubmit={go}>
    <label htmlFor={id}>Ask or change something on card {c.n}</label>
    <input id={id} type="text" value={t} onChange={e => setT(e.target.value)} aria-describedby={cur ? id + '-at' : undefined} />
    <button type="submit" className="btn sm" aria-disabled={busy || !t.trim() || undefined}>Send<span className="vh"> the note on card {c.n}</span></button>
    {cur && <p className="hint" id={id + '-at'}>Your note goes with the moment you are watching.</p>}
  </form>;
}

// An effect waiting on this card: the request with its x, words of its own to go with it, and why it cannot go or did not. It
// goes with "Send to your agent" over the chat box; Enter in the words goes to that button, and sends nothing by itself.
// While it is on its way it takes no words and no x. refocus: it was put back, so its words take the focus
function Waiting({ r, place, when, takeOut, refocus }) {
  const id = `fx-${r.n}` + (r.going ? '-going' : ''), name = nameOf(r.id), why = whySaid(r), box = useRef(null), field = useRef(null);
  // it leaves this card while the person is in it (it was sent, or a new draft put its line on another card): the focus goes to
  // its words where they are now, with the caret in the same place, else to the card
  useLayoutEffect(() => {
    const el = box.current, f = field.current; if (refocus.current) { refocus.current = false; f.focus(); }
    return () => {
      if (!el.contains(document.activeElement)) return; const at = f.selectionStart;
      queueMicrotask(() => { if (document.activeElement !== document.body) return; const to = document.querySelector(`[data-ask="${r.key}"]`); (to || document.getElementById('card-' + r.n) || document.getElementById('stage-h'))?.focus({ preventScroll: !to }); if (to) to.setSelectionRange(at, at); });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="waiting" ref={box}>
    <p className="tag ask x">Requested: {name}{when}{r.going ? ', sending' : ', not sent yet'}<button type="button" className="btn icon" aria-disabled={r.going || undefined} aria-label={`Take ${name} off card ${r.n}`} onClick={() => { if (!r.going) takeOut(r); }}><Icon n="x" /></button></p>
    {why ? <p className="hint bad" id={id + '-why'}>{why}</p> : null}
    <label htmlFor={id}>Words for {name}, if you like<span className="vh">, card {r.n}</span></label>
    <input id={id} ref={field} data-ask={r.key} readOnly={!!r.going} type="text" maxLength={1500} enterKeyHint="next" value={r.words || ''} aria-describedby={why ? id + '-why' : undefined} onChange={e => place.say(r.key, e.target.value)}
      onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); document.querySelector('#waits .btn')?.focus(); } }} />
  </div>;
}

// What is under a dragged effect: a frame's moment, 'card' for the rest of the card, or null with nothing over it. A locked card
// takes none, and the drawer says why. dragend: a drag the person ends with Escape sends the card no dragleave
function useDrop(c, locked, { drop, refuse }) {
  const [over, setOver] = useState(null), on = over != null, at = e => { const f = e.target.closest && e.target.closest('.fr[data-at]'); return f ? +f.dataset.at : 'card'; };
  useEffect(() => { if (!on) return; const off = () => setOver(null); document.addEventListener('dragend', off); return () => document.removeEventListener('dragend', off); }, [on]);
  const fx = e => [...e.dataTransfer.types].includes(FX_TYPE), takes = e => !locked && fx(e);
  return [locked ? null : over, {
    onDragOver: e => { if (locked && fx(e) && !on) { setOver('card'); refuse(c.n); } if (!takes(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(at(e)); },
    onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setOver(null); },
    onDrop: e => { if (fx(e)) e.preventDefault(); /* a locked card's fields take none either */ if (!takes(e)) return; setOver(null); const t = at(e); drop(e.dataTransfer.getData(FX_TYPE), c.n, t === 'card' ? null : t); },
  }];
}

// why the video did not go to this card's moment (Storyboard.jsx), brought into view each time it is said
export function Miss({ miss }) { const p = useRef(null); useEffect(() => { p.current.scrollIntoView({ block: 'nearest' }); }, [miss]); /* braces: Chrome answers a scroll with a promise, which React would call to clean up */ return <p className="hint miss" ref={p}>{miss.text}</p>; }

export function BoardCard({ b, c, size, first, cur, act, watch, onEnlarge, place, miss }) {
  const [busy, setBusy] = useState(''), [want, setWant] = useState({});
  useEffect(() => setWant({}), [c.ready, c.revision, c.pin && c.pin.locked]); // what the server says wins once it answers
  const pn = c.pin || {}, locked = !!pn.locked, asks = asksOf(b, c, place.sent), waits = place.waiting.filter(r => +r.n === +c.n), off = place.off && !place.off.lost && +place.off.n === +c.n && !waits.length ? place.off : null, refocus = useRef(false), open = asks.filter(a => a.state === 'sent' || (a.state === 'off' && !a.e)), tags = tagsOf(c, asks), dbl = doublesOf(c), stops = stopsOf(b, c.n), kept = keptOf(c);
  const aiFirst = b.editorMode === 'ai-first', why = !c.ready && c.readyWhy && c.readyWhy !== 'not checked yet' && !stops.length ? (/^you wrote under it/.test(c.readyWhy) && asks.some(a => a.state === 'off') ? 'You asked to take an effect off after signing this card. Sign it again once it\u2019s gone.' : open.length && /^you wrote under it/.test(c.readyWhy) ? 'You asked for an effect after signing this card. Sign it again when the effect is in.' : c.readyWhy) : null;
  const tick = async (k, fn) => { if (busy) return; setBusy(k); try { await fn(); } finally { setBusy(''); } };
  const hid = `card-${c.n}-h`, [over, drops] = useDrop(c, locked, place), when = a => (a.at != null ? ` at ${ts(a.at)}` : '');
  const toCard = () => document.getElementById(`card-${c.n}`)?.focus({ preventScroll: true }), takeOut = r => { place.takeOff(r); toCard(); }; // its x is gone: the card takes the focus
  // an effect the agent has: the x asks at once to have it off. A locked card has none: the agent may not change it
  const off1 = x => (locked ? null : <button type="button" className="btn icon" title="Ask your agent to take it off" aria-label={`Ask your agent to take ${nameOf(x.id)} off card ${c.n}`} aria-disabled={busy === 'off' || undefined} onClick={() => tick('off', async () => { if (await act.sendNote(c, offNote(x, c))) toCard(); })}><Icon n="x" /></button>);
  return <article className={'bcard' + (locked ? ' locked' : '') + (cur ? ' cur' : '') + (over != null ? ' drop' : '')} id={`card-${c.n}`} tabIndex={-1} aria-labelledby={hid} {...drops}>
    <Frames c={c} size={size} first={first} onEnlarge={onEnlarge} over={over} />
    <div className="meta">
      <div className="ch"><h3 id={hid}>Card {c.n}</h3><p className="when"><span className="time">{ts(c.start)} to {ts(c.end)}</span>{c.section ? `, ${c.section}` : ''}</p></div>
      <p className="said">&ldquo;{c.said || '(no words)'}&rdquo;</p>
      {c.sense && c.sense.why ? <p className="why">{c.sense.why}</p> : null}
      {c.motionWarning ? <p className="hint">{c.motionWarning}</p> : null}
      {tags.length || open.length ? <ul className="tags" aria-label={`On card ${c.n}`}>{tags.map((x, i) => <li key={i} className={'tag ' + x.tone + (x.fx && !locked ? ' x' : '')} title={x.title || undefined}>{x.text}{x.fx ? off1(x.fx) : null}</li>)}
        {open.map(a => (a.state === 'off' ? <li key={a.id} className="tag ask">Asked to take off: {nameOf(a.id)}</li> : <li key={a.id} className={'tag ask' + (locked ? '' : ' x')}>Requested: {nameOf(a.id)}{when(a)}{off1(a)}</li>))}</ul>
        : <p className="hint">Just you talking</p>}
      {waits.map(r => <Waiting key={r.key} r={r} place={place} when={when(r)} takeOut={takeOut} refocus={refocus} />)}
      {off ? <p className="hint">Took {nameOf(off.id)} off. <button type="button" className="link" onClick={() => { refocus.current = true; place.putBack(); }}>Put it back</button></p> : null}
      {dbl.length > 0 && <div className="look" role="note" aria-label={`Card ${c.n} shows words twice`}>
        <Icon n="alert" /><div>{dbl.map((d, i) => <p key={i}>{d.text}</p>)}<p className="hint">Both read on screen at once. Say in the note below which one to keep, or reword the caption by hand.</p></div>
      </div>}
      {uncheckedOf(c) && <div className="look" role="note" aria-label={`Card ${c.n} was not checked for words shown twice`}><Icon n="alert" /><div><p>{uncheckedOf(c)}</p><p className="hint">Ask in the note below to draft it again, or look at its titles and captions yourself before you sign it.</p></div></div>}
      {stops.map((p, i) => <p key={i} className="stop"><Icon n="alert" /><span>{ts(p.at)} {p.what}</span></p>)}
      <div className="checks">
        <label className="chk" title="Looks good: sign this card."><input type="checkbox" checked={want.ready ?? !!c.ready} aria-disabled={busy === 'ready' || undefined} aria-keyshortcuts="A"
          onChange={e => { const on = e.target.checked; if (busy) return; setWant(w => ({ ...w, ready: on })); tick('ready', async () => { if (!(await act.ready(c, on))) setWant(w => ({ ...w, ready: undefined })); }); }} /> Looks good<span className="vh">, card {c.n}</span></label>
        <label className="chk lock"><input type="checkbox" checked={want.lock ?? locked} aria-disabled={busy === 'lock' || undefined}
          onChange={e => { const on = e.target.checked; if (busy) return; setWant(w => ({ ...w, lock: on })); tick('lock', async () => { if (!(await act.pin({ action: on ? 'lock' : 'unlock', n: c.n }))) setWant(w => ({ ...w, lock: undefined })); }); }} /> Lock<span className="vh"> card {c.n}</span></label>
        {watch.current && watch.current.hasVideo ? <div className="card-acts"><button type="button" className="btn sm icon-l" onClick={() => watch.current.playCard(c)}><Icon n="play" />Play card {c.n}</button>
          <button type="button" className="btn sm icon-l" onClick={() => watch.current.pointAt(pointT(c, watch.current.watching(c.n)))}><Icon n="aim" />Point at card {c.n}</button></div> : null}
      </div>
      {miss ? <Miss miss={miss} /> : null}
      {why ? <p className="hint">{why}</p> : null}
      {stops.length > 0 && !aiFirst && <button type="button" className="btn sm" onClick={() => tick('ok', () => act.textOk(c))}>Keep the words and sign<span className="vh"> card {c.n}</span></button>}
      {kept.map((k, i) => <p key={i} className="hint">{k}</p>)}
      {locked && <p className="lockmsg">Locked: the agent can&rsquo;t change this card until you unlock it. You can still edit it by hand.</p>}
      <Credits c={c} />
      <EditByHand c={c} act={act} />
      <Note c={c} act={act} watch={watch} cur={cur} />
    </div>
  </article>;
}
