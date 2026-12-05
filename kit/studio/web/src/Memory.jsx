// What Studio remembers (/memory, opened from the chat page): lessons, styles, references and the effects your agent built.
// You read them, change their words, delete them, and take them along as one file. The agent adds to it by itself; only
// you change or delete here (the page header on those calls, kit/studio/memory-api.mjs).
import { useCallback, useEffect, useRef, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { Button } from '@astryxdesign/core/Button';
import { aigentTheme } from './theme.js';
import { Icon, toast, OFFLINE_MSG } from './lib.jsx';
import { Toast } from './App.jsx';
import './vault.css';
import './memory.css';

const KINDS = [['lessons', 'Lessons'], ['styles', 'Styles'], ['references', 'References'], ['effects', 'Effects']];
const EMPTY = { lessons: 'No lessons yet. Your agent adds one after each render, and when you tell it what you did not like.', styles: 'No styles yet. When you like a video, say "keep this style" in the chat.', references: 'No references yet. Send a reel you like in the chat.', effects: 'No effects yet. What your agent builds for you is kept here.' };
const USE = [['when', 'When'], ['where', 'Where'], ['pairs', 'Goes with'], ['avoid', 'Avoid'], ['example', 'Example']];
async function call(path, body, raw) {
  let r; try { r = await fetch(path, body === undefined ? {} : { method: 'POST', headers: { 'x-studio-page': '1', ...(raw ? {} : { 'content-type': 'application/json' }) }, body: raw ? body : JSON.stringify(body) }); } catch { throw new Error(OFFLINE_MSG); }
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work. Try again.'); return j;
}
const day = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
// the facts of an entry that are read, not edited
const facts = e => [e.count > 1 && `Seen ${e.count} times`, e.type && `A ${e.type}`, e.from && (e.from.title || e.from.ref) && `From ${e.from.title || e.from.ref}${e.from.t != null ? ` at ${e.from.t} s` : ''}`, e.used && e.used.length && `Used again in ${[...new Set(e.used.map(u => u.job))].join(', ')}`, e.look && e.look.shotSeconds && `${e.look.shotSeconds} s a shot`, e.colors && e.colors.length && `Colors ${e.colors.map(c => c.hex).join(', ')}`, e.effects > 0 && `${e.effects} effects listed`, `Changed ${day(e.updated)}`].filter(Boolean);

function Entry({ e, busy, back, save, del }) {
  const [f, setF] = useState({ title: e.title, when: e.when, tags: e.tags.join(', '), what: e.what || '', use: e.use }), [sure, setSure] = useState(false);
  const box = (k, label, rows = 1) => <label className="mem-f"><span className="lbl">{label}</span><textarea id={`mem-${k}`} rows={rows} value={f[k]} onChange={x => setF({ ...f, [k]: x.target.value })} /></label>;
  return <form className="mem-entry" id="mem-entry" data-name={e.name} onSubmit={x => { x.preventDefault(); save({ ...f, tags: f.tags.split(',').map(t => t.trim()).filter(Boolean) }); }}>
    <button type="button" className="linkish" id="mem-back" onClick={back}>Back</button>
    {box('title', e.kind === 'lessons' ? 'What to do next time' : 'Name', 2)}{box('when', 'When it matters')}{box('tags', 'Tags')}{e.what !== undefined && box('what', 'What it looks like', 3)}
    {f.use && USE.map(([k, label]) => <label key={k} className="mem-f"><span className="lbl">{label}</span><textarea id={`mem-use-${k}`} rows={2} value={f.use[k]} onChange={x => setF({ ...f, use: { ...f.use, [k]: x.target.value } })} /></label>)}
    {e.summary && <ul className="fine">{e.summary.map(t => <li key={t}>{t}</li>)}</ul>}
    <p className="fine">{facts(e).join('. ')}.</p>
    {e.pictures.length > 0 && <div className="mem-pics">{e.pictures.map(p => <a key={p} href={p} target="_blank" rel="noreferrer"><img src={p} alt="" loading="lazy" /></a>)}</div>}
    <div className="row vs-acts">
      <Button id="mem-save" type="submit" size="sm" variant="primary" label="Save" isLoading={busy === 'save'} />
      <Button id="mem-delete" size="sm" variant="ghost" label={sure ? 'Delete it for good' : 'Delete'} icon={<Icon n="trash" />} isLoading={busy === 'del'} onClick={() => (sure ? del() : setSure(true))} />
    </div>
  </form>;
}

export function MemoryPage() {
  const [D, setD] = useState(null), [kind, setKind] = useState('lessons'), [cur, setCur] = useState(null), [q, setQ] = useState(''), [busy, setBusy] = useState(''), file = useRef(null);
  const act = useCallback(async (k, fn, ok) => { setBusy(k); try { const j = await fn(); if (j.entries) setD(j); if (ok) toast(typeof ok === 'function' ? ok(j) : ok, true); setBusy(''); return true; } catch (e) { toast(e.message, false); setBusy(''); return false; } }, []);
  useEffect(() => { act('', () => call('/api/memory')); }, [act]);
  const theme = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', all = D ? D.entries : [], e = cur && all.find(x => x.kind === kind && x.name === cur);
  const list = all.filter(x => x.kind === kind && (!q || JSON.stringify([x.title, x.when, x.tags, x.what]).toLowerCase().includes(q.toLowerCase())));
  const item = (o, k, ok) => act(k, () => call('/api/memory/item', { kind: e.kind, name: e.name, ...o }), ok);
  return <Theme theme={aigentTheme} mode={theme}>
    <main className="mem" id="memory">
      <header className="mem-h">
        <div className="vault-t"><h1>What Studio remembers</h1><p className="fine">It stays on this computer{D && D.bytes > 1e5 ? `, ${(D.bytes / 1e6).toFixed(1)} MB so far` : ''}. Your agent reads it at the start of every video.</p></div>
        <input id="vault-search" type="search" placeholder="Search" aria-label="Search what Studio remembers" value={q} onChange={x => { setQ(x.target.value); setCur(null); }} />
        <a className="mem-btn" id="mem-export" href="/api/memory/export" download><Icon n="download" />Export</a>
        <Button id="mem-import" size="sm" variant="secondary" label="Import" icon={<Icon n="upload" />} isLoading={busy === 'in'} onClick={() => file.current.click()} />
        <input ref={file} id="mem-file" type="file" accept=".zip,application/zip" hidden onChange={x => { const f = x.target.files[0]; x.target.value = ''; if (f) act('in', () => call('/api/memory/import', f, true), j => `${j.added.length} added${j.kept.length ? `, ${j.kept.length} you already had` : ''}.`); }} />
      </header>
      <nav className="vault-filters" aria-label="Kinds">{KINDS.map(([k, l]) => <button key={k} type="button" className={'chip sm' + (kind === k ? ' on' : '')} aria-pressed={kind === k} data-kind={k} onClick={() => { setKind(k); setCur(null); }}>{l} {all.filter(x => x.kind === k).length || ''}</button>)}</nav>
      {!D ? <p className="fine" role="status">Loading</p>
        : e ? <Entry key={e.kind + e.name + e.updated} e={e} busy={busy} back={() => setCur(null)} save={o => item(o, 'save', 'Saved.')} del={async () => { if (await item({ action: 'delete' }, 'del', 'Deleted.')) setCur(null); }} />
        : list.length ? <ul className="mem-list" id="mem-list">{list.map(x => <li key={x.name}><button type="button" className="mem-item" data-name={x.name} onClick={() => setCur(x.name)}>
            {x.pictures[0] && <img src={x.pictures[0]} alt="" loading="lazy" />}<span><b>{x.title}</b><span className="fine">{x.when}{x.count > 1 ? `, seen ${x.count} times` : ''}</span></span></button></li>)}</ul>
        : <p className="fine" id="mem-empty">{q ? 'Nothing fits that.' : EMPTY[kind]}</p>}
    </main>
    <Toast />
  </Theme>;
}
