// Connect agent: pick your terminal agent, copy what it needs (with this install's real paths), and watch it connect.
import { useEffect, useRef, useState } from 'react';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Badge } from '@astryxdesign/core/Badge';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { api, toast, Icon, IconBtn } from './lib.jsx';

// says in a toast whether it worked (true when it did); the focus stays where it was (the fallback selects a field of its own)
export async function copyText(t, said) {
  const at = document.activeElement; let ok = true;
  try { await navigator.clipboard.writeText(t); }
  catch {
    const a = document.createElement('textarea'); a.value = t; document.body.appendChild(a); a.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    a.remove(); if (at && at.focus) at.focus({ preventScroll: true });
  }
  if (ok) toast(said || 'Copied', true); else toast('Could not copy. Select the text and copy it.', false);
  return ok;
}
export function CopyBlock({ code, label, id }) {
  return <div className="copyblock" id={id}><pre><code>{code}</code></pre><IconBtn n="copy" label={'Copy ' + (label || '')} onClick={() => copyText(code)} /></div>;
}

// a list that could not load: what, in words, and Try again (the focus goes to the drawer's name, if any, while it loads).
// The new page's drawers use it too (studio/Drawer.jsx, BankDrawer.jsx). said: the server's words as a sentence; a file name keeps its case
export const said = t => { t = String(t || '').trim(); if (!t) return ''; if (/^[a-z]+(\s|$)/.test(t)) t = t[0].toUpperCase() + t.slice(1); return /[.!?]$/.test(t) ? t : t + '.'; };
export function Failed({ what, err, retry }) {
  return <div className="failed" role="alert"><p>Could not load {what}.</p><p className="fine">{said(err)}</p>
    <button type="button" className="btn sm" onClick={() => { document.getElementById('drawer-h')?.focus({ preventScroll: true }); retry(); }}>Try again</button></div>;
}

export function connState(a) {
  if (a && a.listening) return { k: 'on', dot: 'success', text: `Connected: ${a.name || 'your agent'}, listening` };
  if (a && a.connected) return { k: 'busy', dot: 'warning', text: `Connected: ${a.name || 'your agent'}, busy with another task` };
  return { k: 'off', dot: 'neutral', text: 'Waiting for your agent' };
}

// The steps themselves, in the classic page's drawer below and in the new page's Connectors drawer (studio/Drawer.jsx)
export function ConnectBody({ V, apply, open }) {
  const [info, setInfo] = useState(null), [pick, setPick] = useState(null), [mode, setMode] = useState('steps'), [err, setErr] = useState(''), [n, setN] = useState(0);
  useEffect(() => {
    if (!open) return; setErr('');
    api('/api/connect', undefined, undefined, true).then(j => { setInfo(j); setPick(p => p || j.selected || 'claude'); }).catch(e => setErr(e.message));
  }, [open, n]);
  const choose = id => { setPick(id); api('/api/settings', { agent: id }).then(apply).catch(() => {}); };
  const st = connState(V.env.agent || {}), ag = info && info.agents.find(x => x.id === pick);
  return <div className="sheet-b">
    <div id="connect-status" className={'conn-status ' + st.k} role="status" aria-live="polite">
      {st.k === 'on' ? <Icon n="check" className="conn-ok" /> : <StatusDot variant={st.dot} label={st.text} isPulsing={st.k === 'off'} />}
      <span><b>{st.text}</b><small>{st.k === 'on' ? 'Type in the Studio chat. It answers there.' : st.k === 'busy' ? 'Studio messages wait for its next step.' : 'Do the steps below. This turns green when it connects.'}</small></span>
    </div>
    {err ? <Failed what="the steps" err={err} retry={() => setN(x => x + 1)} /> : !info ? <p className="fine">Loading</p> : <>
      {info.install && <div className="conn-install" id="connect-install">
        <p className="fine"><b>One line for any agent.</b> Paste it into your agent on any computer. It installs the kit, sets it up, connects itself here and opens Studio.</p>
        <CopyBlock id="install-line" code={info.install} label="the one-line install" />
      </div>}
      <fieldset><legend>Your agent</legend>
        <div className="agent-grid" role="radiogroup" aria-label="Your agent">
          {info.agents.map(x => <button key={x.id} type="button" role="radio" aria-checked={pick === x.id} className={'agent-card' + (pick === x.id ? ' on' : '')} data-agent={x.id} onClick={() => choose(x.id)}>{x.name}</button>)}
        </div>
      </fieldset>
      <div id="connect-mode"><SegmentedControl label="How" size="sm" value={mode} onChange={setMode}>
        <SegmentedControlItem value="steps" label="Step by step" /><SegmentedControlItem value="agent" label="Let my agent set it up" /></SegmentedControl></div>
      {mode === 'agent' ? <div className="conn-steps" id="connect-prompt">
        <p className="fine">Paste this into {ag ? ag.name : 'your agent'}. It reads AGENTS.md, registers itself and starts listening.</p>
        <CopyBlock id="setup-prompt" code={info.prompt} label="the setup prompt" />
      </div> : ag && <ol className="conn-steps" id="connect-steps">
        {ag.steps.map((s, i) => <li key={i}><b>{s.title}</b>{s.note && <small>{s.note}</small>}<CopyBlock code={s.code} label={s.title.toLowerCase()} /></li>)}
        <li><b>Restart {ag.name}</b><small>{ag.restart}{ag.check ? ` Check with: ${ag.check}` : ''}</small></li>
        <li><b>Then say this to it</b><CopyBlock id="say-line" code={ag.say} label="what to say" /></li>
      </ol>}
      {ag && <p className="fine conn-docs">{ag.verified ? <Badge label="Checked against the docs" variant="success" /> : <Badge label="Not verified" variant="warning" />}{' '}
        {ag.docs.map((d, i) => <a key={d} href={d} target="_blank" rel="noreferrer">{i ? `docs ${i + 1}` : 'Official docs'}</a>)}</p>}
    </>}
  </div>;
}

export function Connect({ V, apply, open, setOpen }) {
  // once your agent is listening, the sheet closes by itself so the chat beside it is free to use
  const was = useRef(null), k = connState(V.env.agent || {}).k;
  useEffect(() => {
    const before = was.current; was.current = k;
    if (!open || k !== 'on' || before === null || before === 'on') return;
    const t = setTimeout(() => { setOpen(false); toast(`${(V.env.agent || {}).name || 'Your agent'} is connected. Type in the chat.`, true); }, 1500);
    return () => clearTimeout(t);
  }, [k, open]);
  // Escape always closes it, wherever the focus is
  useEffect(() => {
    if (!open) return;
    const esc = e => { if (e.key === 'Escape' && !e.defaultPrevented) setOpen(false); };
    window.addEventListener('keydown', esc, true); return () => window.removeEventListener('keydown', esc, true);
  }, [open]);
  return <Drawer id="connect" className="settings-sheet connect-sheet" isOpen={open} onOpenChange={setOpen} side="end" width={540} label="Connect agent" padding={0} experimental={{ isFullWidthOnMobile: true }}>
    <header className="sheet-h"><h2 id="h-connect">Connect agent</h2><IconBtn n="x" label="Close" onClick={() => setOpen(false)} /></header>
    <ConnectBody V={V} apply={apply} open={open} />
  </Drawer>;
}
