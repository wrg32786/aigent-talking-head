import { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { api, file, toast, Icon, IconBtn } from './lib.jsx';
import { upload } from './upload.js';
import { Player, clock } from './Player.jsx';
import { Toggle, Hint } from './ui.jsx';
import { StartMode } from './RecreateStart.jsx';

// prepare: an optional async step before the upload that returns the state to upload into (the builder names an
// unnamed video there); null stops the upload
export function Dropzone({ id, inputId, kind, s, apply, accept, multiple, big, children, label, prepare }) {
  const input = useRef(null); const [over, setOver] = useState(false);
  const send = async files => { const st = prepare ? await prepare() : s; if (st) upload(kind, files, st, apply); };
  const pick = () => input.current.click();
  return <div className={'drop' + (big ? ' big' : '') + (over ? ' over' : '')} id={id} tabIndex={0} role="button" aria-label={label}
    onClick={pick} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
    onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
    onDrop={e => { e.preventDefault(); setOver(false); send([...e.dataTransfer.files]); }}>
    {children}
    <input type="file" id={inputId} ref={input} accept={accept} multiple={multiple} hidden onClick={e => e.stopPropagation()} onChange={e => { const files = [...e.target.files]; e.target.value = ''; send(files); }} />
  </div>;
}

const SITES = { dropbox: 'Dropbox', drive: 'Google Drive', direct: 'Link' };
export const bytes = n => n == null ? '' : n >= 1e9 ? (n / 1e9).toFixed(2) + ' GB' : n >= 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
// paste a public Dropbox or Google Drive share link, or a direct video URL; the server downloads it into the footage
export function FootageLink({ s, apply, prepare }) {
  const [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  const add = async ev => {
    ev.preventDefault(); const u = url.trim(); if (!u) return;
    const st = prepare ? await prepare() : s; if (!st) return;
    if (!st.job) { toast('Name the reel first (top left)'); document.getElementById('job')?.focus(); return; }
    setBusy(true); try { apply(await api('/api/footage/url', { url: u })); setUrl(''); } catch {} finally { setBusy(false); }
  };
  const items = (s.imports || []).slice().reverse();
  return <div className="flink glass-card" id="footage-link-box">
    <form className="row" onSubmit={add}>
      <Icon n="link" className="fl-ic" />
      <label className="sr" htmlFor="footage-link">Footage link</label>
      <input id="footage-link" className="grow" type="url" inputMode="url" placeholder="Paste a link to your own footage (Dropbox, Google Drive or a video URL)" spellCheck="false" autoComplete="off" value={url} onChange={e => setUrl(e.target.value)} />
      <Button id="footage-link-add" type="submit" variant="secondary" label="Add" isLoading={busy} />
      <Hint id="footage-link-hint" label="Which links work" align="end">Public share links only. Private links need a login, so download those and drop the file in.</Hint>
    </form>

    {items.length > 0 && <ul className="imports" id="imports">
      {items.map(x => <li key={x.id} className={'imp ' + x.status} data-status={x.status}>
        <span className="imp-h"><b>{x.name || SITES[x.site]}</b><span className="fine">{SITES[x.site]}{x.status === 'downloading' ? `, ${bytes(x.received)}${x.size ? ' of ' + bytes(x.size) : ''}` : x.status === 'ready' ? `, ${bytes(x.size)}, in your footage` : ''}</span></span>
        {x.status === 'downloading' && <ProgressBar label={`Downloading ${x.name || 'the file'}`} isLabelHidden value={x.size ? Math.round(100 * x.received / x.size) : undefined} isIndeterminate={!x.size} />}
        {x.status === 'failed' && <span className="err" role="alert">{x.error}</span>}
        <span className="imp-a">{x.status === 'downloading' ? <IconBtn n="x" label="Cancel the download" onClick={() => api('/api/footage/import', { id: x.id, action: 'cancel' }).then(apply).catch(() => {})} />
          : <IconBtn n="x" label="Dismiss" onClick={() => api('/api/footage/import', { id: x.id, action: 'dismiss' }).then(apply).catch(() => {})} />}</span>
      </li>)}
    </ul>}
  </div>;
}

export function Footage({ V, s, apply, patch, go, hidden, looks, openRecording }) {
  const [playing, setPlaying] = useState(null), drag = useRef(null), [over, setOver] = useState(null);
  // reorder in place: drag a clip onto another, or the arrow buttons; the draft uses this order
  const move = (f, to) => api('/api/footage/move', { path: f, to }).then(apply).catch(() => {});
  const secs = Object.fromEntries(((V.cut && V.cut.footage) || []).map(x => [x.path, x.seconds]));
  const showing = playing && s.footage.includes(playing) ? playing : null;
  return <section className="step" id="s-footage" data-step="start" aria-labelledby="h-footage" hidden={hidden}>
    <header className="sh"><h2 id="h-footage">Start</h2><p className="sub">Add your footage or use a recording. Then say if a video you like should guide the edit.</p></header>
    <div className={'sources' + (s.footage.length || s.clips ? ' compact' : '')}>
        <Dropzone id="drop-footage" inputId="file-footage" kind="footage" s={s} apply={apply} big multiple accept="video/*,.mov,.mp4,.m4v,.webm,.mkv" label="Add footage: drop video files or press Enter to choose">
          <Icon n="upload" className="di" /><strong>Drop video here</strong><span>or click to choose</span>
        </Dropzone>
        <button type="button" className="drop big recsrc" id="use-recording" onClick={openRecording}>
          <Icon n="camera" className="di" /><strong>Use a recording</strong><span>Film one now or pick a take you made</span>
        </button>
      </div>
    <FootageLink s={s} apply={apply} />
    <a className="build-cta glass-card" id="build-open" href="#build=start"><strong>Build it one choice at a time</strong><span className="fine">Pace first, then words, shots and sound. Your picks carry over here.</span></a>
    {showing && <Player apply={apply} path={showing} tx={(s.tx || {})[showing]} onClose={() => setPlaying(null)} />}
    <ul id="footage" className="clips">
      {s.clips && <li className="note">Using the clips folder {s.clips}</li>}
      {s.footage.map((f, k) => <li key={f} data-path={f} className={'glass-card' + (showing === f ? ' on' : '') + (over === k ? ' drop-to' : '')} draggable={s.footage.length > 1}
        onDragStart={e => { drag.current = k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f); }}
        onDragOver={e => { if (drag.current == null) return; e.preventDefault(); setOver(k); }} onDragLeave={() => setOver(o => (o === k ? null : o))}
        onDrop={e => { if (drag.current == null) return; e.preventDefault(); const from = drag.current; drag.current = null; setOver(null); if (from !== k) move(s.footage[from], k); }}
        onDragEnd={() => { drag.current = null; setOver(null); }}>
        {s.footage.length > 1 && <span className="clip-n mono" aria-hidden="true">{k + 1}</span>}
        <button type="button" className="clip-play" aria-label={'Play ' + f.split('/').pop()} onClick={() => setPlaying(showing === f ? null : f)}>
          <video src={file(f) + '#t=0.5'} muted preload="metadata" aria-label={f} tabIndex={-1} />
          <span className="clip-ov" aria-hidden="true"><Icon n="play" /></span>{secs[f] ? <span className="clip-dur mono">{clock(secs[f])}</span> : null}
        </button>
        <span className="cap">{f.split('/').pop()}</span>
        {s.footage.length > 1 && <span className="clip-mv">
          <IconBtn n="left" label={'Move ' + f.split('/').pop() + ' earlier'} disabled={k === 0} onClick={() => move(f, k - 1)} />
          <IconBtn n="right" label={'Move ' + f.split('/').pop() + ' later'} disabled={k === s.footage.length - 1} onClick={() => move(f, k + 1)} />
        </span>}
        <IconBtn n="x" label={'Remove ' + f.split('/').pop()} onClick={() => api('/api/footage/remove', { path: f }).then(apply)} />
      </li>)}
    </ul>
    {s.footage.length > 0 && !s.clips && <div className="as-is"><Toggle id="as-is" label="My clips are already trimmed" description="Use each file as it is, in this order." checked={!!s.asIs} onChange={v => api('/api/state', { asIs: v }).then(apply).catch(() => {})} /></div>}
    {((V.highlights && V.highlights.offer) || s.footage.some(f => (secs[f] || 0) >= 180)) && <button type="button" className="rs-open glass-card" id="hl-open" onClick={() => go('highlights', true)}>
      <Icon n="spark" /><span className="rs-t"><b>Find highlights</b><span className="fine">Pick the best moments from a long talk as your take</span></span><Icon n="right" className="rs-go" /></button>}
    <StartMode V={V} s={s} apply={apply} patch={patch} go={go} looks={looks} />
  </section>;
}
