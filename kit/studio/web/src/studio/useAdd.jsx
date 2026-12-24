// Adding files on the new Studio page: Add a file under the message box, or a file dropped anywhere on the page. Music goes on
// the video at once; for a video the page first asks what it is, over the message box (Asks), one video at a time. Files go in one after another, so
// two dropped together never start two videos. Rules in files.js, the requests in store.jsx (addFile).
// In: addFile(file, kind), note(text), behind(then) (App.jsx: a sheet over the chat closes first), done() (the chat box takes the focus), loses: a new take would clear the edit
import { useEffect, useRef, useState } from 'react';
import { ACCEPT, sortFiles, leftOut, asksOf, KINDS, losesSaid, hasFiles } from './files.js';
import { Icon } from './icons.jsx';

export function useAdd({ addFile, note, behind, done, loses }) {
  const [asked, setAsked] = useState([]), [over, setOver] = useState(false), line = useRef(Promise.resolve());
  const add = (files, kind) => { for (const f of files) line.current = line.current.then(() => addFile(f, kind)); };
  const offer = list => {
    const { video, music, other } = sortFiles(list);
    if (other.length) note(leftOut(other));
    add(music, 'music');
    if (video.length) setAsked(a => [...a, ...video]); // a second drop before the answer joins the first
  };
  const answer = kind => { add(asked.slice(0, 1), kind); setAsked(a => a.slice(1)); if (asked.length === 1) done(); };
  const drop = useRef(null); drop.current = files => { if (!behind(() => offer(files))) offer(files); };
  // The whole page takes a file, so one dropped beside the target never opens in place of Studio. Effects dragged to a card are
  // no files, and the Vault takes its own
  useEffect(() => {
    const mine = e => hasFiles(e) && !e.defaultPrevented, vault = () => !!document.querySelector('.vault-wrap');
    const on = e => { if (!mine(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = vault() ? 'none' : 'copy'; setOver(!vault()); };
    const off = e => { if (!e.relatedTarget) setOver(false); }; // out of the window
    const put = e => { setOver(false); if (!mine(e)) return; e.preventDefault(); if (!vault()) drop.current([...e.dataTransfer.files]); };
    addEventListener('dragover', on); addEventListener('dragleave', off); addEventListener('drop', put);
    return () => { removeEventListener('dragover', on); removeEventListener('dragleave', off); removeEventListener('drop', put); };
  }, []);
  return { asked, over, loses, offer, answer, skip: () => setAsked(a => a.slice(1)) };
}

export function AddFile({ A }) {
  const file = useRef(null);
  return <>
    <button type="button" className="btn sm" id="add-file" title="Or drop files anywhere on the page" onClick={() => file.current.click()}><Icon n="plus" />Add a file</button>
    <input ref={file} type="file" accept={ACCEPT} multiple hidden onChange={e => { const l = [...e.target.files]; e.target.value = ''; if (l.length) A.offer(l); }} />
  </>;
}

// what the added video is, over the message box: it takes the focus when it comes, and the answer sends the file
export function Asks({ A }) {
  const head = useRef(null), first = A.asked[0], last = A.asked.length === 1;
  useEffect(() => { if (first) head.current?.focus(); }, [first]);
  if (!first) return null;
  const q = asksOf(A.asked);
  return <section className="asks" aria-labelledby="asks-h">
    <p id="asks-h" tabIndex={-1} ref={head}><b>{q.title}</b>{q.more ? <span className="hint"> {q.more}</span> : null}</p>
    {A.loses && <p className="hint" id="asks-loses">{losesSaid('My take')}</p>}
    <div className="qbtns">
      {KINDS.map(k => <button key={k.kind} type="button" className="btn sm" aria-describedby={A.loses && k.kind === 'footage' ? 'asks-loses' : undefined} onClick={() => A.answer(k.kind)}>{k.label}</button>)}
      <button type="button" className="btn sm ghost" onClick={() => { A.skip(); if (last) document.getElementById('add-file')?.focus(); }}>{last ? 'Cancel' : 'Skip this one'}</button>
    </div>
  </section>;
}

// while a file is dragged over the page; it lies over everything, so the recorder's frame cannot take the file
export const DropCue = ({ A }) => (A.over ? <div className="drop-all" aria-hidden="true"><p>Drop it anywhere to add it</p></div> : null);
