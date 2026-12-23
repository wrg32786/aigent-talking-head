// The stage of the new Studio page: the storyboard and the video beside it (the chat page's drawBoard). The cards (each a row
// of its frames in time order, read like a comic strip, sized by the slider), the whole video as one bar to jump by, the
// sign-off with "Looks good, sign all", the enlarged frame and the animatic, and one player for the draft and the finished
// video. The frame size is kept in this browser.
// In: the page's store (useStudio: v, online, note, apply), ask(text) to put a question in the chat box unsent
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Slider } from '@astryxdesign/core/Slider';
import { ts, videoUrl, framesOf, stripOf, head, readyLine, lostLine, stepTo, SIZE, clampSize } from './board.js';
import { busy as running } from './shell.js';
import { signPlan, planSaid, skipRows, signSaid } from './signoff.js';
import { answered } from './place.js';
import { framesInOrder, canPlay } from './animatic.js';
import { useBoard } from './useBoard.jsx';
import { BoardCard } from './BoardCard.jsx';
import { Watch } from './Watch.jsx';
import { FrameViewer } from './FrameViewer.jsx';
import { Icon } from './icons.jsx';

// a choice kept in this browser; a browser that blocks storage still switches for as long as the page is open
function useKept(key, start, fix = x => x) {
  const [v, setV] = useState(() => { try { const s = localStorage.getItem(key); return s == null ? start : fix(s); } catch { return start; } });
  const set = useCallback(x => { setV(x); try { localStorage.setItem(key, String(x)); } catch {} }, [key]);
  return [v, set];
}

// the sign-off: how many cards are checked, and "Looks good, sign all" with a step that says what it signs and, for each card it
// skips, why and the way to it (jump)
function SignOff({ b, B, note, jump, sent }) {
  const line = readyLine(b), [step, setStep] = useState(false), [busy, setBusy] = useState(false), [said, setSaid] = useState(''), btn = useRef(null), h = useRef(null), back = useRef(false);
  // the step closes (Cancel, or after signing): the focus goes back to the button, or to the count when every card is signed
  useEffect(() => { if (step || !back.current) return; back.current = false; (btn.current || h.current)?.focus({ preventScroll: true }); }, [step, b]);
  const close = () => { back.current = true; setStep(false); };
  // The step is worked out from the board on screen every time it is drawn, so a card locked, changed or given a note while it
  // is open drops out of it at once. The click signs exactly what the step says at that moment, each card at its revision.
  const shown = step ? { board: b, plan: signPlan(b, sent) } : null;
  const toggle = () => { setSaid(''); setStep(o => !o); };
  // the person's own click only: a script's synthetic click is no sign-off
  const go = async e => {
    if (!e.isTrusted || busy || !shown || !shown.plan.sign.length) return;
    setBusy(true);
    try { const r = await B.signAll(shown.board, sent), s = signSaid(r); setSaid(s); note(s); close(); } finally { setBusy(false); }
  };
  const all = b.signoff && b.signoff.allReady;
  return <section className={'signoff ' + line.tone} aria-labelledby="so-h">
    <div className="so-row">
      <h3 id="so-h" tabIndex={-1} ref={h}>{line.count}</h3>
      {!all && <button type="button" ref={btn} className="btn" aria-expanded={step} aria-controls={step ? 'so-step' : undefined} onClick={toggle}>Looks good, sign all</button>}
    </div>
    <p>{line.text}</p>
    {shown && <div className="so-step" id="so-step" role="group" aria-label="Sign all the cards">
      <p id="so-plan">{planSaid(shown.plan)}</p>
      {shown.plan.skip.length > 0 && <ul className="so-skips">{skipRows(shown.plan).map(s => <li key={s.n}><span>{s.says}</span><button type="button" className="btn sm" onClick={() => jump(s.n)}>Go to card {s.n}</button></li>)}</ul>}
      <div className="so-btns">
        {shown.plan.sign.length > 0 && <button type="button" className="btn" aria-describedby="so-plan" aria-disabled={busy || undefined} onClick={go}>{busy ? 'Signing' : `Sign ${shown.plan.sign.length === 1 ? 'one card' : shown.plan.sign.length + ' cards'}`}</button>}
        <button type="button" className="btn ghost" onClick={close}>{shown.plan.sign.length ? 'Cancel' : 'Close'}</button>
      </div>
    </div>}
    <p className="vh" role="status">{said}</p>
    {said && !shown ? <p className="hint">{said}</p> : null}
  </section>;
}

