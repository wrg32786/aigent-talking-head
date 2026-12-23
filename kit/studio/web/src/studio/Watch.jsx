// Watching on the new Studio page: one Media Chrome player for the draft and the finished video (the newest one, labelled
// rough or final, as the chat page's stage was), and the versions of the edit under it (undo, redo, what changed).
// A card's Play button plays that card's moment here and stops at its end, so there is one transport for the whole stage;
// the moment last watched inside a card goes with a note written under it. Keys: Space, the arrows and the player's own.
// In: the board (preview, canvas, versions, cards), apiRef (filled with playCard, pointAt and watching), onTime(t, card) as it plays
import { useEffect, useRef, useState } from 'react';
import { MediaController, MediaControlBar, MediaPlayButton, MediaTimeRange, MediaTimeDisplay, MediaMuteButton, MediaFullscreenButton } from 'media-chrome/react';
import { fileUrl, videoUrl, previewLabel, ratio, isWide, cardAt } from './board.js';
import { PointOverlay } from './PointOverlay.jsx';
import { Miss } from './BoardCard.jsx';
import { JUMP } from './keys.js';

const RECENT = 120000; // a moment watched in the last 2 minutes goes with a note on its card (the chat page's playAt)

function Versions({ vs, versions, compare }) {
  const [cmp, setCmp] = useState(null), [busy, setBusy] = useState(''), box = useRef(null);
  // a comparison opens under the versions, inside a column that may be capped: its heading is brought into the column's view
  // when the column scrolls, the See what changed row goes to its top with the comparison under it; else its heading comes into view
  useEffect(() => { if (!cmp || !box.current) return; const col = box.current.closest('.watch'), row = box.current.parentNode.querySelector('.vbtns');
    if (col && row && col.scrollHeight > col.clientHeight) col.scrollTop += row.getBoundingClientRect().top - col.getBoundingClientRect().top - 8; else box.current.querySelector('h3')?.scrollIntoView({ block: 'nearest' }); }, [cmp]);
  if (!vs || !vs.count) return null;
  const go = async (a, fn) => { setBusy(a); try { await fn(); } finally { setBusy(''); } };
  return <div className="versions">
    <p className="vline"><span>Version {vs.at}{vs.count > 1 ? ` of ${vs.count}` : ''}</span></p>
    <div className="vbtns" role="group" aria-label="Versions of the edit">
      <button type="button" className="btn sm" aria-disabled={!vs.undo || !!busy || undefined} onClick={() => vs.undo && !busy && go('undo', () => versions('undo'))}>Undo the last change</button>
      <button type="button" className="btn sm" aria-disabled={!vs.redo || !!busy || undefined} onClick={() => vs.redo && !busy && go('redo', () => versions('redo'))}>Redo</button>
      <button type="button" className="btn sm" aria-expanded={!!cmp} aria-disabled={!vs.undo || !!busy || undefined}
        onClick={() => { if (cmp) return setCmp(null); if (vs.undo && !busy) go('cmp', async () => setCmp(await compare())); }}>See what changed</button>
    </div>
    {cmp && <section ref={box} className="cmp" tabIndex={0} aria-label={`Version ${cmp.from} and version ${cmp.to}`}>
      <h3>Version {cmp.from} and version {cmp.to}</h3>
      <p>{(cmp.changed || []).join('; ') || 'The same.'}</p>
      <p className="hint">The same in both: {(cmp.same || []).join(', ') || 'nothing'}</p>
      {(cmp.cards || []).filter(x => x.before || x.after).map(x => <figure key={x.card} className="cmp-card">
        <figcaption>Card {x.card}, before and after</figcaption>
        <div className="cmp-pair">{[['before', x.before], ['after', x.after]].map(([k, u]) => u ? <img key={k} loading="lazy" src={u} alt={`Card ${x.card} ${k}`} /> : <span key={k} className="cmp-none">No picture {k}</span>)}</div>
      </figure>)}
    </section>}
  </div>;
}

