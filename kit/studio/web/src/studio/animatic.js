// The animatic of the new Studio page: the Board's stills in time with the take's own sound, before any render (the chat
// page's animPlay). A reel clock drives it; the sound seeks when the piece of the take changes and is put back on the clock
// when it drifts. A pad between pieces is silence. Plain JS, so test/studio-board-view.test.mjs reads it.
// In:  board.take, each piece of the take in reel time ({ at, end, file, in }); the frames in time order ({ at }); a time
// Out: DRIFT, pieceAt(take, t), seekOf(piece, t), frameAt(frames, t), endOf(board), framesInOrder(board, framesOf)

export const DRIFT = 0.25; // seconds the sound may wander from the clock before it is put back
export const pieceAt = (take, t) => (take || []).find(x => x && x.file && t >= x.at && t < x.end) || null;
// where in the take's file that moment is
export const seekOf = (p, t) => (+p.in || 0) + t - p.at;
// the last frame that has started by then; a frame with no time is shown in its turn
export function frameAt(frames, t) { let k = 0; (frames || []).forEach((f, i) => { if (f.at != null && f.at <= t) k = i; }); return k; }
export const endOf = b => +b.seconds || ((b.take || []).filter(x => x.file).slice(-1)[0] || {}).end || 0;
export const canPlay = b => !!(b && (b.take || []).some(x => x && x.file));
// every frame of the Board, card after card, for the enlarged view and the animatic (with its card number)
export const framesInOrder = (b, framesOf) => (b.cards || []).flatMap(c => framesOf(c).map(f => ({ ...f, card: c.n })));
