// The title fonts and colours to choose from, in the agent's message that offers them: their title in the fonts it has now and
// in the others, and the words of each title in its colours. Only the person's own click chooses (a click a script makes does
// nothing); Studio tells the agent, in the chat. Rules in picks.js.
// In: the message, live (picks.js liveOf: the message whose fonts and colours can still be chosen), chosen (state.reference.colors), note(text)
import { useEffect, useRef, useState } from 'react';
import { call } from './store.jsx';
import { fileUrl } from './board.js';
import { PAGE, fontPick, colorPick, colorsOf, faceOf, fromSaid } from './picks.js';

// the kit's own font files, each loaded once for the page
const loaded = new Set();
function useFace(f) {
  const x = faceOf(f), key = x && x.family;
  useEffect(() => {
    if (!x || loaded.has(key)) return; loaded.add(key);
    const face = new FontFace(key, `url("${fileUrl(x.file)}")`, x.load); document.fonts.add(face); face.load().catch(() => {}); if (x.size) face.sizeAdjust = x.size + '%';
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return other => (x ? { ...x.css, fontFamily: `"${key}", ${other}` } : { fontFamily: other });
}
const ink = run => (run.length > 1 ? { backgroundImage: `linear-gradient(${run.join(', ')})`, backgroundClip: 'text', WebkitBackgroundClip: 'text', color: 'transparent' } : { color: run[0] });
const Picture = ({ src, alt }) => (src ? <img src={fileUrl(src)} alt={alt} loading="lazy" /> : null);

export function Picks({ m, live, chosen, note }) {
  const fonts = live.fonts === m.id ? m.fonts : null, colors = live.colors === m.id ? m.palettes : null;
  const [busy, setBusy] = useState(''), head = useRef(null), faces = (m.fonts || {}).faces || {}, hero = useFace(faces.hero), accent = useFace(faces.accent);
  // the person's own click only: a script's click (isTrusted false) chooses nothing
  const pick = async (e, key, p) => {
    if (!e.isTrusted || busy) return; setBusy(key);
    try { await call(p.route, p.body, PAGE); if (p.body.fonts) head.current?.focus({ preventScroll: true }); } catch (x) { note(x.message); } finally { setBusy(''); }
  };
  if (!fonts && !colors) return null;
  return <div className="picks">
    {fonts && <>
      <Picture src={fonts.picture} alt={`Your title in ${fonts.fonts}`} />
      <p tabIndex={-1} ref={head}><b>{fonts.fonts}</b>{fonts.why ? <><br />{fonts.why}</> : null}</p>
      {(fonts.swaps || []).length ? <><p className="hint">Swap them for</p>
        <ul className="pick-l">{fonts.swaps.map(x => <li key={x.id}><button type="button" className="pick" aria-disabled={!!busy || undefined} aria-busy={busy === x.id || undefined} onClick={e => pick(e, x.id, fontPick(x.id))}>
          <Picture src={x.picture} alt="" /><b>{x.fonts}</b><small>{x.from ? `From ${x.from}. ` : ''}{x.why}</small></button></li>)}</ul></> : null}
    </>}
    {colors && <ul className="pick-l">{colors.map(p => colorsOf(p, chosen)).map(p => <li key={p.n}><button type="button" className="pick" aria-pressed={p.on} aria-disabled={!!busy || undefined} aria-busy={busy === 'c' + p.n || undefined} onClick={e => pick(e, 'c' + p.n, colorPick(p.n))}>
      <span className="pick-s" aria-hidden="true" style={{ background: p.ground }}>
        <span className="big" style={{ ...hero("'Archivo Black', Impact, sans-serif"), ...ink(p.words.hero) }}>BOLD</span>
        <span className="brush" style={{ ...accent("'Segoe Script', 'Brush Script MT', cursive"), ...ink(p.words.accent) }}>brush</span>
        <span className="small" style={ink(p.words.small)}>small words</span>
      </span>
      <b>{p.n}. {p.name}</b><small>{fromSaid(p)}</small></button></li>)}</ul>}
  </div>;
}
