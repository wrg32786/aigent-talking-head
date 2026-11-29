// The look on Start: a look or template already chosen shows as chosen (Change opens the choices again); otherwise your
// saved looks first, then your templates and our starters, or a video you like. The mode choice: Just my footage, Recreate a video (same edit, your take) or Copy the look (same style,
// your script). Recreate and Copy the look open the reference box (a link or a file) and set reference.mode; Copy the
// look can also use a look saved from an earlier reference, with no reference at all. The same queue and breakdown
// as the Picture step (RefCard.jsx and the /api/reference routes); nothing is read or decided here.
import { useRef, useState } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { api, quiet, toast, Icon, STATUS } from './lib.jsx';
import { upload } from './upload.js';
import { Stages } from './Stages.jsx';
import { TeardownFix } from './Fix.jsx';
import { READING, refName, LookChips, MODE_LABEL, lookLabel, UseRefLook } from './RefCard.jsx';
import { Library, useTemplates } from './Library.jsx';

export const START_MODES = [
  ['own', MODE_LABEL.off, 'Your take, no reference', 'film'],
  ['recreate', MODE_LABEL.recreate, 'Same edit, your take', 'dup'],
  ['look', MODE_LABEL.look, 'Same style, your script', 'spark'],
  ['influence', MODE_LABEL.influence, 'Only the parts you switch on', 'sliders'],
];

// your templates and our starters; a saved look shows once, in the saved looks above
function Templates({ apply, onUse }) { const T = useTemplates(); return <div id="start-templates"><Library T={T} mode="pick" apply={apply} onUse={onUse} /></div>; }