export function Watch({ b, apiRef, onTime, onShort, onOld, versions, compare, onPin, send, pinWaiting, onPinWaiting, onReview, reviewOff, miss }) {
  const p = b && b.preview, L = previewLabel(p), vid = useRef(null), mc = useRef(null), stopAt = useRef(null), seen = useRef({}), raf = useRef(0);
  const [aiming, setAiming] = useState(false), aimFrom = useRef(null), aimBtn = useRef(null), aimingRef = useRef(false);
  aimingRef.current = aiming;
  // point at the frame on screen: the video pauses and the crosshair opens over it; closing it gives the focus back
  // the opener is the control itself, also inside the player's own controls (the scrub bar's input is in its shadow root)
  // never on a video of an older draft, whose moments are not this board's. t: the moment a card asked for; none from the button and C, so that is said here
  const point = t => { const v = vid.current; if (!v || !src || !b || !b.ready) return false; if (L.old) { onOld(t); return false; } if (pinWaiting) { onPinWaiting(); return false; } v.pause(); stopAt.current = null; later.current = null; let f = document.activeElement; while (f && f.shadowRoot && f.shadowRoot.activeElement) f = f.shadowRoot.activeElement; aimFrom.current = f; setAiming(true); return true; };
  // keep: the focus already went somewhere the person chose (or the chat box takes it), so it is not moved back; false: they are
  // scrolling the stage, so it goes back without moving it. Else what opened it, a card further down too, comes back into view
  const unaim = keep => { setAiming(false); const f = aimFrom.current; aimFrom.current = null; if (!keep) (f && f.isConnected && f !== document.body ? f : aimBtn.current)?.focus({ preventScroll: keep === false }); };
  // an open crosshair keeps the video it was opened on: a new one would start at 0:00 under it. It comes when the crosshair closes
  const shown = useRef(''), src = (aiming && shown.current) || videoUrl(p); shown.current = src;
  // the draft's sample is only its first seconds: a moment after its end is said (onShort, with that moment), never shown as the last frame it has
  const short = t => { const v = vid.current, end = v && v.duration; if (!(end > 0) || t < end) return false; onShort(end, t); return true; };
  // and that end is known only once the video's first bytes are here: a moment asked for before that waits for them,
  // until the person plays, pauses or moves the video themselves
  const later = useRef(null), known = fn => { const v = vid.current; if (!v || !src) return false; if (v.duration > 0) { later.current = null; return fn(); } later.current = fn; return true; };
  useEffect(() => {
    apiRef.current = {
      // play one card's moment, from its start to its end
      // (checked every frame while it plays, so it stops on the card's last frame, not up to a quarter second into the next)
      playCard(c) { return known(() => {
        const v = vid.current; if (short(c.start)) return false; stopAt.current = c.end; v.currentTime = c.start; v.play().catch(() => {});
        cancelAnimationFrame(raf.current); const watch = () => { if (stopAt.current == null) return; if (v.currentTime >= stopAt.current - 0.03) { v.pause(); stopAt.current = null; return; } raf.current = requestAnimationFrame(watch); };
        raf.current = requestAnimationFrame(watch); return true;
      }); },
      // the moment of card n last watched, when it was a moment ago
      watching(n) { const s = seen.current[n]; return s && Date.now() - s.ts < RECENT ? +s.t.toFixed(2) : null; },
      hasVideo: !!src,
      point,
      // point at another moment (a card, an enlarged frame): the player goes to it, with the crosshair open over it
      pointAt(t) { if (L && L.old) return point(t); return known(() => { if (short(t) || !point()) return false; apiRef.current.seek(t); return true; }); },
      // Escape with the focus away from the crosshair: closes it; true when it was open
      unpoint() { if (!aimingRef.current) return false; unaim(); return true; },
      // the transport, for Space, J, K and L
      toggle() { const v = vid.current; if (!v || !src) return; stopAt.current = null; if (v.paused) v.play().catch(() => {}); else v.pause(); },
      pause() { const v = vid.current; later.current = null; if (v) v.pause(); },
      seek(t, by) { const v = vid.current; if (!v || !src) return; stopAt.current = null; later.current = null; v.currentTime = Math.max(0, Math.min(v.duration || 1e9, by ? v.currentTime + t : t)); },
      time() { const v = vid.current; return v ? v.currentTime : 0; },
      jump: JUMP,
    };
  }, [apiRef, src, b, pinWaiting]);
  useEffect(() => { seen.current = {}; stopAt.current = null; later.current = null; return () => cancelAnimationFrame(raf.current); }, [src]);
  // the controls stay on screen while it plays: an editor reads the time all the time (Media Chrome hides them after 2 s)
  useEffect(() => { if (mc.current) mc.current.setAttribute('autohide', '-1'); });
  // the page's own C, J, K and L (keys.js) mean the same inside the player: Media Chrome's captions key and 10 s seeks are off
  useEffect(() => { if (mc.current) mc.current.setAttribute('hotkeys', 'noc noj nok nol'); });
  const tick = () => {
    const v = vid.current; if (!v) return; const t = v.currentTime;
    if (stopAt.current != null && t >= stopAt.current - 0.03) { v.pause(); stopAt.current = null; }
    const n = b && b.ready ? cardAt(b, t) : null; if (n != null && !v.paused) seen.current[n] = { t, ts: Date.now() };
    onTime && onTime(t, n);
  };
  const paused = () => { const v = vid.current; if (!v) return; const n = b && b.ready ? cardAt(b, v.currentTime) : null; if (n != null) seen.current[n] = { t: v.currentTime, ts: Date.now() }; };
  if (!p) return <section className="watch" aria-labelledby="watch-h"><h2 id="watch-h" className="vh">The video</h2>
    <div className="mat empty-mat" style={{ aspectRatio: ratio(b) }}><p>No video of this draft yet. Quick render, in the top bar, makes one in one to three minutes.</p></div></section>;
  return <section className={'watch' + (isWide(b) ? ' wide' : '')} aria-labelledby="watch-h">
    <h2 id="watch-h" className="vh">The video</h2>
    {/* the controls sit under the picture, never over it: the bottom of a reel is where its captions are */}
    <div className="player">
    <div className="matbox">
    <MediaController id="sb-player" ref={mc} className="mat" style={{ aspectRatio: ratio(b) }}>
      <video slot="media" ref={vid} src={src} poster={b && b.cards && b.cards[0] && b.cards[0].thumb ? fileUrl(b.cards[0].thumb) : undefined} playsInline preload="metadata" aria-label={`${L.kind} ${L.what} of this video`}
        onLoadedMetadata={() => later.current && known(later.current)} onTimeUpdate={tick} onSeeked={tick} onPlay={() => { later.current = null; }} onPause={() => { stopAt.current = null; later.current = null; paused(); }} />
    </MediaController>
    <PointOverlay video={vid} on={aiming} onClose={unaim} onPin={onPin} send={send} videoPath={p.file} />
    </div>
      {/* the scrub bar the full width of the picture, the buttons and the time under it: fits a player 220 px wide */}
      <MediaControlBar mediacontroller="sb-player" className="mc-range"><MediaTimeRange /></MediaControlBar>
      <MediaControlBar mediacontroller="sb-player">
        <MediaPlayButton />
        <MediaTimeDisplay showDuration />
        <span className="mc-grow" />
        <MediaMuteButton />
        <MediaFullscreenButton />
      </MediaControlBar>
    </div>
    <p className="vh" role="status">{L.old ? L.note : ''}</p>
    <div className={'wbar' + (L.old ? ' old' : '')}>
      <p><b>{L.kind}</b>, {L.what}{L.old ? '. ' + L.note : ''}</p>
      {L.checked && <p className={'checked ' + L.checked.tone}>{L.checked.text}</p>}
      {b && b.ready ? <button type="button" className="btn sm" ref={aimBtn} aria-pressed={aiming} onMouseDown={e => aiming && e.preventDefault()} onClick={() => (aiming ? unaim() : point())}>Point at something</button> : null}
      {onReview ? <button type="button" className="btn sm" aria-disabled={reviewOff || undefined} onClick={() => !reviewOff && onReview(p.file)}>Send to review</button> : null}
      {miss ? <Miss miss={miss} /> : null}
    </div>
    <Versions vs={b && b.versions} versions={versions} compare={compare} />
  </section>;
}
