// Connectors (More, Connectors; Settings links here): one list of everything Studio can connect, in the shape people
// know from Claude's and ChatGPT's connectors. Each entry: its mark, its name, one line on what Studio does with it,
// its state (Not connected; Key saved until a Test passes; Connected after one; Needs attention after a failed test), the
// box its key goes in, saved or not, and its button (Connect, then Test).
// A key is pasted once into a password box and saved on this computer; the page never gets a character of it back.
// Your agent's own connectors (Higgsfield's MCP server) are set up in the agent, so that entry shows what the agent last said
// about it (studio_my_connectors): Connected, Not connected with the command, or Not checked with a question for the chat.
// Below: which b-roll sources are on, Allow generating (off by default) with models, and the Vault.
import { useEffect, useRef, useState } from 'react';
import { Drawer } from '@astryxdesign/core/Drawer';
import { Button } from '@astryxdesign/core/Button';
import { Badge } from '@astryxdesign/core/Badge';
import { Switch } from '@astryxdesign/core/Switch';
import { api, toast, Icon, IconBtn } from './lib.jsx';
import { FolderField } from './Folders.jsx';
import { copyText, Failed } from './Connect.jsx';
import './connectors.css';

// the server takes key changes and tests only with this header, from Studio's own origin (kit/studio/server.mjs)
const PAGE = { 'x-studio-page': '1' };
const GROUPS = [['stock', 'Stock footage, free'], ['generate', 'Generate, paid on your account'], ['video', 'Presenter video, paid on your account'], ['text', 'Text'], ['post', 'Posting: your Buffer and video host']];
const STATE = { on: ['Connected', 'success'], saved: ['Key saved', 'neutral'], off: ['Not connected', 'neutral'], warn: ['Needs attention', 'warning'] };
// Higgsfield's own MCP server (higgsfield.ai/mcp, read 2026-12-10): no key, you sign in with your Higgsfield account in your agent
const HF_MCP = 'claude mcp add --transport http higgsfield https://mcp.higgsfield.ai/mcp';

function Head({ id, mark, name, line, children }) {
  return <div className="kr-h"><span className="conn-mark" aria-hidden="true">{mark}</span>
    <span className="conn-t"><b>{name}</b><small className="fine">{line}</small></span>
    <span className="kr-st" id={'key-status-' + id}>{children}</span></div>;
}

export function KeyRow({ k, setKeys }) {
  const [v, setV] = useState(''), [v2, setV2] = useState(''), [busy, setBusy] = useState(''), [res, setRes] = useState(null);
  const gen = useRef(0);   // bumped by a save or a remove: a Test that finishes after either is about the old key and is dropped
  const env = k.from && k.from.startsWith('env');
  const two = k.pair && !k.whole;   // two boxes only where the provider gives two keys (R2); Higgsfield gives one, key-id:key-secret
  const save = async () => {
    setBusy('save'); setRes(null); gen.current++;
    try { const j = await api('/api/keys', { id: k.id, value: two ? { id: v.trim(), secret: v2.trim() } : v.trim() }, undefined, false, PAGE); setKeys(j); setV(''); setV2(''); toast(`${k.name} key saved. Press Test to check it.`, true); } catch {} setBusy('');
  };
  const test = async () => { const g = gen.current; setBusy('test'); setRes(null); try { const j = await api('/api/keys/test', { id: k.id }, undefined, false, PAGE); if (g === gen.current) { setRes(j); setKeys(j); } } catch {} setBusy(''); };
  const remove = async () => { setBusy('rm'); gen.current++; try { setKeys(await api('/api/keys', { id: k.id, remove: true }, undefined, false, PAGE)); setRes(null); } catch {} setBusy(''); };
  const tested = res || (k.tested && { ok: k.tested.ok });
  const st = !k.set ? 'off' : tested && tested.ok === false ? 'warn' : tested && tested.ok === true ? 'on' : 'saved', asks = first => (k.set ? 'Key saved. Paste a new one to replace it.' : first);
  return <li className="key-row conn" data-id={k.id} data-state={st}>
    <Head id={k.id} mark={k.name[0]} name={k.name} line={k.for}>
      <Badge label={STATE[st][0]} variant={STATE[st][1]} />
      {k.set && <small className="fine conn-from">{env ? `From ${k.from.slice(4)}` : 'Saved on this computer'}</small>}
    </Head>
    {!env && <div className="kr-in">
      {two ? <>
        <input type="password" id={'key-in-' + k.id} aria-label={`${k.name} ${k.pair[0]}`} placeholder={asks(k.pair[0])} autoComplete="off" spellCheck="false" value={v} onChange={e => setV(e.target.value)} />
        <input type="password" id={'key-in2-' + k.id} aria-label={`${k.name} ${k.pair[1]}`} placeholder={asks(k.pair[1])} autoComplete="off" spellCheck="false" value={v2} onChange={e => setV2(e.target.value)} /></>
        : <input type="password" id={'key-in-' + k.id} aria-label={`${k.name} key`} placeholder={asks('Paste your key' + (k.whole ? ' (key-id:key-secret)' : ''))} autoComplete="off" spellCheck="false" value={v} onChange={e => setV(e.target.value)} />}
      <Button id={'key-save-' + k.id} size="sm" variant={k.set ? 'secondary' : 'primary'} label={k.set ? 'Save' : 'Connect'} isDisabled={!v.trim() || (two && !v2.trim())} isLoading={busy === 'save'} onClick={save} />
    </div>}
    <div className="kr-act">
      {k.set && <Button id={'key-test-' + k.id} size="sm" variant="secondary" label="Test" isLoading={busy === 'test'} onClick={test} />}
      {k.set && !env && <Button id={'key-rm-' + k.id} size="sm" variant="ghost" label="Remove" isLoading={busy === 'rm'} onClick={remove} />}
      <a href={k.get} target="_blank" rel="noreferrer" className="fine">Get a key</a><a href={k.docs} target="_blank" rel="noreferrer" className="fine">Docs</a>
    </div>
    {env && <p className="fine">Comes from the environment. Change it where you start Studio.</p>}
    {res && <p className="fine kr-res" role="status" id={'key-res-' + k.id}>{res.ok ? res.note : res.ok === null ? res.note : res.error}</p>}
  </li>;
}

