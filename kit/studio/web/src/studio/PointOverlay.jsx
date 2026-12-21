// Point at the picture on the new Studio page: over the paused player, a click places a spot and a drag marks a region (with
// a grab of the frame); from the keyboard, the arrows move the crosshair and Enter places the spot. A box beside the point
// asks what should change there, and sends it (POST /api/point or /api/comment) or pins it to the chat box as a chip. Escape
// closes it. Rules in point.js; what is at a spot comes from GET /api/point (the server's own reading of the card).
// In: the video element, the moment, on(): whether it is open, onClose(), onPin(point), send(route, body), the job's video path
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { spot, region, boxAt, pinBox, routeOf } from './point.js';
import { call } from './store.jsx';

const STEP = 0.02, BIG = 0.1; // the arrow keys move the crosshair 2% of the picture, 10% with Shift
const at = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

// a still of the region, from the video itself (same origin, so the canvas may be read), as a JPEG data URL
function grab(v, r) {
  try {
    const W = v.videoWidth, H = v.videoHeight; if (!W || !H) return null;
    const c = document.createElement('canvas'), sx = Math.round(r.x * W), sy = Math.round(r.y * H), sw = Math.max(1, Math.round(r.w * W)), sh = Math.max(1, Math.round(r.h * H));
    const k = Math.min(1, 1280 / Math.max(sw, sh)); c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85);
  } catch { return null; }
}

