// The chat, the new Studio page's permanent left pane: the thread and the message box. It has no close, hide or collapse
// control; the bar beside it only resizes it (panels.js, 'studio'). Its rules are the chat page's (static/chat.html
// drawThread, richText, send), kept as data in thread.js.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EMPTY, LAST, keyOf, kindOf, whoOf, textOf, parts, merge, changesOf, endScroll, agentLine, working } from './thread.js';
import { failure, clock } from './shell.js';
import { Icon } from './icons.jsx';
import { chipOf } from './point.js';
import { liveOf } from './picks.js';
import { Picks } from './Picks.jsx';
import { AddFile, Asks } from './useAdd.jsx';

const fileUrl = p => '/files/' + String(p).split('/').map(encodeURIComponent).join('/');
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch {
    const a = document.createElement('textarea'); a.value = txt; document.body.appendChild(a); a.select(); let ok = false;
    try { ok = document.execCommand('copy'); } catch {} a.remove(); return ok;
  }
}

// what the chat's status line reads out (a copy that worked or not); ChatRail sets it while it is on the page
let announce = () => {};
export const tell = t => announce(t);
// a fenced block: a script to film or delivery cues, with a Copy button; a script can go to the teleprompter (read)
function Block({ p, read }) {
  const [said, setSaid] = useState('Copy');
  const copy = async () => { const ok = await copyText(p.body); setSaid(ok ? 'Copied' : 'Select and copy'); announce(ok ? `${p.title} copied` : 'Could not copy. Select the text and copy it.'); setTimeout(() => setSaid('Copy'), 2200); };
  return <div className={'cb ' + p.kind}>
    <div className="cbh"><b>{p.title}</b><span>{p.sub}</span>{p.kind === 'script' && read ? <button type="button" className="btn sm" onClick={() => read(p.body, 'Script from the chat')}>Read it in the teleprompter</button> : null}<button type="button" className="btn sm" onClick={copy}>{said}</button></div>
    <pre>{p.body}</pre>
  </div>;
}
const Text = ({ text, read }) => parts(text).map((p, i) => p.t === 'block' ? <Block key={i} p={p} read={read} />
  : p.t === 'file' ? <a key={i} className="file" href={fileUrl(p.v)} target="_blank" rel="noreferrer">{p.v}<span className="vh">, opens in a new tab</span></a>
  : p.t === 'swatch' ? <span key={i}><span className="swatch" style={{ background: p.hex }} aria-hidden="true" /> {p.hex}</span> : <span key={i}>{p.v}</span>);

function Message({ m, read, picks }) {
  if (m.note) return <div className="m note">{m.text}</div>;
  const ch = changesOf(m.changes);
  return <div className={'m ' + kindOf(m) + (m.id === picks.live.fonts || m.id === picks.live.colors ? ' has-picks' : '')}>
    <Text text={textOf(m)} read={read} />
    {[].concat(m.picture || []).map(p => <a key={p} href={fileUrl(p)} target="_blank" rel="noreferrer"><img loading="lazy" src={fileUrl(p)} alt="Picture from your agent" /></a>)}
    {m.fonts || m.palettes ? <Picks m={m} {...picks} /> : null}
    <small>{whoOf(m)}</small>
    {ch && <div className="chg"><b>Changed:</b> {ch.changed}<div><b>Left alone:</b> {ch.same}</div></div>}
  </div>;
}