// your agent: the connection Studio sees, and the connectors that live in the agent itself. hf: what the agent said of Higgsfield, true, false or nothing yet
const HF_ASK = 'Is Higgsfield connected for you? Check, and tell Studio, so its Connectors list is right.';
function AgentGroup({ V, openConnect, ask }) {
  const env = V.env || {}, a = env.agent || {}, on = env.backend === 'agent' && (a.listening || a.connected), hf = (a.connectors || {}).higgsfield;
  return <fieldset id="conn-agent"><legend>Your agent</legend><ul className="key-list">
    <li className="key-row conn" data-id="agent" data-state={on ? 'on' : 'off'}>
      <Head id="agent" mark={<Icon n="plug" />} name={on ? a.name || 'Your agent' : 'Your agent'} line="The terminal agent that drafts and edits with you: Claude Code, Codex or another">
        <Badge label={on ? 'Connected' : 'Not connected'} variant={on ? 'success' : 'neutral'} /></Head>
      <div className="kr-act"><Button id="conn-agent-open" size="sm" variant={on ? 'secondary' : 'primary'} label={on ? 'Details' : 'Connect'} onClick={openConnect} /></div>
    </li>
    <li className="key-row conn" data-id="higgsfield-mcp" data-state={hf ? 'on' : hf === false ? 'off' : 'agent'}>
      <Head id="higgsfield-mcp" mark="H" name="Higgsfield in your agent" line="Higgsfield's own connection for your agent. No key: you sign in with your Higgsfield account in your agent, and generations use its credits">
        <Badge label={hf ? 'Connected' : hf === false ? 'Not connected' : 'Not checked'} variant={hf ? 'success' : 'neutral'} /></Head>
      <div className="kr-act">{ask && <Button id="conn-hf-ask" size="sm" variant="secondary" label="Ask your agent to check" onClick={() => ask(HF_ASK)} />}
        {!hf && <Button id="conn-hf-mcp-copy" size="sm" variant={ask ? 'ghost' : 'secondary'} label="Copy the command" onClick={() => copyText(HF_MCP, 'Copied. Run it in your terminal, then sign in from /mcp')} />}
        <a href="https://higgsfield.ai/mcp" target="_blank" rel="noreferrer" className="fine">Docs</a></div>
      {!hf && <p className="fine">The command is for Claude Code. In Claude or ChatGPT, add <code>https://mcp.higgsfield.ai/mcp</code> as a custom connector.</p>}
    </li>
  </ul></fieldset>;
}

// The list itself, in the classic page's drawer below and in the new page's Connectors drawer (studio/Drawer.jsx).
// close: the footer's Close; openConnect: Your agent's Connect; openVault: the new page's way into the Vault, from its fieldset;
// ask: puts a question for the agent in the chat box, unsent (the new page)
export function KeysBody({ V, apply, open, close, openConnect, openVault, ask }) {
  const [keys, setKeys] = useState(null), [f, setF] = useState(null), [msg, setMsg] = useState(''), [err, setErr] = useState(''), [n, setN] = useState(0);
  useEffect(() => { if (!open) return; setErr(''); api('/api/keys', undefined, undefined, true).then(j => { setKeys(j); const b = V.env.broll || {}; setF({ generate: !!b.generate, library: b.library || '', vaultPictures: !!b.vaultPictures, models: { ...(b.models || {}) } }); }).catch(e => setErr(e.message)); setMsg(''); }, [open, n]);
  // a key change turns sources on or off: refresh the page's view too (keys are not in the session, so no live push)
  const merge = j => { setKeys(x => ({ ...x, ...j })); api('/api/state').then(apply).catch(() => {}); };
  const save = async () => {
    if (!f) return; setMsg('');
    // a refused save, or Studio gone, says so once: in the toast (the new page's drawer shows it) and under the list
    try {
      apply(await api('/api/settings', { broll: { generate: f.generate, library: f.library.trim() || null, vaultPictures: f.vaultPictures, models: Object.fromEntries(Object.entries(f.models).map(([k, v]) => [k, (v || '').trim() || null])) } }, undefined, true));
      toast('B-roll settings saved', true); merge(await api('/api/keys', undefined, undefined, true));
    } catch (e) { setMsg(e.message); toast(e.message, false); }
  };
  const gens = keys ? keys.generate.providers.filter(p => !p.stub) : [];
  return <>
    <div className="sheet-b">
      <p className="fine" id="keys-where">Keys stay on this computer, in a file only you can read ({keys ? keys.file.replace(/^.*?(jobs\/\.studio\/)/, '$1') : 'jobs/.studio/keys.json'}){keys && /jobs\/\.studio\//.test(keys.file) ? ', which git ignores' : ''}. Studio never shows a key again and your agent only sees whether one is set. A key set in the environment wins.</p>
      {err ? <Failed what="your connectors" err={err} retry={() => setN(x => x + 1)} /> : !keys && <p className="fine" role="status">Loading your connectors</p>}
      {openConnect && <AgentGroup V={V} openConnect={openConnect} ask={ask} />}
      {keys && GROUPS.map(([g, label]) => <fieldset key={g}><legend>{label}</legend>
        <ul className="key-list">{keys.keys.filter(k => k.group === g).map(k => <KeyRow key={k.id} k={k} setKeys={merge} />)}</ul></fieldset>)}
      {keys && <fieldset id="broll-sources"><legend>B-roll sources</legend>
        <ul className="src-list">{keys.sources.map(x => <li key={x.id} data-id={x.id} className={x.on ? 'on' : ''}><Icon n={x.on ? 'check' : 'minus'} /><b>{x.name}</b><small className="fine">{x.note}</small></li>)}</ul></fieldset>}
      {f && <fieldset><legend>Generating</legend>
        <Switch id="allow-generate" label="Allow generating" description="Off by default. Every generate shows the estimated cost and asks you first. Your agent can only ask." value={f.generate} onChange={v => setF(x => ({ ...x, generate: v }))} />
        {gens.map(p => <label key={p.id} className="col model-in"><span className="lbl">{p.name} model{p.needsModel ? ' (required)' : ''}{!p.verified && <em className="fine"> not verified</em>}</span>
          <input id={'model-' + p.id} spellCheck="false" autoComplete="off" placeholder={Object.values(p.defaults || {}).join(' or ') || 'owner/model'} value={f.models[p.id] || ''} onChange={e => setF(x => ({ ...x, models: { ...x.models, [p.id]: e.target.value } }))} />
          <small className="fine">{p.note}</small></label>)}
        {keys && <p className="fine">Not wired yet: {keys.generate.providers.filter(p => p.stub).map(p => p.note).join(' ')}</p>}
      </fieldset>}
      {f && <fieldset><legend>Vault</legend>
        <FolderField id="broll-lib" label="Vault folder" value={f.library} onChange={v => setF(x => ({ ...x, library: v }))} placeholder={V.broll ? V.broll.library.dir : 'vault in the kit'} defaultPath={V.broll ? V.broll.library.dir : undefined} note="A full path. Your Vault lives here and every job uses it. Empty uses vault in the kit, which is never committed." />
        <Switch id="vault-pictures" label="Let my agent see Vault pictures" description="Off: your agent gets words about each item. Pictures stay here unless you turn this on." value={f.vaultPictures} onChange={v => setF(x => ({ ...x, vaultPictures: v }))} />
        {openVault && <Button id="open-vault-keys" size="sm" variant="secondary" label="Open the Vault" icon={<Icon n="grid" />} onClick={openVault} />}
        <p id="keys-msg" className="fine">{msg}</p>
      </fieldset>}
    </div>
    <footer className="sheet-f"><Button variant="ghost" label="Close" onClick={close} /><Button id="save-broll-settings" variant="primary" label="Save" isDisabled={!f} onClick={save} /></footer>
  </>;
}

export function Keys({ V, apply, open, setOpen, openConnect }) {
  const close = () => setOpen(false);
  return <Drawer id="keys" className="settings-sheet" isOpen={open} onOpenChange={setOpen} side="end" width={520} label="Connectors" padding={0} experimental={{ isFullWidthOnMobile: true }}>
    <header className="sheet-h"><h2 id="h-keys">Connectors</h2><IconBtn n="x" label="Close" onClick={close} /></header>
    <KeysBody V={V} apply={apply} open={open} close={close} openConnect={openConnect && (() => { close(); openConnect(); })} />
  </Drawer>;
}
