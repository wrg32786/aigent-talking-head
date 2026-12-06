// A line beside the head (place left or right, kit/overlay.html placeSpec and placeXf), sized from the face at its own moment (fleet 24, 40;
// brief26 C4). The side room came from one fixed head box for the whole reel (captions.js headX0, headX1) and a side caption was capped at 1.7
// times the caption size (about 99 px), so a wide room drew small words and a narrow one squeezed "LIVE CALLS every week" to a 320 px sliver.
// Now the room is measured from the face track over the line's own time, a side caption may grow to 3 times the caption size, and a line that
// would be drawn below 60% of the size it would have there with room enough goes to the chest band instead, and the layout report says so.
// In:  the place (left or right), the face then ({ x0, y0, x1, y1 }, or the fixed head box when there is no face track), the lockup's sizing P,
//      the kind (T a title, K a caption line), the caption size, the side margin; a lockup's box
// Out: spec() { P, y } for lockup(); fit() { x0, s } where the box goes and how much it shrinks; tooSmall() whether the side squeezes it too much
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.PlaceSide = make(); })(this, () => {
  const W = 1080, LEAST = 0.6, CAP = 3, FLOOR = 220;
  // the room beside the head on that side, never less than FLOOR
  const room = (pl, head, M) => Math.max(FLOOR, pl === 'left' ? head.x0 + 24 - M : W - M - (head.x1 - 24));
  function spec(pl, P, kind, head, csz, M) {
    const T = kind === 'T', r = Math.round(room(pl, head, M) / 1.06), eye = Math.round(head.y0 + (head.y1 - head.y0) * 0.36);
    return { P: { ...P, maxW: r, target: r * 0.9, max: T ? 270 : Math.round(csz * CAP), min: T ? 72 : 44, pmin: 34 }, y: eye };
  }
  // the box beside the head with a 3% pad, shrunk to the room when it is wider
  function fit(pl, box, head, M) {
    const bw = box[2] - box[0], pad = bw * 0.03, w = bw + 2 * pad, s = Math.min(1, room(pl, head, M) / w), ws = w * s;
    const x0 = pl === 'left' ? Math.max(M, head.x0 + 24 - ws) : Math.max(M, Math.min(W - M - ws, head.x1 - 24));
    return { x0, s, pad };
  }
  // the bold word as the room squeezes it against the same line beside the head with room enough: under LEAST of it, it goes to the chest band
  const tooSmall = (side, own) => side > 0 && own > 0 && side < own * LEAST;
  return { LEAST, CAP, room, spec, fit, tooSmall };
});