export function PointOverlay({ video, on, onClose, onPin, send, videoPath }) {
  const el = useRef(null), field = useRef(null), ptRef = useRef(null), [cross, setCross] = useState({ x: 0.5, y: 0.5 }), [drag, setDrag] = useState(null), [pin, setPin] = useState(null);
  const [text, setText] = useState(''), [what, setWhat] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  // an area without a drag: Space (or Mark an area, then a click) marks one corner, and Enter (or a second click) the other
  const [corner, setCorner] = useState(null), [area, setArea] = useState(false);
  const textRef = useRef(''), pinRef = useRef(null); textRef.current = text; pinRef.current = pin;
  // The box closes by itself (the focus left, the stage scrolled): words typed in it go to the chat box with the point, so
  // nothing typed is lost. keep: leave the focus where it went; otherwise it goes back to what opened the crosshair.
  // once per box: a scroll close moves the focus, and that blur must not carry the words a second time
  const gone = useRef(false);
  const leave = keep => { if (gone.current) return; gone.current = true; const words = textRef.current.trim(); if (pinRef.current && words) { onClose(keep); onPin(pinRef.current, words, false); } else onClose(keep); };
  // the box closes when the stage scrolls under it (it would stand over other controls), keeping the focus where it went
  // only the stage's or the page's own scroll, never the chat's
  useEffect(() => {
    if (!pin) return;
    const off = e => { const s = e.target; if (s === document || (s && s.contains && s.contains(el.current))) leave(false); };
    const timer = setTimeout(() => window.addEventListener('scroll', off, true), 150);
    return () => { clearTimeout(timer); window.removeEventListener('scroll', off, true); };
  }, [pin]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!on) { setPin(null); setDrag(null); setText(''); setErr(''); setCorner(null); setArea(false); return; } el.current?.scrollIntoView({ block: 'nearest' }); el.current?.focus({ preventScroll: true }); }, [on]); // the picture comes into view, at once
  // the box takes the focus when it opens; when it closes and the crosshair stays, the crosshair takes it back
  const had = useRef(false);
  useEffect(() => { if (pin) { had.current = true; field.current?.focus({ preventScroll: true }); } else if (had.current && on) { had.current = false; el.current?.focus({ preventScroll: true }); } }, [pin, on]);
  // the crosshair's mark needs its size: drawn again once it is on screen, and whenever it is resized
  const [, redraw] = useState(0);
  useLayoutEffect(() => { if (!on || !el.current || typeof ResizeObserver !== 'function') return; redraw(n => n + 1); const ro = new ResizeObserver(() => redraw(n => n + 1)); ro.observe(el.current); return () => ro.disconnect(); }, [on]);
  // the box as drawn (its buttons wrap on a phone): moved up and in until all of it is inside the window
  useLayoutEffect(() => { const p = ptRef.current; if (!p) return; const r = p.getBoundingClientRect();
    if (r.bottom > innerHeight - 8) { const above = pin.pos.y - r.height - 14; p.style.top = (above >= 8 ? above : Math.max(8, innerHeight - r.height - 8)) + 'px'; } if (r.right > innerWidth - 8) p.style.left = Math.max(8, innerWidth - r.width - 8) + 'px'; }, [pin, what, err]);
  if (!on) return null;
  const v = video.current, box = () => el.current.getBoundingClientRect(), size = () => [v ? v.videoWidth : 0, v ? v.videoHeight : 0];
  const t = v ? +v.currentTime.toFixed(2) : 0;
  // a spot or a region is placed: ask what is there (for a spot), and open the box beside it
  const place = (p, sx, sy) => {
    const pos = { ...pinBox(sx, sy, innerWidth, innerHeight), y: sy };
    const full = p.region ? { ...p, t, video: videoPath, image: grab(v, p.region) } : { ...p, t };
    gone.current = false; setPin({ ...full, pos }); setWhat(p.region ? `A region of the frame at ${at(t)}` : at(t)); setErr('');
    if (!p.region) call(`/api/point?t=${t}&x=${p.x}&y=${p.y}`).then(w => { setWhat(`${at(t)}, card ${w.card}: ${w.what}`); setPin(q => (q ? { ...q, card: w.card, what: w.what } : q)); }).catch(e => setWhat(e.message));
  };
  const down = e => { if (pin || e.button !== 0) return; const [w, h] = size(), s = spot(box(), w, h, e.clientX, e.clientY); if (!s) return; e.currentTarget.setPointerCapture(e.pointerId); setDrag({ a: s, b: s }); };
  const move = e => { if (!drag && !corner) return; const [w, h] = size(), s = spot(box(), w, h, e.clientX, e.clientY); if (!s) return; if (drag) setDrag(d => ({ ...d, b: s })); else setCross(s); };
  const up = e => {
    if (!drag) return; const r = region(drag.a, drag.b), a = drag.a; setDrag(null);
    if (r) return place({ region: r }, e.clientX, e.clientY);
    if (corner) { const rc = region(corner, a); setCorner(null); setArea(false); return place(rc ? { region: rc } : a, e.clientX, e.clientY); }
    if (area) { setCorner(a); setCross(a); return; }
    place(a, e.clientX, e.clientY);
  };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (corner || area) { setCorner(null); setArea(false); return; } return pin ? setPin(null) : onClose(); }
    if (pin || (e.target !== e.currentTarget && e.target.tagName === 'BUTTON')) return;
    if (e.key === ' ') { e.preventDefault(); return setCorner(c => (c ? null : { ...cross })); }
    const d = e.shiftKey ? BIG : STEP, mv = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (mv) { e.preventDefault(); setCross(c => ({ x: Math.min(1, Math.max(0, +(c.x + mv[0]).toFixed(4))), y: Math.min(1, Math.max(0, +(c.y + mv[1]).toFixed(4))) })); }
    if (e.key === 'Enter' && area && !corner) { e.preventDefault(); return setCorner({ ...cross }); }
    if (e.key === 'Enter') { e.preventDefault(); const b = box(), [w, h] = size(), o = boxAt(b, w, h, { ...cross }), r = corner && region(corner, cross); setCorner(null); setArea(false); place(r ? { region: r } : { ...cross }, b.left + o.left, b.top + o.top); }
  };
  // the focus left the crosshair and its box for something else on the page: both close, and the focus stays where it went
  const blur = () => setTimeout(() => { const box = el.current && el.current.parentNode, a = document.activeElement; if (!box || (a && a !== document.body && (box.contains(a) || (ptRef.current && ptRef.current.contains(a))))) return; leave(true); }, 0); // after the focus has landed; a switch to another window keeps it inside, so it stays open
  const go = async () => { const words = text.trim(); if (!words || busy) return; setBusy(true); setErr(''); try { await send(...routeOf(pin, words)); gone.current = true; onClose(); } catch (x) { setErr(x.message); } finally { setBusy(false); } };
  const [w, h] = el.current && v ? size() : [0, 0], b0 = el.current ? box() : { width: 0, height: 0, left: 0, top: 0 };
  const mark = r => { const o = boxAt(b0, w, h, r); return { left: o.left, top: o.top, width: o.width, height: o.height }; };
  const live = drag ? region(drag.a, drag.b) : corner ? region(corner, cross) : null, dot = pin && !pin.region ? mark({ x: pin.x, y: pin.y }) : !pin && !drag ? mark(cross) : null;
  return <>
    <div ref={el} className="aim" tabIndex={0} role="application" aria-label="Point at the picture. Click a spot or drag round an area; or move with the arrow keys and press Enter, and press Space first to mark one corner of an area. Escape closes."
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onKeyDown={key} onBlur={blur}>
      {!pin && <span className="aim-says" aria-hidden="true">{corner ? 'Now the other corner: click, or move and press Enter' : area ? 'Click one corner, or move and press Enter' : <>Click a spot or drag round an area.<span className="more"> Arrows and Enter; Space marks a corner.</span></>}</span>}
      <p className="vh" role="status">{corner ? 'Corner marked. Move to the other corner and press Enter.' : area ? 'Mark an area is on. Click one corner, or press Enter.' : ''}</p>
      {!pin && <button type="button" className="btn sm aim-area" aria-pressed={area || !!corner} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); setCorner(null); setArea(x => !x); el.current?.focus({ preventScroll: true }); }}>Mark an area</button>}
      {corner && <i className="aim-dot set" style={{ left: mark(corner).left, top: mark(corner).top }} />}
      {live && <i className="aim-box" style={mark(live)} />}
      {pin && pin.region && <i className="aim-box" style={mark(pin.region)} />}
      {dot && <i className={'aim-dot' + (pin ? ' set' : '')} style={{ left: dot.left, top: dot.top }} />}
    </div>
    {pin && <div ref={ptRef} tabIndex={-1} className="pt" role="dialog" aria-modal="false" aria-labelledby="pt-what" style={{ left: pin.pos.left, top: pin.pos.top }} onKeyDown={key} onBlur={blur}>
      <p id="pt-what" className="hint">{what}</p>
      <label htmlFor="pt-say">What should change here?</label>
      <input id="pt-say" ref={field} type="text" maxLength={1500} value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go(); } }} />
      {err ? <p className="hint bad" role="alert">{err}</p> : null}
      <div className="pt-btns">
        <button type="button" className="btn sm" aria-disabled={busy || !text.trim() || undefined} onClick={go}>{busy ? 'Sending' : 'Send'}</button>
        <button type="button" className="btn sm ghost" onClick={() => { const words = text.trim(); gone.current = true; onClose(true); onPin(pin, words, true); }}>Pin to the chat box</button>
        <button type="button" className="btn sm ghost" onClick={() => setPin(null)}>Point again</button>
      </div>
    </div>}
  </>;
}
