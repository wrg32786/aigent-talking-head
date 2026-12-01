import { useState } from 'react';
import * as stylex from '@stylexjs/stylex';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { api, toast } from './lib.jsx';
import { TypeChips } from './TypeChips.jsx';
import { Energy } from './Cut.jsx';
import { agentOn } from './Fix.jsx';

// The B-roll step's shot list (SPEC 9.3): one row per shot the B-roll plan placed, in time order. Every row has Swap
// and Remove; a removed row greys out with Put back. Nothing here asks you to approve a shot: everything is already used.
// Swap shows the next three choices (the clip that was on before, then the plan's other picks), each with its source
// and license line, and "Something else" opens the usual source tabs for that spot.
const st = stylex.create({
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 'var(--size-2)' },
  row: { display: 'grid', gridTemplateColumns: '56px 1fr auto', gap: 'var(--size-3)', alignItems: 'center', padding: 'var(--size-2)', borderRadius: 'var(--radius)', borderWidth: 1, borderStyle: 'solid', borderColor: 'var(--border)', backgroundColor: 'var(--card)' },
  gone: { opacity: 0.55 },
  thumb: { width: 56, height: 72, objectFit: 'cover', borderRadius: 'var(--radius-2)', backgroundColor: 'var(--muted)', display: 'block' },
  mid: { display: 'flex', flexDirection: 'column', gap: 'var(--size-1)', minWidth: 0 },
  top: { display: 'flex', gap: 'var(--size-2)', alignItems: 'center', flexWrap: 'wrap' },
  line: { margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  why: { margin: 0, color: 'var(--muted-foreground)', fontSize: 'var(--font-size-0)' },
  acts: { display: 'flex', gap: 'var(--size-1)', flexWrap: 'wrap', justifyContent: 'flex-end' },
  alts: { gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 'var(--size-1)', margin: 0, padding: 0, listStyle: 'none' },
  alt: { display: 'flex', gap: 'var(--size-2)', alignItems: 'center' },
  altSay: { flexGrow: 1, minWidth: 0 },
  athumb: { width: 32, height: 40, flexShrink: 0, objectFit: 'cover', borderRadius: 'var(--radius-2)', backgroundColor: 'var(--muted)', display: 'block' },
  change: { display: 'flex', flexDirection: 'column', gap: 'var(--size-2)', marginBlock: 'var(--size-2)' },
});
const clock = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;

export function ShotRow({ shot, after, onElse }) {
  const [busy, setBusy] = useState(''), [open, setOpen] = useState(false);
  const act = async (action, alt) => { setBusy(action + (alt ?? '')); try { const j = await api('/api/broll/shot', { n: shot.n, action, ...(alt != null ? { alt } : {}) }); after(j); setOpen(false);
    if (action === 'remove') toast('Shot removed. Put it back any time.', true); } catch {} setBusy(''); };
  const words = shot.line ? (shot.line.length > 70 ? shot.line.slice(0, 68) + '...' : shot.line) : 'Nothing said here';
  return <li {...stylex.props(st.row, shot.removed && st.gone)} data-shot={shot.n} aria-label={`Shot at ${clock(shot.start)}`}>
    {shot.clip && shot.clip.thumb ? <img {...stylex.props(st.thumb)} src={shot.clip.thumb} alt="" /> : <span {...stylex.props(st.thumb)} aria-hidden="true" />}
    <div {...stylex.props(st.mid)}>
      <div {...stylex.props(st.top)}><b>{clock(shot.start)}</b><Badge label={shot.type} />{shot.takeover && <Badge label="Full screen" variant="info" />}{shot.removed && <Badge label="Removed" variant="neutral" />}{!shot.removed && !shot.clip && <Badge label="Not placed yet" variant="warning" />}</div>
      <p {...stylex.props(st.line)}>"{words}"</p>
      {shot.why && <p {...stylex.props(st.why)}>{shot.why}</p>}
      {shot.src && <p {...stylex.props(st.why)}>{shot.src}</p>}
    </div>
    <div {...stylex.props(st.acts)}>
      {shot.removed
        ? <Button size="sm" variant="secondary" label="Put back" aria-label={`Put back the shot at ${clock(shot.start)}`} isLoading={busy === 'restore'} onClick={() => act('restore')} />
        : <><Button size="sm" variant="secondary" label="Swap" aria-label={`Swap the shot at ${clock(shot.start)}`} aria-expanded={open} onClick={() => setOpen(o => !o)} />
          <Button size="sm" variant="ghost" label="Remove" aria-label={`Remove the shot at ${clock(shot.start)}`} isLoading={busy === 'remove'} onClick={() => act('remove')} /></>}
    </div>
    {open && !shot.removed && <ul {...stylex.props(st.alts)} aria-label="Swap choices">
      {shot.alt.map((a, i) => <li key={i} {...stylex.props(st.alt)}>{a.thumb ? <img {...stylex.props(st.athumb)} src={a.thumb} alt="" /> : <span {...stylex.props(st.athumb)} aria-hidden="true" />}<span {...stylex.props(st.altSay)}>{a.label}{a.type ? ` (${a.type})` : ''}{a.src ? `. ${a.src}` : ''}</span>
        <Button size="sm" variant="secondary" label="Swap to this" aria-label={`Swap to ${a.label}`} isLoading={busy === 'swap' + i} onClick={() => act('swap', i)} /></li>)}
      <li {...stylex.props(st.alt)}><span {...stylex.props(st.altSay)}>Something else: your Vault, an upload, stock, a card</span><Button size="sm" variant="ghost" label="Something else" onClick={() => { setOpen(false); onElse && onElse(shot.n); }} /></li>
    </ul>}
  </li>;
}

// the line under the header, the status chip and the rows. B: the B-roll view (GET /api/broll), shots in time order.
// Change opens the kind of video and the energy in place; both shape the next draft.
export function ShotList({ B, V, apply, after, onElse }) {
  const [chg, setChg] = useState(false);
  const shots = (B.shots || []).slice().sort((a, b) => a.start - b.start), on = shots.filter(x => !x.removed && x.clip);
  if (!shots.length) return null;
  const cover = B.length ? Math.round(on.reduce((a, x) => a + (x.end - x.start), 0) / B.length * 100) : 0;
  const kind = B.type ? (B.type.list.find(t => t.id === B.type.id) || {}).label : null, looking = agentOn(V) ? on.filter(x => x.looking).length : 0;
  return <section id="broll-shots" aria-label="Your B-roll shots">
    <p className="fine" id="broll-shots-sub">{kind ? `${kind}${B.energy ? `, ${B.energy} energy` : ''}. ` : ''}{cover}% of the video has B-roll. <button type="button" className="linkish" id="broll-change" aria-expanded={chg} onClick={() => setChg(x => !x)}>Change</button></p>
    {chg && <div {...stylex.props(st.change)} id="broll-change-box"><TypeChips V={V} apply={apply} /><Energy s={V.state} apply={apply} /><p className="fine">Your next draft follows these.</p></div>}
    {looking > 0 && <p role="status" id="broll-looking"><Badge variant="info" label={`Your agent is looking for footage for ${looking} shot${looking === 1 ? '' : 's'}`} /></p>}
    <ul {...stylex.props(st.list)}>{shots.map(x => <ShotRow key={x.n} shot={x} after={after} onElse={onElse} />)}</ul>
  </section>;
}
