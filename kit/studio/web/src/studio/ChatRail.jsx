// The chat, the new Studio page's permanent left pane: the thread and the message box. It has no close, hide or collapse
// control; the bar beside it only resizes it (panels.js, 'studio'). Its rules are the chat page's (static/chat.html
// drawThread, richText, send), kept as data in thread.js.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { EMPTY, LAST, keyOf, kindOf, whoOf, textOf, parts, merge, changesOf, endScroll } from './thread.js';
import { failure } from './shell.js';
import { Icon } from './icons.jsx';
import { chipOf } from './point.js';
import { askLine, nameOf } from './place.js';

const fileUrl = p => '/files/' + String(p).split('/').map(encodeURIComponent).join('/');
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); return true; } catch {
    const a = document.createElement('textarea'); a.value = txt; document.body.appendChild(a); a.select(); let ok = false;
    try { ok = document.execCommand('copy'); } catch {} a.remove(); return ok;
  }
}

// what the chat's status line reads out (a copy that worked or not); ChatRail sets it while it is on the page
let announce = () => {};
// a fenced block: a script to film or delivery cues, with a Copy button
function Block({ p }) {
  const [said, setSaid] = useState('Copy');
  const copy = async () => { const ok = await copyText(p.body); setSaid(ok ? 'Copied' : 'Select and copy'); announce(ok ? `${p.title} copied` : 'Could not copy. Select the text and copy it.'); setTimeout(() => setSaid('Copy'), 2200); };
  return <div className={'cb ' + p.kind}>
    <div className="cbh"><b>{p.title}</b><span>{p.sub}</span><button type="button" className="btn sm" onClick={copy}>{said}</button></div>
    <pre>{p.body}</pre>
  </div>;
}
const Text = ({ text }) => parts(text).map((p, i) => p.t === 'block' ? <Block key={i} p={p} />
  : p.t === 'swatch' ? <span key={i}><span className="swatch" style={{ background: p.hex }} aria-hidden="true" /> {p.hex}</span> : <span key={i}>{p.v}</span>);

function Message({ m }) {
  if (m.note) return <div className="m note">{m.text}</div>;
  const ch = changesOf(m.changes);
  return <div className={'m ' + kindOf(m)}>
    <Text text={textOf(m)} />
    {[].concat(m.picture || []).map(p => <a key={p} href={fileUrl(p)} target="_blank" rel="noreferrer"><img loading="lazy" src={fileUrl(p)} alt="Picture from your agent" /></a>)}
    <small>{whoOf(m)}</small>
    {ch && <div className="chg"><b>Changed:</b> {ch.changed}<div><b>Left alone:</b> {ch.same}</div></div>}
  </div>;
}

// who the chat talks to: the agent's presence, as the chat page's header pill said it
function agentLine(v) {
  const a = (v && v.env && v.env.agent) || {};
  if (a.listening) return ['on', `Agent listening: ${a.name || 'agent'}`];
  if (a.connected) return ['warn', `Agent connected, not listening${a.name ? ': ' + a.name : ''}`];
  return ['', 'No agent connected'];
}

// pinned: a point on the picture waiting in the chat box (PointOverlay); it goes with the words when they are sent
// asks: the effects waiting to go to their cards (usePlace), each with its x; Send sends them, with words or without
export function ChatRail({ v, online, notes, send, text, setText, sayRef, pinned, unpin, sendPinned, sendRef, cards, asks, unask, sendAsks }) {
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
  const go = async () => {
    if (sending || (!text.trim() && !asks.length)) return; const t = text; setSending(true); land();
    // with a point waiting too, the words are the point's and the effects go on their own; a point with no words stays
    try {
      if (asks.length && !(await sendAsks(pinned ? '' : t))) return;
      if (pinned ? !t.trim() : asks.length) { if (!pinned) setText(cur => (cur === t ? '' : cur)); return land(); }
      if (await (pinned ? sendPinned(t) : send(t))) { setText(cur => (cur === t ? '' : cur)); land(); }
    } finally { setSending(false); }
  };
  // Cmd or Ctrl and Enter sends the chat box from anywhere on the page (keys.js)
  useEffect(() => { if (sendRef) sendRef.current = go; });
  // the effect just placed is in view, however many wait (they scroll in their own few lines)
  const chips = useRef(null), last = asks.length ? asks[asks.length - 1].key : 0;
  useLayoutEffect(() => { if (chips.current) chips.current.scrollTop = chips.current.scrollHeight; }, [last]);
  const t = v && v.task, failed = failure(v), [tone, who] = agentLine(v);
  return <section className="chat" id="chat" aria-labelledby="chat-h">
    <div className="rail-h"><h2 id="chat-h">Chat</h2><span className={'agent ' + tone}>{who}</span></div>
    <div className="thread" ref={th} onScroll={onScroll} role="log" aria-label="Messages" tabIndex={0}><div className="thread-in" ref={inner}>
      {!v ? <div className="m note">{online ? 'Loading the chat' : 'The chat comes back when Studio runs again'}</div> : !chat.length && <div className="m note">{EMPTY}</div>}
      {list.map(m => <Message key={(m.note ? '' : 'm') + m.id} m={m} />)}
      {cards}
    </div>{fresh && <button type="button" className="btn sm fresh" onClick={land}>Show the new message</button>}</div>
    {t && t.status === 'running' && <p className="task">Working on the {t.kind}: {(t.lines || []).slice(-1)[0] || 'starting'}</p>}
    {failed && <p className="task bad">{failed}</p>}
    <p className="vh" role="status">{said}</p>
    <form className="composer" onSubmit={e => { e.preventDefault(); go(); }}>
      <label htmlFor="say">Message Studio</label>
      {pinned && <p className="chip" id="say-pin"><span>{chipOf(pinned)}</span><button type="button" className="btn icon sm" aria-label="Take the pinned point out of the chat box" onClick={unpin}><Icon n="x" /></button></p>}
      {asks.length > 0 && <ul className="chips" id="say-asks" ref={chips} aria-label="Effects that go when you send">{asks.map(r => <li key={r.n} className="chip"><span>{askLine(r)}</span><button type="button" className="btn icon sm" aria-label={`Take the ${nameOf(r.id)} for card ${r.n} out of the chat box`} onClick={() => unask(r.n)}><Icon n="x" /></button></li>)}</ul>}
      {asks.length > 0 && (pinned || asks.length > 1) && <p className="hint" id="say-with">{pinned ? 'Your words go with the point. Effects go to their cards without them.' : 'Your words go with each of these effects.'}</p>}
      <div className="say-row">
        <textarea id="say" ref={sayRef} rows={2} value={text} onChange={e => setText(e.target.value)} aria-describedby={(pinned ? 'say-pin ' : '') + (asks.length ? 'say-asks say-with ' : '') + 'say-hint'}
          placeholder={pinned ? 'Say what should change there' : asks.length ? 'Add words if you like, then send' : 'Paste a repo or Instagram link, or say what you want'}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); go(); } }} />
        <button type="submit" className="btn send" aria-disabled={sending || undefined}><Icon n="send" /><span>Send</span></button>
      </div>
      <p className="hint" id="say-hint">Enter sends. Shift and Enter starts a new line.</p>
    </form>
  </section>;
}