// the whole video as one bar: a stretch per card as long as it is, ticks for what is placed on it, a dashed line over a card
// an effect waits on, the playhead
function Strip({ b, cur, stripRef, onJump, waits }) {
  return <nav className="strip" aria-label="The whole video, card by card" ref={stripRef}>
    <div className="segs">{stripOf(b).map(s => <button key={s.n} data-n={s.n} type="button" className={'seg' + (s.ready ? ' ok' : '') + (s.locked ? ' lk' : '') + (cur === s.n ? ' cur' : '') + (waits.has(s.n) ? ' wait' : '')}
      style={{ flexGrow: s.grow }} aria-label={s.label + (waits.has(s.n) ? ', an effect waits here' : '')} aria-current={cur === s.n ? 'true' : undefined} onClick={() => onJump(s.n)}>
      <span>{s.n}</span>{s.ticks.map((t, i) => <i key={i} style={{ insetInlineStart: t + '%' }} />)}
    </button>)}</div>
    <span className="head" aria-hidden="true" />
  </nav>;
}

function Extras({ b, ask }) {
  const mu = b.music || {}, lost = lostLine(b);
  return <>
    <p className="vh" role="status">{lost || ''}</p>
    {lost && <div className="bar lost"><p>{lost}</p><button type="button" className="btn sm" onClick={() => ask.dismissLost()}>Dismiss</button></div>}
    <div className="facts">
      {b.estimate && b.estimate.text ? <p>{b.estimate.text}</p> : null}
      {b.pace ? <div className="fact"><p><b>Pace</b> {b.pace.wps} words a second, {b.pace.pausesOver05} pause{b.pace.pausesOver05 === 1 ? '' : 's'} over 0.5 s{b.pace.longestPause ? `, the longest ${b.pace.longestPause} s` : ''}.</p><button type="button" className="btn sm" onClick={() => ask.chat('Cut the dead air and tighten the pace.')}>Cut the dead air</button></div> : null}
      <div className="fact"><p><b>Music</b> {mu.file ? `${mu.title}${mu.beatSync ? ', cuts on the beat' : ''}` : mu.bed === 'none' ? 'none' : mu.title || 'Studio picks when it drafts'}.</p><button type="button" className="btn sm" onClick={() => ask.chat('Change the music:')}>Ask for other music</button></div>
      {b.motion ? <label className="chk"><input type="checkbox" checked={!!b.motion.locked} onChange={e => ask.pin({ action: e.target.checked ? 'lock' : 'unlock', kind: 'motion' })} /> Lock the motion track ({b.motion.track})</label> : null}
    </div>
    {b.previews && b.previews.status && b.previews.status !== 'ready' ? <p className="hint">{b.previews.status === 'building' ? 'Drawing the previews with titles and B-roll.' : 'The pictures below are plain frames of your take: ' + (b.previews.why || 'no previews')}</p> : null}
    {(b.fonts || []).map((f, i) => <figure key={i} className="fonts"><figcaption>Title fonts{b.fonts.length > 1 ? `, ${f.title}` : ''}. Left: the reel. Right: your titles.</figcaption><img loading="lazy" src={'/files/' + String(f.picture).split('/').map(encodeURIComponent).join('/')} alt="The reel's title words next to yours" /></figure>)}
    {b.consulted && b.consulted.length ? <details className="consulted"><summary>What the agent consulted</summary><ul>{b.consulted.map((r, i) => <li key={i}>{r.tool}: {r.item}</li>)}</ul></details> : null}
  </>;
}

