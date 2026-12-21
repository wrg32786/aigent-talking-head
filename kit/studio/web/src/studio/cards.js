// The cards the chat answers in place on the new Studio page (the chat page's drawTx, colBanner and its Looks and Files
// tabs), as plain rules so test/studio-chat-cards.test.mjs and test/studio-looks-files.test.mjs read them: the transcript
// waiting for the person's sign-off, the copied reference's colours ("Keep these"), the person's saved looks and the open
// video's files. Only the person's own click on a card answers it; an agent never does it for them here.
// In:  the transcript (GET /api/transcript), the view (GET /api/state, SSE /api/events), the board's editor mode, the saved
//      looks (GET /api/style-looks)
// Out: modeOf(board), txKey(v), txCard(tx), colorCard(v, editorMode), looksCard(v, editorMode, looks), filesCard(v), APPROVE, KEEP, useLook(name)
import { fileUrl } from './board.js';

// The board's editor mode. AI-first says so on every board; the gated mode (STUDIO_MODE=gated) sends its board with none,
// which is not AI-first (the chat page's colBanner asks unless the board says ai-first). null: no board yet, or it failed.
export const modeOf = b => (b && !b.failed ? b.editorMode || 'gated' : null);

// the transcript is read again when the video, its footage, its words or the running task change (the chat page's txKey)
export const txKey = v => { const s = (v && v.state) || {}; return [s.job, (s.footage || []).join(','), s.txRev || 0, (v && v.task && v.task.status) || ''].join('|'); };

export const APPROVE = { route: '/api/transcript/approve', body: { by: 'page' } }; // by: the page, the person's own click
export const KEEP = { route: '/api/state', body: { reference: { colors: 'keep' } } };

// the transcript card, or null when there is nothing to sign: no words yet, or already signed off
export function txCard(tx) {
  if (!tx || !Array.isArray(tx.words) || !tx.words.length || tx.status === 'approved' || tx.status === 'error') return null;
  const ch = tx.changes || [], inCh = w => ch.some(c => { const m = (w[0] + w[1]) / 2; return m >= c.start && m < c.end; });
  return {
    title: 'The transcript waits for your sign-off',
    says: ch.length ? `The agent changed ${ch.length === 1 ? 'one place' : ch.length + ' places'}, marked in the words. Approve when they match what you said, or ask for a fix.`
      : 'The agent has not changed anything. Approve when the words match what you said, or ask for a fix.',
    words: tx.words.map(w => ({ at: +w[0], text: String(w[2]), changed: inCh(w) })),
    count: tx.words.length,
  };
}

// The colours of a copied reference, with Keep these (kit/studio/reference.mjs needsColorOk and colorSig). In AI-first
// mode, or once they are kept, there is no question. With an agent there, it asks in the chat with the fonts: a line says so.
export function colorCard(v, editorMode) {
  if (!editorMode || editorMode === 'ai-first') return null; // not before the board has said its mode, and never in AI-first
  const r = ((v && v.state) || {}).reference || {}, cs = (r.extracted || {}).colors || [], sig = [r.out || '', ...cs.map(c => c.hex)].join('|');
  if (!['recreate', 'look'].includes(r.mode) || !cs.length || (r.colors && r.colors.for === sig)) return null;
  if ((((v && v.env) || {}).agent || {}).connected || (r.palettes && r.palettes.for === sig)) return { ask: false, says: 'You pick the colours and fonts of your titles in the chat.' };
  return { ask: true, title: 'Keep the reference\u2019s colours?', colors: cs.map(c => ({ hex: String(c.hex), role: String(c.role || '') })) };
}

// The person's saved looks, offered in a video that has no look chosen yet (state.lookPicked, set by any look, pack or
// reference), and never in AI-first mode, where the agent picks. Using one is POST /api/style-looks/use, which has Undo.
export const LOOKS_SHOWN = 6;
export const useLook = name => ({ route: '/api/style-looks/use', body: { name: String(name) } });
export function looksCard(v, editorMode, looks) {
  if (!editorMode || editorMode === 'ai-first') return null;
  const s = (v && v.state) || {};
  if (!s.job || s.lookPicked || !Array.isArray(looks) || !looks.length) return null;
  return {
    title: 'Use one of your looks?', says: 'This video has no look yet. One of yours puts its fonts, colours, captions and pace on it; Undo brings the last one back.',
    looks: looks.slice(0, LOOKS_SHOWN).map(l => ({ name: String(l.name), label: String(l.label || l.name), thumb: l.thumb || null, from: l.from ? String(l.from) : '' })),
    more: Math.max(0, looks.length - LOOKS_SHOWN),
  };
}

// The open video's files (the chat page's Files tab): its footage, the takes recorded here, the reference and the renders,
// each render with what its checks found. Nothing to answer unless a render has open flags; then Ask about them puts
// them in the chat box, unsent.
const fname = f => String(f || '').split(/[\\/]/).pop();
const count = (n, one, many) => (n ? `${n} ${n === 1 ? one : many}` : '');
export function filesCard(v) {
  const s = (v && v.state) || {}, judged = (v && v.judged) || {};
  if (!s.job) return null;
  const footage = (s.footage || []).map(fname), takes = (s.takes || []).map(t => `Take ${t.id}: ${t.status || 'recorded'}${t.file ? ', ' + fname(t.file) : ''}`);
  const r = s.reference || {}, ref = r.url || r.file ? { name: r.url || fname(r.file), status: r.status || '' } : null;
  const renders = ((v && v.outputs) || []).map(f => {
    const j = judged[f], open = j ? +j.open || 0 : 0;
    return { name: fname(f), url: fileUrl(f), open, flags: open ? (j.flags || []).map(String) : [], checks: !j ? '' : open ? `${open} open ${open === 1 ? 'flag' : 'flags'}: ${(j.flags || []).join(', ')}` : 'All checks pass' };
  });
  if (!footage.length && !takes.length && !ref && !renders.length) return null;
  const flagged = renders.filter(x => x.open);
  return {
    summary: [count(footage.length, 'clip', 'clips'), count(takes.length, 'take', 'takes'), ref && 'the reference', count(renders.length, 'render', 'renders')].filter(Boolean).join(', '),
    footage, takes, ref, renders,
    ask: flagged.length ? `The checks found this in ${flagged.map(x => x.name).join(' and ')}: ${[...new Set(flagged.flatMap(x => x.flags))].join(', ')}. Fix it.` : null,
  };
}
