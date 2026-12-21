// The effects waiting on storyboard cards, for the new Studio page: place one on a card (from the Effects drawer's list, or
// dropped on the card), give it words, take it out, clear them all, or send them. Rules in place.js. A request belongs to the
// video it was placed in, so another video never gets it, not even halfway through a send. Nothing here is stored: a reload
// forgets what was not sent, as it forgets the words in the chat box; what was sent comes back from the server's notes.
// In: the view (v), the board, post(route, body), queued(answer) and note(text) for the chat's own lines, reload()
import { useEffect, useRef, useState } from 'react';
import { busy } from './shell.js';
import { putOn, onBoard, standing, goneSaid, sendAsks, failSaid, held } from './place.js';

export function usePlace({ v, board, post, queued, note, reload }) {
  const [all, setAll] = useState([]), [off, setOff] = useState({ rs: [] }), [sending, setSending] = useState(false), seq = useRef(0), job = (v && v.state && v.state.job) || null;
  const b = board && board.job && board.job !== job ? null : board; // the board of the video that was open before, until the new one is read
  const mine = all.filter(r => r.job === job), waiting = standing(mine.filter(r => !r.text), b), sent = mine.filter(r => r.text);
  const undo = off.rs.filter(r => r.job === job).map(r => onBoard(r, b)); // what the x (one) or Clear took out, to put back
  const here = useRef(null); here.current = { waiting, sig: b && b.signature, drafting: busy(v) && v.task.kind === 'draft' }; // the page as it stands, for a send that is under way
  const lose = rs => { if (rs.length) note(goneSaid(rs)); };
  // a sent one shows from here until the board on screen has its note; one whose line the new draft dropped waits no more
  useEffect(() => {
    const gone = waiting.filter(r => r.why === 'gone' && !r.going), out = new Set(gone.map(r => r.key));
    setAll(rs => (rs.some(r => out.has(r.key) || (r.text && held(b, r))) ? rs.filter(r => !out.has(r.key) && !(r.text && held(b, r))) : rs)); lose(gone);
  }, [b]); // eslint-disable-line react-hooks/exhaustive-deps
  const place = (id, n, at = null) => {
    const c = ((b && b.cards) || []).find(x => x.n === n); if (!c) return false;
    setOff({ rs: [] }); setAll(rs => putOn(rs, onBoard({ key: ++seq.current, job, n, id, at, said: c.said, from: c.start, words: '', err: '' }, b), b)); return true;
  };
  const say = (key, words) => setAll(rs => rs.map(r => (r.key === key && !r.going ? { ...r, words } : r)));
  const out = rs => { const ks = new Set(rs.map(r => r.key)); setAll(l => l.filter(r => !ks.has(r.key))); };
  const remove = key => { const r = waiting.find(x => x.key === key); if (!r || r.going) return; setOff({ rs: [r], one: true }); out([r]); };
  const clear = () => { setOff({ rs: waiting }); out(waiting); };
  const putBack = () => { setOff({ rs: [] }); setAll(rs => undo.filter(r => r.why !== 'gone').reduce((l, r) => putOn(l, r, b), rs)); lose(undo.filter(r => r.why === 'gone')); };
  // each leaves as it goes; a refused one waits with its reason, on the card and in the chat. true when all went
  const send = async () => {
    if (sending) return false; setSending(true); const change = (x, to) => setAll(rs => rs.map(y => (y.key === x.key ? { ...y, ...to } : y)));
    try {
      const r = await sendAsks(waiting, { post: body => post('/api/storyboard/note', body), now: x => here.current.waiting.find(y => y.key === x.key), drafting: () => here.current.drafting,
        start: x => change(x, { going: true }), // a lock is said for as long as there is one (why); what the server said, for this board
        each: x => {
          const newer = !x.text && here.current.waiting.find(y => y.key !== x.key && y.n === x.n && !y.going); // placed on its card meanwhile: that one waits there now, with the words
          if (newer) setAll(rs => rs.filter(y => y.key !== x.key).map(y => (y.key === newer.key && !y.words ? { ...y, words: x.words } : y)));
          else change(x, x.text ? { going: false, n: x.n, text: x.text } : { going: false, err: x.why === 'locked' || x.why === 'gone' ? '' : x.err, sig: here.current.sig });
        } });
      if (r.sent.length) queued(r.answer);
      if (r.failed.length) note(failSaid(r.failed));
      reload(); return !r.failed.length;
    } finally { setSending(false); }
  };
  return { board: b, waiting, sent, undo: off.one ? [] : undo, off: off.one ? undo[0] : null, sending, place, say, remove, clear, putBack, forget: () => setOff({ rs: [] }), send };
}