// keysRef: filled with what the keys and the commands do on the stage (keys.js); onPin: a point pinned to the chat box;
// place: the effects being placed on cards (usePlace, with drop(id, card number, moment)); send(route, body): a point sent from the picture; onBoard(board): for the chat's questions (its editor mode) and the Music drawer
export function Storyboard({ S, ask, keysRef, onPin, send, onBoard, pinWaiting, onPinWaiting, place }) {
  // the board, with the notes the agent has answered marked so (place.js): a new object only when the board or one of them changes
  const B = useBoard(S.v, S.note, S.apply), raw = B.b, done = answered(raw, S.v && S.v.state && S.v.state.chat).join();
  const b = useMemo(() => { if (!raw || !raw.openNotes) return raw; const d = done.split(','); return { ...raw, openNotes: raw.openNotes.map((x, i) => ({ ...x, done: d[i] === 'true' })) }; }, [raw, done]);
  const [size, setSize] = useKept('sbsize', SIZE.start, clampSize);
  const watch = useRef({}), stripRef = useRef(null), [cur, setCur] = useState(null), [lb, setLb] = useState(null);
  const ready = !!(b && b.ready && Array.isArray(b.cards));
  const frames = useMemo(() => (ready ? framesInOrder(b, framesOf) : []), [b, ready]);
  const firsts = useMemo(() => { const m = {}; let k = 0; if (ready) for (const c of b.cards) { m[c.n] = k; k += framesOf(c).length; } return m; }, [b, ready]);
  // the playhead on the bar, set straight on the element so the board is not drawn again while the video plays
  // on the card's own drawn segment, so it stays true when short cards are drawn wider than their seconds or the bar wraps
  const onTime = useCallback((t, n) => {
    const s = stripRef.current, seg = s && n != null && s.querySelector(`.seg[data-n="${n}"]`), c = seg && b.cards.find(x => x.n === n);
    if (seg && c) { const f = Math.min(1, Math.max(0, (t - c.start) / Math.max(0.01, c.end - c.start))), rtl = getComputedStyle(seg).direction === 'rtl';
      s.style.setProperty('--hx', (seg.offsetLeft + (rtl ? 1 - f : f) * seg.offsetWidth).toFixed(1) + 'px'); s.style.setProperty('--hy', seg.offsetTop + 'px'); s.style.setProperty('--hh', seg.offsetHeight + 'px'); }
    setCur(x => (x === n ? x : n));
  }, [b]);
  // focus and a jump land below the stuck strip, however many rows it wraps to
  useEffect(() => { const s = stripRef.current, root = document.documentElement; if (!s || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => root.style.setProperty('--strip-h', s.offsetHeight + 'px')); ro.observe(s); return () => { ro.disconnect(); root.style.removeProperty('--strip-h'); }; }, [ready]);
  // a jump is instant: the strip is how the board is crossed, often, and from the keyboard too
  const focused = useRef(null), [retrying, setRetrying] = useState(false), tries = useRef(0), refocus = useRef(false);
  const jump = n => { const el = document.getElementById('card-' + n); if (!el) return; el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); focused.current = n; };
  useEffect(() => { onBoard && onBoard(b); }, [b]); // eslint-disable-line react-hooks/exhaustive-deps
  // point at an enlarged frame: its picture closes first and gives the focus back (in a moment), then the crosshair opens on the same moment
  const aimAt = useRef(null), pointFrom = t => { aimAt.current = t; setLb(null); };
  useEffect(() => { if (lb || aimAt.current == null) return; const t = aimAt.current; aimAt.current = null; setTimeout(() => watch.current.pointAt && watch.current.pointAt(t), 60); }, [lb]);
  // after Load it again works, the focus goes to the board's heading, so a screen reader is told where it is
  useEffect(() => { if (refocus.current && ready) { refocus.current = false; document.getElementById('stage-h')?.focus({ preventScroll: true }); } }, [ready]);
  const retry = async () => { if (retrying) return; setRetrying(true); refocus.current = true; try { const nb = await B.retry(); if (nb && nb.failed) { tries.current++; refocus.current = false; } } finally { setRetrying(false); } };
  // a moment the video on the stage cannot show: said in the chat and, since that can be far above, on its card, until another video is there
  const [miss, setMiss] = useState(null), video = videoUrl(b && b.preview), missed = (t, text) => { S.note(text); setMiss({ n: (b.cards.findLast(c => c.start <= t) || b.cards[0]).n, text }); };
  useEffect(() => setMiss(null), [video]);
  const shortSaid = (end, t) => missed(t, `This preview shows only the first ${Math.round(end)} seconds of the draft. Press Quick render in the top bar to see all of it, then try again.`);
  // asked for at the player (no moment of a card), it is said there: the page stays where it is
  const oldSaid = t => { const text = 'This video is from an older draft, so that moment may have changed. Press Quick render in the top bar, then point again.'; if (t != null) return missed(t, text); S.note(text); setMiss({ n: null, text }); };
  const asks = { chat: ask, pin: B.pin, dismissLost: () => B.pin({ action: 'dismiss-lost' }) };
  const act = { ready: B.ready, textOk: B.textOk, sendNote: B.sendNote, pin: B.pin, library: B.library };
  const job = S.v && S.v.state && S.v.state.job;
  // the card the keys act on: the one playing, else the last one gone to
  // the card the focus is in comes first, then the one playing, then the last one gone to
  const inFocus = () => { const a = document.activeElement, el = a && a.closest && a.closest('.bcard'); return el ? +el.id.slice(5) : null; };
  const curCard = () => ready && b.cards.find(c => c.n === (inFocus() ?? cur ?? focused.current));
  const step = d => { if (!ready) return; const n = stepTo(b.cards, inFocus() ?? cur ?? focused.current, d), c = b.cards.find(x => x.n === n); if (!c) return; jump(n); if (watch.current.seek) watch.current.seek(c.start); };
  useEffect(() => { if (!keysRef) return; keysRef.current = {
    retry: B.retry, prev: () => step(-1), next: () => step(1),
    point: () => (watch.current.point ? watch.current.point() : false), unpoint: () => (watch.current.unpoint ? watch.current.unpoint() : false),
    approve: () => { const c = curCard(); if (!c) return S.note('Play a card or click one first, then tick Looks good on it.'); if (c.ready) return S.note(`Card ${c.n} is already signed.`); act.ready(c, true).then(ok => ok && S.note(`Card ${c.n}: looks good, signed.`)); },
    play: () => watch.current.toggle && watch.current.toggle(), pause: () => watch.current.pause && watch.current.pause(),
    back: () => watch.current.seek && watch.current.seek(-watch.current.jump, true), forward: () => watch.current.seek && watch.current.seek(watch.current.jump, true),
  }; }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!S.online || !S.v || (B.loading && !b)) return <section className="stage" id="stage" aria-labelledby="stage-h"><div className="empty">
    <Icon n="film" /><h2 id="stage-h">{!S.online ? 'Studio is not running' : 'Loading the storyboard'}</h2>
    {!S.online ? <p>Start Studio again and this page reconnects by itself.</p> : null}
  </div></section>;
  // the board could not be read: say so, with what Studio said and a way to try again (nothing else reloads it until the video changes)
  if (b && b.failed) return <section className="stage" id="stage" aria-labelledby="stage-h"><div className="empty">
    <Icon n="film" /><h2 id="stage-h" tabIndex={-1}>{tries.current ? 'The storyboard still did not load' : 'The storyboard did not load'}</h2>
    <p>{b.offline ? 'Studio did not answer the page. If it just restarted, load it again.' : 'Studio said: ' + b.failed}</p>
    <p className="hint">If it still does not load, ask in the chat to draft the storyboard again.</p>
    <button type="button" className="btn" aria-disabled={retrying || undefined} onClick={retry}>{retrying ? 'Loading' : 'Load it again'}</button>
    <p className="vh" role="status">{retrying ? 'Loading the storyboard' : tries.current ? 'The storyboard still did not load' : ''}</p>
  </div></section>;
  if (!ready) return <section className="stage" id="stage" aria-labelledby="stage-h"><div className="sb">
    {b && b.preview ? <Watch b={b} apiRef={watch} versions={B.versions} compare={B.compare} /> : null}
    <div className="empty">
      <Icon n="film" /><h2 id="stage-h">{job ? `Storyboard: ${String((b && b.why) || 'not drafted yet').replace(/\.$/, '')}` : 'No video yet'}</h2>
      <p>{job ? 'This is where the draft shows up: every line you say as a card, with the cut, titles, B-roll and effects on it, and the draft to watch. You change it by asking in the chat, for example \u201con card 3, swap the B-roll\u201d.'
        : 'Say what the video is in the chat to start one. The storyboard shows here once there is a draft.'}</p>
    </div>
  </div></section>;

  return <section className="stage" id="stage" aria-labelledby="stage-h" style={{ '--ar': b.canvas ? `${+b.canvas[0]} / ${+b.canvas[1]}` : undefined, '--fk': b.canvas && +b.canvas[0] > +b.canvas[1] ? 2 : 1 }}>
    <div className="sb">
      <Watch b={b} apiRef={watch} onTime={onTime} onShort={shortSaid} onOld={oldSaid} versions={B.versions} compare={B.compare} onPin={onPin} send={send} pinWaiting={pinWaiting} onPinWaiting={onPinWaiting} onReview={S.review} reviewOff={running(S.v)} miss={miss && miss.n == null ? miss : null} />
      <div className="board">
        <div className="sb-head">
          <div className="sb-title"><h2 id="stage-h" tabIndex={-1}>Storyboard</h2><p className="hint">{head(b)}</p></div>
          <div className="sb-tools">
            {canPlay(b) && frames.length > 0 && <button type="button" className="btn sm icon-l" onClick={() => setLb({ i: 0, play: true })}><Icon n="play" />Play the animatic</button>}
            <div className="size"><Slider label="Frame size" min={SIZE.min} max={SIZE.max} step={SIZE.step} value={size} onChange={x => setSize(clampSize(x))} valueDisplay="none" width={140} /></div>
          </div>
        </div>
        <SignOff b={b} B={B} note={S.note} jump={jump} sent={place.sent} />
        <Extras b={b} ask={asks} />
        <Strip b={b} cur={cur} stripRef={stripRef} onJump={jump} waits={new Set(place.waiting.map(r => r.n))} />
        <div className="cards">{b.cards.map(c => <BoardCard key={c.n} b={b} c={c} size={size} first={firsts[c.n] || 0} cur={cur === c.n} act={act} watch={watch} place={place} miss={miss && miss.n === c.n ? miss : null}
          onEnlarge={i => setLb({ i, play: false })} />)}</div>
      </div>
    </div>
    <FrameViewer b={b} frames={frames} open={lb} onClose={() => setLb(null)} onPoint={b.preview ? pointFrom : null} />
  </section>;
}

