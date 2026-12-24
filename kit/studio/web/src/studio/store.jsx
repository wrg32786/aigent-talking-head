// The new Studio page's link to the server: the view from GET /api/state, then every change from SSE /api/events (the
// same view the chat page gets), and the page's actions. The rules are the chat page's (static/chat.html: api, onState,
// connect, send, the New video and Quick render buttons); what can be tested without a browser lives in thread.js.
import { useCallback, useEffect, useRef, useState } from 'react';
import { newer, teardownLinks, queuedSaid } from './thread.js';
import { uploadTo, addingSaid, addedSaid } from './files.js';

export const OFFLINE = 'Studio is not running, so this could not be done. Start Studio again and this page reconnects by itself.';
// a request to Studio (a File goes as it is, the rest as JSON): the answer's JSON, or an Error with what the server said
export async function call(path, body, headers) {
  let r;
  try { r = await fetch(path, body === undefined ? {} : body instanceof Blob ? { method: 'POST', body } : { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); }
  catch { throw new Error(OFFLINE); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Studio said ' + r.status);
  return j;
}

export function useStudio() {
  const [v, setV] = useState(null), [online, setOnline] = useState(true), [notes, setNotes] = useState([]);
  const cur = useRef(null), seq = useRef(0);
  // a view is shown only when it is not older than the one on screen (thread.js newer)
  const apply = useCallback(next => { if (!next || !next.state || !newer(cur.current, next)) return; cur.current = next; setV(next); }, []);
  // the page's own line in the thread, kept by time (thread.js merge)
  const note = useCallback(text => setNotes(n => [...n.slice(-30), { note: true, id: 'n' + ++seq.current, text, at: Date.now() }]), []);

  useEffect(() => {
    let es = null, again = null, gone = false;
    call('/api/state').then(apply).catch(() => setOnline(false));
    const connect = () => {
      es = new EventSource('/api/events');
      es.addEventListener('state', e => { try { apply(JSON.parse(e.data)); setOnline(true); } catch (x) { console.error(x); } });
      es.onerror = () => { es.close(); setOnline(false); if (!gone) again = setTimeout(connect, 2000); }; // Studio restarting: try again
    };
    connect();
    return () => { gone = true; if (es) es.close(); clearTimeout(again); };
  }, [apply]);

  // The message first: a refused one (too long, Studio stopped) keeps its text in the box and starts no teardown.
  // Returns true when it was sent, so the box can be cleared.
  const send = useCallback(async raw => {
    const text = String(raw || '').trim(); if (!text) return false;
    let r; try { r = await call('/api/chat', { text }); } catch (e) { note('Could not send: ' + e.message); return false; }
    const links = teardownLinks(text);
    if (links.length) { try { await call('/api/reference/url', { urls: links }); note('Reading the reference: ' + links.join(', ')); } catch (e) { note('Could not start the teardown: ' + e.message); } }
    const q = queuedSaid(r); if (q) note(q);
    if (r.reply && r.via !== 'agent') apply(r);
    return true;
  }, [apply, note]);

  const quick = useCallback(async () => {
    try { apply(await call('/api/quick', {})); note('Making a quick render: small and rough, with every word, cut and B-roll in it. One to three minutes.'); }
    catch (e) { note(e.message === 'make a draft first' ? 'Quick render needs a draft first. Ask for one in the chat.' : 'Quick render did not start: ' + e.message); }
  }, [apply, note]);

  // the finished video on screen as one small file to look at on a phone (kit/studio/cut-reel.mjs route); the chat says when it is there
  const review = useCallback(async file => {
    try { apply(await call('/api/review', { file })); note('Making a review copy of the finished video, small enough for a phone. It shows here when it is ready.'); }
    catch (e) { note('Not sent. ' + e.message); }
  }, [apply, note]);

  // a new video saves the old one; chat-first, so Studio's sound effects start off and the agent asks
  const fresh = useCallback(async () => { apply(await call('/api/videos/new', {})); try { apply(await call('/api/state', { sound: { sfx: 'off' } })); } catch {} }, [apply]);
  const newVideo = useCallback(async () => {
    try { await fresh(); note('New video started. The last one is saved.'); }
    catch (e) { note(e.message); }
  }, [fresh, note]);

  // a take, a recording and a script need a video to belong to: the open one, or a new one (asked of Studio when this page has no view yet)
  const needVideo = useCallback(async () => { if (!cur.current) apply(await call('/api/state')); if (!(cur.current && cur.current.state.job)) await fresh(); }, [apply, fresh]);
  // a file for this video (files.js), then the message that tells the agent; a reference can come before there is a video
  const addFile = useCallback(async (f, kind) => {
    try { if (kind !== 'reference') await needVideo(); note(addingSaid(f)); apply(await call(uploadTo(kind, f.name), f)); }
    catch (e) { note(`Could not add ${f.name}: ${e.message}`); return false; }
    return send(addedSaid(kind, f.name));
  }, [apply, needVideo, note, send]);
  // a script for the recorder's teleprompter (state.prompter, which the recorder loads)
  const prompter = useCallback(async (text, title) => { await needVideo(); apply(await call('/api/prompter', { text, title })); }, [apply, needVideo]);

  return { v, online, notes, send, quick, review, newVideo, needVideo, addFile, prompter, note, apply };
}
