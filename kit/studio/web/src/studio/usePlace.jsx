// The effects waiting to go to storyboard cards, for the new Studio page: place one on a card (from the Effects drawer's
// list, or dropped on the card), take it out, or send them with the words of the chat box. Rules in place.js. A request
// belongs to the video it was placed in, so another video never gets it. Nothing here is stored: a reload forgets what was
// not sent, as it forgets the words in the chat box, and what was sent comes back from the server's notes.
// In: the view (v), the board, post(route, body), queued(answer) and note(text) for the chat's own lines, reload()
import { useEffect, useRef, useState } from 'react';
import { busy } from './shell.js';
import { putOn, sendAsks, failSaid, held } from './place.js';

export function usePlace({ v, board, post, queued, note, reload }) {
  const [all, setAll] = useState([]), seq = useRef(0), job = (v && v.state && v.state.job) || null;
  const mine = all.filter(r => r.job === job), waiting = mine.filter(r => !r.text), sent = mine.filter(r => r.text);
  // a sent one shows from here until the board on screen has its note
  useEffect(() => setAll(rs => (rs.some(r => r.text && held(board, r)) ? rs.filter(r => !(r.text && held(board, r))) : rs)), [board]);
  const place = (id, n, at = null) => setAll(rs => putOn(rs, { key: ++seq.current, job, n, id, at, err: '' }));
  const remove = n => setAll(rs => rs.filter(r => r.text || r.job !== job || r.n !== n));
  // true when all went; the refused ones wait with their reason, on the card and in the chat
  const send = async words => {
    const r = await sendAsks(waiting, { board, words, drafting: busy(v) && v.task.kind === 'draft', post: body => post('/api/storyboard/note', body) }), by = new Map([...r.sent, ...r.failed].map(x => [x.key, x]));
    setAll(rs => rs.map(x => by.get(x.key) || x));
    if (r.sent.length) { queued(r.sent[r.sent.length - 1].answer); reload(); }
    if (r.failed.length) note(failSaid(r.failed));
    return !r.failed.length;
  };
  return { waiting, sent, place, remove, send };
}
