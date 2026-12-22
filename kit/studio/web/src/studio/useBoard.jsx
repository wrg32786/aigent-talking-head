// The storyboard's link to the server for the new Studio page: GET /api/storyboard when the video, its draft, its outputs or
// the running task change (the chat page's boardKey and loadBoard), again every 2 s while its stills are drawn, and the
// person's actions on it. Every one of them is a route the chat page already uses; only the page sends them.
// In:  the view (useStudio's v), note(text) for the page's own lines in the chat, apply(view) for an answer that carries the state
// Out: { b, loading, reload, ready, textOk, sendNote, pin, versions, compare, library, signAll }
import { useCallback, useEffect, useRef, useState } from 'react';
import { call, OFFLINE } from './store.jsx';
import { signAll as signEach } from './signoff.js';

const PAGE = { 'x-studio-page': '1' }; // locks, hand changes and versions are the person's, on the page only
export const boardKey = v => { const s = (v && v.state) || {}, t = v && v.task; return [s.job, s.drafted && JSON.stringify(s.drafted), (v && v.outputs || []).length, t && t.status, t && t.id, s.rev].join('|'); };

export function useBoard(v, note, apply) {
  const [b, setB] = useState(null), [loading, setLoading] = useState(true), timer = useRef(0), again = useRef(0), live = useRef(true), seen = useRef(false);
  // one read of the board; a failure is kept apart from a board not drafted yet (the stage offers to load it again), and a
  // page that could not reach Studio is told apart from what Studio said
  const fetchNow = useCallback(async () => {
    let nb; try { nb = await call('/api/storyboard'); } catch (e) { nb = { ready: false, failed: e.message, offline: e.message === OFFLINE }; }
    if (!live.current) return nb;
    setB(nb); setLoading(false);
    if (nb && nb.thumbsPending) again.current = setTimeout(() => load(0), 2000);
    return nb;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback((wait = 600) => {
    clearTimeout(timer.current); clearTimeout(again.current);
    timer.current = setTimeout(fetchNow, wait);
  }, [fetchNow]);
  const key = boardKey(v);
  // the first board at once; after that, 600 ms after the last change, as the chat page waits, so a burst of changes loads once
  useEffect(() => { if (v) load(seen.current ? 600 : 0); seen.current = seen.current || !!v; }, [key, load, !!v]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { live.current = false; clearTimeout(timer.current); clearTimeout(again.current); }, []);
  const reload = useCallback(() => load(0), [load]);
  // Load it again: at once, and the stage waits on it to say it is loading and where the focus goes
  const retry = useCallback(() => { clearTimeout(timer.current); return fetchNow(); }, [fetchNow]);

  // Looks good on one card: its revision as the page shows it, so a card that changed since is not signed blind
  const ready = useCallback(async (c, on) => { try { await call('/api/storyboard/ready', { n: c.n, ready: on, revision: c.revision }); return true; } catch (e) { note(e.message); return false; } finally { reload(); } }, [note, reload]);
  // It's fine like this: keep the words as they are and check the card
  const textOk = useCallback(async c => { try { await call('/api/storyboard/ready', { n: c.n, ready: true, textOk: true }); } catch (e) { note(e.message); } reload(); }, [note, reload]);
  // a note under a card goes to the agent in the chat, tagged with the card; at: the moment of the draft being watched
  const sendNote = useCallback(async (c, text, at) => {
    try { const r = await call('/api/storyboard/note', { n: c.n, text, ...(at != null ? { at } : {}) }); if (r && r.state) apply(r); return true; }
    catch (e) { note(e.message); return false; } finally { reload(); }
  }, [apply, note, reload]);
  const pin = useCallback(async body => { try { const r = await call('/api/storyboard/pin', body, PAGE); if (r.note) note(r.note); return true; } catch (e) { note(e.message); return false; } finally { reload(); } }, [note, reload]);
  const versions = useCallback(async (action, n) => { try { apply(await call('/api/versions', { action, ...(n ? { n } : {}) }, PAGE)); } catch (e) { note(e.message); } reload(); }, [apply, note, reload]);
  const compare = useCallback(async () => { try { return await call('/api/versions', { action: 'compare' }, PAGE); } catch (e) { note(e.message); return null; } }, [note]);
  const lib = useRef(null);
  const library = useCallback(async () => { if (lib.current) return lib.current; try { const r = await call('/api/broll/library'); lib.current = (r.clips || []).filter(c => c.id).slice(0, 200); } catch { lib.current = []; } return lib.current; }, []);
  // "Looks good, sign all": the person's click only. Each card through the same route as its checkbox, one after the other
  const signAll = useCallback(async (board, mine) => { try { return await signEach(board, body => call('/api/storyboard/ready', body), mine); } finally { reload(); } }, [reload]);
  return { b, loading, reload, retry, ready, textOk, sendNote, pin, versions, compare, library, signAll };
}
