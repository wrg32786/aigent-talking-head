// The two questions the chat answers in place on the new Studio page (the chat page's drawTx and colBanner), as plain rules
// so test/studio-chat-cards.test.mjs reads them: the transcript waiting for the person's sign-off, and the copied reference's
// colours ("Keep these"). Only the person's own click on the card answers either; an agent never does it for them here.
// In:  the transcript (GET /api/transcript), the view (GET /api/state, SSE /api/events) and the board's editor mode
// Out: txKey(v), txCard(tx), colorCard(v, editorMode), APPROVE, KEEP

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
