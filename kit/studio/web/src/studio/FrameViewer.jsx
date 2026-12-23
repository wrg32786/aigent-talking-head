// The enlarged frame and the animatic on the new Studio page: Astryx's Lightbox over the Board's frames in time order, one
// at a time, with previous and next (buttons, arrow keys, a swipe) and Escape to close. The animatic plays the stills in time
// with the take's own sound, before any render (animatic.js); a frame chosen while it plays carries on from there.
// Point at this frame closes the picture and opens the crosshair over the same moment of the video.
// In: the board (take, seconds), the frames in order (animatic.js framesInOrder), open: { i, play } or null, onClose(),
//     onPoint(moment), when there is a video to point at
import { useEffect, useRef, useState } from 'react';
import { Lightbox } from '@astryxdesign/core/Lightbox';
import { fileUrl, ts } from './board.js';
import { pieceAt, seekOf, frameAt, endOf, canPlay, DRIFT } from './animatic.js';
import { Icon } from './icons.jsx';

export function FrameViewer({ b, frames, open, onClose, onPoint }) {
  const [i, setI] = useState(0), [playing, setPlaying] = useState(false), anim = useRef(null);
  const stop = () => { const a = anim.current; if (!a) return; cancelAnimationFrame(a.raf); a.audio.pause(); anim.current = null; setPlaying(false); };
  const start = t0 => {
    stop(); const take = (b.take || []).filter(x => x && x.file); if (!take.length) return;
    const audio = new Audio(), end = endOf(b), a = { audio, t0, w0: performance.now(), raf: 0, p: undefined };
    anim.current = a; setPlaying(true);
    const tick = () => {
      if (anim.current !== a) return;
      const now = a.t0 + (performance.now() - a.w0) / 1000; if (now >= end) return stop();
      const p = pieceAt(take, now), jump = p !== a.p; a.p = p;
      if (p) { const u = fileUrl(p.file), want = seekOf(p, now); if (!audio.src.endsWith(u)) audio.src = u; if (audio.readyState >= 1 && (jump || Math.abs(audio.currentTime - want) > DRIFT)) audio.currentTime = want; if (audio.paused) audio.play().catch(() => {}); }
      else audio.pause(); // a pad between pieces is silence
      const k = frameAt(frames, now); setI(cur => (cur === k ? cur : k));
      a.raf = requestAnimationFrame(tick);
    };
    tick();
  };
  useEffect(() => { if (!open) return stop(); setI(open.i); if (open.play) start(frames[open.i] && frames[open.i].at || 0); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stop(), []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open || !frames.length) return null;
  const can = canPlay(b), toggle = () => (playing ? stop() : start(frames[i] && frames[i].at || 0));
  const media = frames.map((f, k) => ({
    src: fileUrl(f.file), alt: f.alt,
    caption: <span className="lb-cap">
      <span><b>Card {f.card}</b>{f.at != null ? `, ${ts(f.at)}` : ''}{f.fires.length ? `: ${f.fires.join(', ')}` : ''}</span>
      {can && <button type="button" className="btn sm" aria-pressed={playing} onClick={toggle}>{playing ? 'Pause the animatic' : 'Play the animatic'}</button>}
      {onPoint && f.at != null && <button type="button" className="btn sm icon-l" onClick={() => { stop(); onPoint(f.at); }}><Icon n="aim" />Point at this frame</button>}
    </span>,
  }));
  return <Lightbox isOpen media={media} index={Math.min(i, frames.length - 1)}
    onIndexChange={k => { setI(k); if (anim.current) start(frames[k] && frames[k].at || 0); }}
    onOpenChange={o => { if (!o) { stop(); onClose(); } }} />;
}
