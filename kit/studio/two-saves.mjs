// Two programs keep one session: the server behind the page, and your agent's tools (kit/mcp.mjs). Each loads it, changes something and saves. When both did that in
// the same moment the second one wrote its older copy over the first: measured, 8 of 160 chat messages were gone, and nobody was told.
// Now a save that finds the file changed since it was loaded keeps what each of the two changed.
// In:  remember(s): a session as it was loaded. writeSession(file, s, shared, putBack): that session with your changes. The file as it is now is read again.
//      shared: the names of what belongs to every video (your words, the counts). putBack(was, old): files what was changed on a video the other one has just left
// Out: the file, written whole (atomic-write.mjs), and s, changed in place to what was written. A session that was never loaded (a reset) is written as it is
import { closeSync, openSync, rmSync, statSync } from 'fs';
import { readWhole, writeWhole } from './atomic-write.mjs';

const BASE = new WeakMap(), nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const plain = x => !!x && typeof x === 'object' && !Array.isArray(x), listed = a => Array.isArray(a) && a.every(x => plain(x) && x.id != null);
export const remember = s => { BASE.set(s, { rev: s.rev || 0, text: JSON.stringify(s) }); return s; };

// was: what both started from. A thing only one of them changed is as they have it; one that both changed is as mine has it, but a list of things with a number of their
// own (the chat) has the new ones of both, and a count goes by the higher. A new one whose number is taken gets the next free one, on the object itself, so who made it knows
export function join(was, mine, now, key = '') {
  if (same(mine, was)) return now;
  if (same(now, was)) return mine;
  if (listed(mine) && listed(now) && (was == null || listed(was))) {
    const old = new Map((was || []).map(x => [x.id, x])), my = new Map(mine.map(x => [x.id, x])), theirs = now.filter(x => !(old.has(x.id) && !my.has(x.id))).map(x => (old.has(x.id) ? join(old.get(x.id), my.get(x.id), x) : x)), ids = new Set(theirs.map(x => x.id));
    let top = Math.max(0, ...[...ids].filter(Number.isFinite)); const add = mine.filter(x => !old.has(x.id)); top = Math.max(top, ...add.map(x => x.id).filter(Number.isFinite));
    for (const x of add) if (ids.has(x.id) && Number.isFinite(x.id)) x.id = ++top; return [...theirs, ...add];
  }
  if (plain(mine) && plain(now)) { const out = {}; for (const k of new Set([...Object.keys(now), ...Object.keys(mine)])) { const v = join((was || {})[k], mine[k], now[k], k); if (v !== undefined) out[k] = v; } return out; }
  return /Seq$/.test(key) && Number.isFinite(mine) && Number.isFinite(now) ? Math.max(mine, now) : mine;
}

// one at a time, between programs too. A lock left behind by a program that stopped is taken over after 3 s, and nobody ever waits longer than 2 s for one
function alone(file, fn) {
  const lock = file + '.lock'; let fd = null;
  for (const end = Date.now() + 2000; fd == null && Date.now() < end;) {
    try { fd = openSync(lock, 'wx'); } catch (e) { if (!['EEXIST', 'EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e; try { if (Date.now() - statSync(lock).mtimeMs > 3000) rmSync(lock, { force: true }); } catch { /* gone already */ } nap(4); }
  }
  try { return fn(); } finally { if (fd != null) { closeSync(fd); try { rmSync(lock, { force: true }); } catch { /* taken over after 3 s */ } } }
}
export const writeSession = (file, s, shared = [], putBack = () => {}) => alone(file, () => {
  const b = BASE.get(s), now = b ? readWhole(file) : null;
  if (now && (now.rev || 0) !== b.rev) {
    // one of the two went to another video (or started from nothing) meanwhile: the session is the new video's, and what the other one changed stays with the old one
    const was = JSON.parse(b.text), left = x => !!was.job && (!x.job || (x.videoSeq || 0) !== (was.videoSeq || 0)); let j;
    if (left(s) || left(now)) { if (left(s) !== left(now)) putBack(was, left(s) ? now : s); j = { ...(left(s) ? s : now) }; for (const k of shared) { const v = join(was[k], s[k], now[k], k); if (v !== undefined) j[k] = v; } } else j = join(was, s, now);
    for (const k of Object.keys(s)) if (!(k in j)) delete s[k]; Object.assign(s, j); const top = Math.max(0, ...(s.chat || []).map(m => +m.id || 0)); if (s.chatSeq < top) s.chatSeq = top;
  }
  s.rev = Math.max(s.rev || 0, (now && now.rev) || 0) + 1; s.updated = new Date().toISOString(); if (s.chat && s.chat.length > 200) s.chat = s.chat.slice(-200);
  writeWhole(file, JSON.stringify(s, null, 2)); remember(s); return s;
});
