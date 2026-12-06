// Where a cut puts the person in the frame (fleet 24, brief26 E2): Will wanted cuts that move him to different places with the words on the open
// side. kit/assemble.cjs already frames each shot by zoom (1 is the take as filmed) and the window's place, punchX and punchY (0 to 1); a cut
// pinned to a word (kit/word-edits.cjs cuts) can now set them on the shot that starts there. Here the values are held to what the picture allows.
// In:  a word edit's { zoom, punchX, punchY } (any of them)
// Out: frameOf(e) the frame to put on the shot, held in range, or null when the edit has none; ZOOM the most it zooms
'use strict';
const ZOOM = 1.6; // past this a phone take goes soft (kit/reframe.cjs keeps its own zooms under the same)
const n = v => (typeof v === 'number' && Number.isFinite(v) ? v : null), clip = (v, a, z) => Math.min(z, Math.max(a, v));
function frameOf(e = {}) {
  const z = n(e.zoom), x = n(e.punchX), y = n(e.punchY); if (z == null && x == null && y == null) return null;
  return { ...(z != null ? { zoom: +clip(z, 1, ZOOM).toFixed(3) } : {}), ...(x != null ? { punchX: +clip(x, 0, 1).toFixed(3) } : {}), ...(y != null ? { punchY: +clip(y, 0, 1).toFixed(3) } : {}) };
}
module.exports = { ZOOM, frameOf };
