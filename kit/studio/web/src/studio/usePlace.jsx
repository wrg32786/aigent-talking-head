// The effects waiting on storyboard cards, for the new Studio page: place one on a card (from the Effects drawer's list, or
// dropped on the card), give it words, take it out, clear them all, or send them. Rules in place.js. A request belongs to the
// video it was placed in, so another video never gets it, not even halfway through a send. Nothing here is stored: a reload
// forgets what was not sent, as it forgets the words in the chat box; what was sent comes back from the server's notes.
// In: the view (v), the board, post(route, body), queued(answer) and note(text) for the chat's own lines, reload()
import { useEffect, useRef, useState } from 'react';
import { busy } from './shell.js';
import { putOn, onBoard, goneSaid, sendAsks, failSaid, held } from './place.js';

export function usePlace({ v, board, post, queued, note, reload }) {
  const [all, setAll] = useState([]), [cleared, setCleared] = useState([]), [sending, setSending] = useState(false), seq = useRef(0), job = (v && v.state && v.state.job) || null;
  const b = board && board.job && board.job !== job ? null : board; // the board of the video that was open before, until the new one is read
  const mine = all.filter(r => r.job === job), waiting = mine.filter(r => !r.text).map(r => onBoard(r, b)), sent = mine.filter(r => r.text), undo = cleared.filter(r => r.job === job);
  const here = useRef(null); here.current = { waiting, drafting: busy(v) && v.task.kind === 'draft' }; // the page as it stands, for a send that is under way
  // a sent one shows from here until the board on screen has its note; one whose card the new draft dropped waits no more
  useEffect(() => {
    const gone = waiting.filter(r => r.why === 'gone'), out = new Set(gone.map(r => r.key));
    setAll(rs => (rs.some(r => out.has(r.key) || (r.text && held(b, r))) ? rs.filter(r => !out.has(r.key) && !(r.text && held(b, r))) : rs));
    if (gone.length) note(goneSaid(gone));
  }, [b]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = (id, n, at = null) => {
    const c = ((b && b.cards) || []).find(x => x.n === n); if (!c) return false;
    setCleared([]); setAll(rs => putOn(rs, onBoard({ key: ++seq.current, job, n, id, at, said: c.said, from: c.start, words: '', err: '' }, b), b)); return true;
  };
  const say = (key, words) => setAll(rs => rs.map(r => (r.key === key ? { ...r, words } : r)));
  const remove = key => setAll(rs => rs.filter(r => r.text || r.key !== key));
  const clear = () => { setCleared(waiting); setAll(rs => rs.filter(r => r.text || r.job !== job)); };
  const putBack = () => { setCleared([]); setAll(rs => undo.reduce((l, r) => putOn(l, r, b), rs)); };
  // each leaves as it goes; a refused one waits with its reason, on the card and in the chat. true when all went
  const send = async () => {
    if (sending) return false; setSending(true);
    try {
      const r = await sendAsks(waiting, { post: body => post('/api/storyboard/note', body), now: x => here.current.waiting.find(y => y.key === x.key), drafting: () => here.current.drafting,
        each: x => setAll(rs => rs.map(y => (y.key === x.key ? { ...x, words: x.text ? x.words : y.words } : y))) });
      if (r.sent.length) { queued(r.answer); reload(); }
      if (r.failed.length) note(failSaid(r.failed));
      return !r.failed.length;
    } finally { setSending(false); }
  };
  return { board: b, waiting, sent, undo, sending, place, say, remove, clear, putBack, forget: () => setCleared([]), send };
}