export function StartMode({ V, s, apply, patch, go, looks }) {
  const [change, setChange] = useState(false);
  const r = s.reference, q = (r.queue || []).filter(x => !x.alone), ex = r.extracted, sm = (ex && ex.summary) || {};
  const [local, setLocal] = useState(null), [url, setUrl] = useState(''), [busy, setBusy] = useState(false);
  const fileIn = useRef(null), box = useRef(null);
  const reading = q.find(x => READING.includes(x.status)), last = q[q.length - 1];
  const failed = !ex && !reading && last && last.status === 'failed' ? last : null;
  const has = !!(ex || reading || r.status === 'running' || r.status === 'uploaded');
  const live = reading ? reading.stages : r.status === 'running' ? r.stages : null; // the stage view, when the server sends one
  // what is in use decides the choice; before any reference is in, the card you clicked does
  const choice = has ? (r.mode === 'off' ? (s.styleLook ? 'look' : 'own') : r.mode) : s.styleLook ? 'look' : local || (failed && r.mode !== 'off' ? r.mode : 'own'); // a link that stopped keeps its box open after a reload
  const needJob = () => { if (s.job) return false; toast('Name the reel first (top left)'); document.getElementById('job')?.focus(); return true; };
  const setMode = m => (m === 'look' ? quiet('/api/state', { reference: { mode: m } }).then(j => { if (j) apply(j); else toast('We could not switch to Copy the look. Try again.'); }) : patch({ reference: { mode: m } }).catch(() => {}));
  const pick = m => {
    if (m === choice) return;
    if (m !== 'own' && needJob()) return;
    setLocal(m);
    if (m === 'own') { if (has && r.mode !== 'off') setMode('off'); if (s.styleLook && looks) looks.pick(null); return; }
    if (m === 'look' && looks && !looks.on) looks.reload();
    if (r.mode !== m) setMode(m);
    if (m !== 'look' && s.styleLook && looks) looks.pick(null);
  };
  const onKey = e => {
    const d = ['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? -1 : 0; if (!d) return;
    e.preventDefault(); const i = Math.max(0, START_MODES.findIndex(([m]) => m === choice)), n = START_MODES[(i + d + START_MODES.length) % START_MODES.length][0];
    pick(n); requestAnimationFrame(() => document.getElementById('mode-' + n)?.focus());
  };
  const breakDown = () => api('/api/reference', {}).then(apply).catch(() => {});
  const addLink = async e => {
    e.preventDefault(); const u = url.trim(); if (!u) { toast('Paste a link first'); return; }
    setBusy(true);
    try { const j = await api('/api/reference/url', { urls: u.split(/\s+/) }); apply(j); setUrl(''); const bad = j.added.find(x => x.status === 'failed'); if (bad) { toast(bad.error, false, bad.fix); setLocal(choice); } } catch {} finally { setBusy(false); }
  };
  const addFile = async files => { if (!files.length) return; await upload('reference', files.slice(0, 1), s, apply); breakDown(); };

  const meta = [sm.seconds ? `${Math.round(sm.seconds)} s` : null, ex && ex.shots ? `${ex.shots} shots` : null].filter(Boolean).join(', ');
  const isLook = choice === 'look', isParts = choice === 'influence', open = choice !== 'own';
  const saved = looks && looks.list.length ? looks.list : null, using = !has && s.styleLook ? s.styleLook : null;
  // already chosen (a saved look, a template from the library, a starter): say so and do not ask again
  const refOn = has && r.mode !== 'off';
  const chosen = refOn ? null : s.styleLook ? { what: 'saved look', name: lookLabel(looks && looks.list, s.styleLook) } : s.startTemplate ? { what: 'template', name: s.startTemplate.label } : s.pack ? { what: 'starter template', name: s.pack.replace(/-/g, ' ') } : null;
  if (chosen && !change) return <div className="start-mode" id="start-mode-box">
    <h3 className="lbl" id="start-mode-h">How should it look?</h3>
    <p className="rs-line" id="start-chosen"><Icon n="check" /><span>Your {chosen.what} <b>{chosen.name}</b> is chosen.</span><button type="button" className="linkish" id="start-change" onClick={() => setChange(true)}>Change</button></p>
  </div>;
  return <div className="start-mode" id="start-mode-box">
    <h3 className="lbl" id="start-mode-h">How should it look?</h3>
    {saved && !has && <div className="saved-looks" id="saved-looks"><span className="lbl" id="saved-looks-h">Your saved looks</span>
      <ul className="sl-list" aria-labelledby="saved-looks-h">{saved.map(x => <li key={x.name}><button type="button" className={'chip' + (s.styleLook === x.name ? ' on' : '')} data-look={x.name} aria-pressed={String(s.styleLook === x.name)} title={x.from ? `Saved from ${x.from}` : undefined} onClick={() => { setChange(false); looks.pick(s.styleLook === x.name ? null : x.name); }}>
        {s.styleLook === x.name && <Icon n="check" />}{x.label || x.name}</button></li>)}</ul>
      {using && <LookChips summary={(saved.find(x => x.name === using) || {}).summary} id="saved-look-chips" />}</div>}
    <details className="fold glass-card" id="start-starters"><summary>Templates and starters</summary><Templates apply={apply} onUse={() => setChange(false)} /></details>
    <span className="lbl" id="start-ref-h">Or let a video you like guide it</span>
    <div className="mode-cards" role="radiogroup" aria-labelledby="start-mode-h" id="start-mode" onKeyDown={onKey}>
      {START_MODES.map(([m, label, line, icon], k) => <button key={m} type="button" role="radio" id={'mode-' + m} data-mode={m} className="mode-card glass-card" aria-checked={choice === m ? 'true' : 'false'} tabIndex={choice === m || (!choice && k === 0) ? 0 : -1} onClick={() => pick(m)}>
        <Icon n={icon} /><span className="mc-t"><b>{label}</b><span className="fine">{line}</span></span><span className="mc-on" aria-hidden="true"><Icon n="check" /></span></button>)}
    </div>
    {/* a teardown that is kept but not used: we only offer it */}
    {ex && r.mode === 'off' && !s.styleLook && <p className="fine" id="start-ref-offer">You broke down <b>{refName(s)}</b>. <UseRefLook s={s} patch={patch} id="start-use-look" /></p>}
    {open && <div className="rs glass-card" id="recreate-card" ref={box} data-state={ex ? 'ready' : has ? 'reading' : 'empty'} data-mode={choice}>
      <b className="rs-h" id="recreate-h">{has ? 'Your reference' : using ? 'Your look' : isLook ? 'The video you like' : isParts ? 'The video to borrow from' : 'The video to recreate'}</b>
      {ex ? <p className="rs-line" id="recreate-ready"><Icon n="check" /><span><b>{refName(s)}</b>{meta ? `, ${meta}` : ''}. {isLook ? 'We copy its style. Your own words set the timing.' : isParts ? 'We take only the parts you switch on. Pick them on Picture.' : 'We follow its cuts and timing on your take.'}</span>
          <button type="button" className="linkish" id="recreate-details" onClick={() => go('reference', true)}>See how it was made</button></p>
        : r.status === 'uploaded' ? <p className="rs-line" id="recreate-uploaded"><span>Your file is here.</span><Button id="recreate-go" size="sm" variant="secondary" label="Break down the file" onClick={breakDown} /></p>
        : has && live ? <p className="rs-line fine" id="recreate-reading">Record or add your footage while we read it.</p>
        : has ? <p className="rs-line" id="recreate-reading" role="status"><span className="rn-spin" aria-hidden="true" /><span>{reading ? `${STATUS[reading.status]}${reading.status === 'downloading' && reading.progress ? ` ${reading.progress}%` : ''}` : 'Breaking down'}. Record or add your footage while we read it.</span></p>
        : using ? <p className="rs-line" id="recreate-using"><Icon n="check" /><span>Using your saved look <b>{lookLabel(looks && looks.list, using)}</b>. No reference needed.</span></p>
        : <form className="row rs-form" onSubmit={addLink}>
          <label className="sr" htmlFor="recreate-link">{isLook ? 'Link to the video whose look you want' : isParts ? 'Link to the video to borrow from' : 'Link to the video to recreate'}</label>
          <input id="recreate-link" className="grow" type="url" inputMode="url" placeholder="Paste the link of the video you like" spellCheck="false" autoComplete="off" value={url} onChange={e => setUrl(e.target.value)} />
          <Button id="recreate-add" type="submit" variant="primary" label="Use this video" isLoading={busy} />
          <Button id="recreate-upload" type="button" variant="secondary" label="Upload" icon={<Icon n="upload" />} onClick={() => fileIn.current.click()} />
          <input type="file" id="recreate-file" ref={fileIn} accept="video/*,.mov,.mp4,.m4v,.webm,.mkv" hidden onChange={e => { addFile([...e.target.files]); e.target.value = ''; }} />
        </form>}
      {!ex && has && <Stages v={live} id="recreate-stages" />}
      {failed && failed.stages && failed.stages.failed ? <Stages v={failed.stages} id="recreate-stages" onRetry={() => api('/api/reference/item', { id: failed.id, action: 'retry' }).then(apply).catch(() => {})} fix={TeardownFix({ V, apply, own: failed.fix })} />
        : failed && <p className="err" id="recreate-err" role="alert">{failed.error}</p>}
    </div>}
  </div>;
}
