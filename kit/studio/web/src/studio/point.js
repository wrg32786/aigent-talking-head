// Pointing at the picture on the new Studio page, as plain rules (the chat page's spot, point and closePoint), so
// test/studio-point.test.mjs reads them. A click is a spot: where it is in the picture itself (not in the bars beside a
// picture that does not fill its box), sent to POST /api/point. A drag is a region with a grab of the frame, sent to
// POST /api/comment. Either can wait in the chat box as a chip and go with the person's words when they send.
// In:  the picture's box on screen and its own size, the pointer's place, the moment of the video, what the server says is there
// Out: spot, region, MIN_DRAG, boxAt, pinBox, chipOf, routeOf

// where a point on screen is in the picture, 0 to 1 each way, or null when it is off the picture (a bar beside it)
export function spot(box, w, h, x, y) {
  w = +w || box.width; h = +h || box.height;
  const k = Math.min(box.width / w, box.height / h), pw = w * k, ph = h * k;
  const px = (x - box.left - (box.width - pw) / 2) / pw, py = (y - box.top - (box.height - ph) / 2) / ph;
  return px >= 0 && px <= 1 && py >= 0 && py <= 1 ? { x: +px.toFixed(4), y: +py.toFixed(4) } : null;
}
export const MIN_DRAG = 0.02; // a drag smaller than 2% of the picture each way is a click
// the region between two spots, or null when it is too small to be one (then it is a click)
export function region(a, b) {
  if (!a || !b) return null;
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(a.x - b.x), h = Math.abs(a.y - b.y);
  return w < MIN_DRAG || h < MIN_DRAG ? null : { x: +x.toFixed(4), y: +y.toFixed(4), w: +w.toFixed(4), h: +h.toFixed(4) };
}
// the region's place on screen, in px of the picture's box, for the outline drawn over it
export function boxAt(box, w, h, r) {
  w = +w || box.width; h = +h || box.height;
  const k = Math.min(box.width / w, box.height / h), pw = w * k, ph = h * k, ox = (box.width - pw) / 2, oy = (box.height - ph) / 2;
  return { left: ox + r.x * pw, top: oy + r.y * ph, width: (r.w || 0) * pw, height: (r.h || 0) * ph };
}
// where the box that asks "what should change here?" goes: beside the point, inside the window
export const pinBox = (x, y, vw, vh, bw = 296, bh = 150) => ({ left: Math.round(Math.min(vw - bw - 8, Math.max(8, x + 14))), top: Math.round(Math.min(vh - bh - 8, Math.max(8, y + 10))) });

// the chip in the chat box: what it says, and what it sends with the person's words
export function chipOf(p) {
  const at = `${Math.floor(p.t / 60)}:${(p.t % 60).toFixed(1).padStart(4, '0')}`;
  const where = p.card ? `card ${p.card} at ${at}` : `at ${at}`;
  return p.region ? `A region of the frame, ${where}` : `A spot, ${where}${p.what ? ': ' + p.what : ''}`;
}
// the route and body for a pinned point and the words that go with it
export function routeOf(p, text) {
  text = String(text || '').trim();
  if (p.region) return ['/api/comment', { text, t: p.t, region: p.region, ...(p.video ? { video: p.video } : {}), ...(p.image ? { image: p.image } : {}) }];
  return ['/api/point', { t: p.t, x: p.x, y: p.y, text }];
}
