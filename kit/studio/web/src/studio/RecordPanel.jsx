// The recorder with the teleprompter, over the storyboard on the new Studio page: Studio's own recorder page (/record,
// RecordOnly.jsx) in a frame, so its styles never touch this page. It says when a take runs ({ live }) and when its own close
// button is pressed; closing takes the frame away, which turns the camera off. A running take is never closed over (App.jsx).
// In: live (a ref App.jsx reads: the running take, or null; live.hold() says beside the button that it has to stop first), onClose(),
//     takes (the video's takes, for whether the last one is saved), loses (a new take would clear the edit, said before Record)
import { useEffect, useRef, useState } from 'react';
import { Icon } from './icons.jsx';
import { clock } from './shell.js';
import { losesSaid } from './files.js';

export function RecordPanel({ live, onClose, takes, loses }) {
  const box = useRef(null), head = useRef(null), frame = useRef(null), [now, setNow] = useState(null), [held, setHeld] = useState(''), [done, setDone] = useState(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    for (const v of document.querySelectorAll('#stage video, #stage audio')) v.pause(); // nothing plays into the microphone
    box.current.scrollIntoView({ block: 'start' }); head.current.focus({ preventScroll: true });
    const hear = e => {
      if (e.origin !== location.origin || !frame.current || e.source !== frame.current.contentWindow || !e.data) return;
      const m = e.data.studio; if (m === 'close-recorder') close.current(); else if (m && m.live !== undefined) { live.current = m.live; setNow(m.live); if (!m.live) setHeld(''); else if (m.live.phase !== 'saving') setDone(null); }
      else if (m && m.saved !== undefined) setDone(m.saved);
    };
    addEventListener('message', hear); return () => { removeEventListener('message', hear); live.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // a take runs, so it stays open; the line beside the button says so too, as the chat is out of sight on a phone. It goes with the next phase
  live.hold = () => setHeld(live.current.phase);
  const shut = () => { if (live.current) live.hold(); onClose(); };
  // Studio makes the video file after the take is in, so "saved" waits until the take is ready
  const last = done != null && (takes || []).find(t => t.id === done), kept = done == null ? '' : last && last.status === 'ready' ? `Take ${done} saved` : last && last.status === 'failed' ? `Take ${done} was not saved` : 'Saving the take';
  const said = !now ? kept : now.phase === 'saving' ? 'Saving the take' : held === now.phase ? 'Stop the take first' : { paused: 'Paused', countdown: 'Starting' }[now.phase] || 'Recording';
  return <section className="recorder-p" id="recorder" ref={box} aria-labelledby="rec-h">
    <div className="drawer-h"><h2 id="rec-h" tabIndex={-1} ref={head}>Record a take</h2>
      <p className="rec-now"><span role="status">{said}</span>{now ? <span className="time" aria-hidden="true"> {clock(now.secs)}</span> : null}</p>
      <button type="button" className="btn icon" aria-label="Close the recorder" onClick={shut}><Icon n="x" /></button></div>
    {loses && !now && <p className="hint rec-loses">{losesSaid('A new take')}</p>}
    <iframe ref={frame} src="/record?framed" title="Recorder and teleprompter" allow="camera; microphone; clipboard-write" />
  </section>;
}