// the line while the agent has something of theirs (thread.js working), looked at again every second while there is one
function useWork(v) {
  const chat = (v && v.state && v.state.chat) || [], agent = v && v.env && v.env.agent, [now, setNow] = useState(Date.now), w = working(chat, agent, now), on = !!w;
  useEffect(() => { setNow(Date.now()); if (!on) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [on, v]);
  return [w, now];
}
// who the chat talks to, never against that line
function Who({ v }) { const [tone, who] = agentLine(v, useWork(v)[0]); return <span className={'agent ' + tone}>{who}</span>; }
// While the agent has a message of theirs, one line over the message box says so, with a running time. A
// screen reader hears the line when it changes, never the seconds
function Working({ v }) {
  const [w, now] = useWork(v);
  return <div className={w ? 'working' : undefined}><p role="status">{w ? w.text : ''}</p>{w && w.since != null && <span className="time" aria-hidden="true">{clock((now - w.since) / 1000)}</span>}</div>;
}

// The effects that wait on their cards, one line over the message box: how many, and the one button that sends them. The
// message box is the chat's alone. Clear can be taken back until the next effect is placed or the next message goes.
function Waits({ P, done }) {
  const n = P.waiting.length, u = P.undo.length, some = k => (k === 1 ? '1 effect' : k + ' effects'), btn = useRef(null), moved = useRef(false);
  useEffect(() => { if (!moved.current) return; moved.current = false; if (btn.current) btn.current.focus(); else done(true); }, [n, u]); // Clear and Put them back trade places; nothing left to put back: the thread, which says why
  if (!n && !u) return null;
  const go = async () => { if (!(await P.send())) return; const a = document.activeElement; done(!a || a === document.body || !!a.closest('#waits')); }; // the focus moves on only if it was here
  return <div className="waits" id="waits" role="group" aria-label="Effects for your agent">
    <p tabIndex={-1}>{n ? `${some(n)} waiting` : `${some(u)} cleared`}</p>
    {n ? <><button type="button" className="btn sm" ref={btn} aria-disabled={P.sending || undefined} onKeyDown={e => { if (e.repeat) e.preventDefault(); }} onClick={go}>{P.sending ? 'Sending' : 'Send to your agent'}</button>
      <button type="button" className="btn sm ghost" aria-disabled={P.sending || undefined} onClick={() => { if (P.sending) return; moved.current = true; P.clear(); }}>Clear<span className="vh"> the waiting effects</span></button></>
      : <button type="button" className="btn sm" ref={btn} onClick={() => { moved.current = true; P.putBack(); }}>Put {u === 1 ? 'it' : 'them'} back</button>}
  </div>;
}

// pinned: a point on the picture waiting in the chat box (PointOverlay); it goes with the words when they are sent
// place: the effects waiting on their cards (usePlace); cards: what the chat asks, at the thread's end; shelf: their looks and the video's files, over the message box
// add: the files being added (useAdd); rec: { on, toggle } the recorder over the storyboard; read(text, title): a script to its teleprompter
export function ChatRail({ v, online, notes, send, text, setText, sayRef, pinned, unpin, sendPinned, sendRef, cards, shelf, place, note, add, rec, read }) {
  const chat = (v && v.state && v.state.chat) || [], list = merge(chat.slice(-LAST), notes), key = keyOf(chat);
  const th = useRef(null), stick = useRef(true), seen = useRef(false), [fresh, setFresh] = useState(false), [sending, setSending] = useState(false), [said, setSaid] = useState('');
  useEffect(() => { announce = setSaid; return () => { announce = () => {}; }; }, []);
  // stay at the end while the person is there (within 80 px), as the chat page does; reading back, or down in the cards,
  // stays put. The end keeps the last message in view above the cards (thread.js endScroll)
  const end = () => { const t = th.current, ms = t.querySelectorAll('.m'), last = ms[ms.length - 1];
    return endScroll({ scrollHeight: t.scrollHeight, clientHeight: t.clientHeight, lastTop: last ? last.getBoundingClientRect().top - t.getBoundingClientRect().top + t.scrollTop : null }); };
  const onScroll = () => { const t = th.current; if (!t) return; const gap = end() - t.scrollTop; stick.current = gap > -2 && gap < 80; if (stick.current) setFresh(false); }; // below the end, the person is down in the cards
  // a message that comes while the person is somewhere else in the thread waits behind a button (the log reads it out as before)
  useLayoutEffect(() => { const t = th.current; if (!t) return; if (stick.current) t.scrollTop = end(); else if (seen.current) setFresh(true); seen.current = true; }, [key]);
  // the page's own line answers what the person just did (a look refused, a render started): it always comes into view
  const lastNote = notes.length ? notes[notes.length - 1].id : '';
  useLayoutEffect(() => { const t = th.current; if (!t || !lastNote) return; stick.current = true; t.scrollTop = end(); }, [lastNote]);
  // and stay there when what is drawn grows (the fonts swap in, a picture loads, an answer streams) or the window resizes
  const inner = useRef(null);
  useEffect(() => { const t = th.current, i = inner.current; if (!t || !i || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => { if (stick.current) t.scrollTop = end(); }); ro.observe(i); ro.observe(t); return () => ro.disconnect(); }, []);
  // at the end at once, so the chat box shrinking when its words clear does not read as the person scrolling away
  const land = () => { const t = th.current; if (!t) return; stick.current = true; setFresh(false); t.scrollTop = end(); };
  const toThread = focus => { land(); if (focus) th.current?.focus({ preventScroll: true }); }; // the button that was pressed is gone: the thread takes the focus, and its keys
  const go = async () => {
    if (sending || !text.trim()) return; const t = text; setSending(true); land();
    try { if (await (pinned ? sendPinned(t) : send(t))) { setText(cur => (cur === t ? '' : cur)); place.forget(); land(); } } finally { setSending(false); }
  };
  // Cmd or Ctrl and Enter sends the chat box from anywhere on the page (keys.js)
  useEffect(() => { if (sendRef) sendRef.current = go; });
  const t = v && v.task, failed = failure(v), ref = (v && v.state && v.state.reference) || {}, picks = { live: liveOf(chat, ref), chosen: ref.colors, note };
  return <section className="chat" id="chat" aria-labelledby="chat-h">
    <div className="rail-h"><h2 id="chat-h">Chat</h2><Who v={v} /></div>
    <div className="thread" ref={th} onScroll={onScroll} role="log" aria-label="Messages" tabIndex={0}><div className="thread-in" ref={inner}>
      {!v ? <div className="m note">{online ? 'Loading the chat' : 'The chat comes back when Studio runs again'}</div> : !chat.length && <div className="m note">{EMPTY}</div>}
      {list.map(m => <Message key={(m.note ? '' : 'm') + m.id} m={m} read={read} picks={picks} />)}
      {cards}
    </div>{fresh && <button type="button" className="btn sm fresh" onClick={() => toThread(true)}>Show the new message</button>}</div>
    {t && t.status === 'running' && <p className="task">Working on the {t.kind}: {(t.lines || []).slice(-1)[0] || 'starting'}</p>}
    {failed && <p className="task bad">{failed}</p>}
    <p className="vh" role="status">{said}</p>
    <Working v={v} />
    <Waits P={place} done={toThread} />
    {shelf}
    <Asks A={add} />
    <form className="composer" onSubmit={e => { e.preventDefault(); go(); }}>
      <label htmlFor="say">Message Studio</label>
      {pinned && <p className="chip" id="say-pin"><span>{chipOf(pinned)}</span><button type="button" className="btn icon sm" aria-label="Take the pinned point out of the chat box" onClick={unpin}><Icon n="x" /></button></p>}
      <div className="say-row">
        <textarea id="say" ref={sayRef} rows={2} value={text} onChange={e => setText(e.target.value)} aria-describedby={pinned ? 'say-pin say-hint' : 'say-hint'}
          placeholder={pinned ? 'Say what should change there' : 'Paste a repo or Instagram link, or say what you want'}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
        <button type="submit" className="btn send" aria-disabled={sending || undefined}><Icon n="send" /><span>Send</span></button>
      </div>
      <div className="say-tools">
        <AddFile A={add} />
        <button type="button" className="btn sm" id="rec" aria-expanded={rec.on} aria-controls={rec.on ? 'recorder' : undefined} onClick={e => rec.toggle(e.currentTarget)}><Icon n="rec" />Record</button>
        <p className="hint" id="say-hint">Enter sends. Shift and Enter starts a new line.</p>
      </div>
    </form>
  </section>;
}
