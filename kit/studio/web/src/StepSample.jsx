import { useEffect, useRef, useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { quiet, isPaused } from './lib.jsx';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { reelTime } from './steps.js';

// "Your video so far": a few seconds of your own video with your picks, on every step (kit/studio/step-sample.mjs).
// The picture is a small file the server makes; the words are the real caption page drawn live over it, moved to the
// same moment of the reel. While a new sample is made, the last one keeps playing.
const st = stylex.create({
  // On a wide screen it floats at the top right of the step and takes no room in the column (main has a 28px gap);
  // the step leaves it room (polish.css). On a narrow one it sits in the column above the step.
  dock: { position: { default: 'sticky', '@media (max-width: 900px)': 'static' }, top: 'calc(var(--top) + 64px)', zIndex: 12, height: { default: 0, '@media (max-width: 900px)': 'auto' }, marginBottom: { default: -28, '@media (max-width: 900px)': 0 }, width: '100%', maxWidth: 1180, marginInline: 'auto', display: 'flex', justifyContent: 'flex-end', alignItems: 'flex-start', pointerEvents: 'none' },
  card: { pointerEvents: 'auto', margin: 0, padding: 8, borderRadius: 'var(--radius-lg)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--border)', backgroundColor: 'var(--card)', boxShadow: 'var(--shadow-3)', display: 'flex', flexDirection: 'column', gap: 6 },
  inline: { margin: 0, display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 360 },
  box: { position: 'relative', overflow: 'hidden', borderRadius: 'var(--radius)', backgroundColor: 'var(--muted)' },
  video: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  frame: { position: 'absolute', top: 0, left: 0, width: 1080, height: 1920, borderWidth: 0, transformOrigin: '0 0', pointerEvents: 'none', backgroundColor: 'transparent', colorScheme: 'light' },
  line: { position: 'absolute', left: 0, right: 0, bottom: 0 },
  wait: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: 8 },
  row: { display: 'flex', gap: 4, alignItems: 'center', flexWrap: 'wrap' },
  head: { display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' },
  fine: { maxWidth: '100%', margin: 0 },
});

export function StepSample({ step, s, at = null, big = false, fallback = null }) {
  const [x, setX] = useState(null), [shown, setShown] = useState(null), [sound, setSound] = useState(false), [playing, setPlaying] = useState(!isPaused());
  const [hidden, setHidden] = useState(() => localStorage.getItem('studio.sample.hide') === '1');
  const video = useRef(null), frame = useRef(null);
  // ask on every step and every change; while one is being made, ask again each second
  useEffect(() => { let live = true, timer = 0;
    const ask = () => quiet(`/api/sample?step=${step}${at != null ? `&at=${at}` : ''}`, undefined, { 'x-studio-page': '1' }).then(j => { if (!live) return; setX(j);
      if (j && j.status === 'ready') setShown(j); else if (j && (j.status === 'missing' || !j.url)) setShown(null);
      if (j && (j.status === 'building' || j.status === 'stale')) timer = setTimeout(ask, 1000); });
    ask(); return () => { live = false; clearTimeout(timer); };
  }, [step, at, s.rev, s.job]);
  // the words follow the picture: the same reel moment, every frame
  const overlay = shown && shown.overlay, parts = shown ? shown.parts : null;
  useEffect(() => { if (!overlay || hidden) return; let raf = 0;
    const tick = () => { const w = frame.current && frame.current.contentWindow, v = video.current;
      if (w && w.__ready && w.seek && v) { try { w.seek(reelTime(parts, v.currentTime)); } catch {} }
      raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [overlay, hidden, shown && shown.url]);
  useEffect(() => { const v = video.current; if (!v) return; if (playing) v.play().catch(() => {}); else v.pause(); }, [playing, shown && shown.url, hidden]);
  const making = !!x && (x.status === 'building' || x.status === 'stale');
  // nothing to show and nothing coming: the step looks as it did before (Review falls back to its cuts-only preview)
  if (!shown && !making) return fallback;
  const width = big ? 270 : 160, height = Math.round(width * 16 / 9), id = big ? 'review-sample' : 'step-sample';
  const hide = v => { setHidden(v); localStorage.setItem('studio.sample.hide', v ? '1' : '0'); };
  const body = <figure id={id} data-status={x ? x.status : 'missing'} data-step={step} data-open={hidden || big ? undefined : ''} className={[stylex.props(big ? st.inline : st.card).className, big ? 'glass-card draft-preview' : ''].join(' ').trim()} style={big ? undefined : { width: width + 18 }}>
    <figcaption {...stylex.props(st.head)}><span className="lbl">{big ? `Your video so far, ${Math.round((shown || x).dur)} s` : 'Your video so far'}</span>
      {!big && hidden && <button type="button" className="btn ghost sm" id="step-sample-show" aria-expanded="false" onClick={() => hide(false)}>Show</button>}</figcaption>
    {!(hidden && !big) && <>
      <div {...stylex.props(st.box)} style={{ width, height }}>
        {shown ? <video ref={video} key={shown.url} src={shown.url} loop muted={!sound} playsInline autoPlay={playing} aria-label="A sample of your video with your picks" {...stylex.props(st.video)} />
          : <span className="fine" role="status" {...stylex.props(st.wait)}>Making your sample</span>}
        {overlay && <iframe key={overlay} ref={frame} title="" aria-hidden="true" tabIndex={-1} src={overlay} {...stylex.props(st.frame)} style={{ transform: `scale(${width / 1080})` }} />}
        {making && <div {...stylex.props(st.line)}><ProgressBar label="Making a new sample" isLabelHidden isIndeterminate /></div>}
      </div>
      {shown && <div {...stylex.props(st.row)}>
        <button type="button" className="btn ghost sm" id={id + '-play'} onClick={() => setPlaying(!playing)}>{playing ? 'Pause' : 'Play'}</button>
        <button type="button" className="btn ghost sm" id={id + '-sound'} aria-pressed={sound} onClick={() => setSound(!sound)}>{sound ? 'Sound off' : 'Sound on'}</button>
        {!big && <button type="button" className="btn ghost sm" id="step-sample-hide" aria-expanded="true" onClick={() => hide(true)}>Hide</button>}
      </div>}
      {shown && !shown.words && step === 'start' && <p className="fine" role="status" {...stylex.props(st.fine)}>Reading your words</p>}
      <p className="fine" {...stylex.props(st.fine)}>Sample quality. The render is sharper.</p>
    </>}
  </figure>;
  return big ? body : <div {...stylex.props(st.dock)}>{body}</div>;
}
