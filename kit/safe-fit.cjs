// The one frame the layout pass keeps things in, and the two parts of an app's safe area that no margin covers: its button column and what its profile
// grid shows. It is the part of the safe-area rule that runs in the overlay's page (kit/overlay.html calls it, kit/overlay-files.mjs puts it there), so it
// needs nothing. The numbers of each app are in kit/safe-areas.
// In:  the frame of an export (captions.js exportFrame, kit/exports.cjs) and of the app the video is posted on (the look's safeFrame, kit/safe-areas
//      frame()), the safe rect of the four margins, and one placed thing: { raw, box, xf, open } = its box before the pass, where it is now, how it was
//      moved so far, and whether it is the opening title
// Out: frame() the one frame for both. A 4:5 or 1:1 export is a frame of its own. A 9:16 export leaves no less room than the app on any edge, and has
//      the app's button column and grid. Studio lays every video out for an export, so without this the app's safe area would never be asked.
//      extra() where that thing goes to end left of the column and, the opening title, inside the grid: { xf, box }, or null when it stays.
//      column() the box the buttons take, or null: a title that places its own words one by one keeps them out of it by itself
//      land() how far below its place a slam title may land: inside the safe rect
//      top() where a title starts at the highest: under the app's top bar, with room to spare where the head leaves room. In Loop 4d titles were set round a middle 345 px down,
//      so a title of three lines began at 145, inside Instagram's 250; the pass moved it down the least it could, to touch the bar, and made it smaller,
//      which put its foot on the head (MINI)
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.SafeFit = make(); })(this, () => {
  // GAP: the room between the app's top bar and a title, in px of a 1080 x 1920 frame
  const EDGES = ['top', 'bottom', 'left', 'right'], LEAST = 0.6, GAP = 32, obj = v => (v && typeof v === 'object' ? v : null);
  // with room to spare when there is room: a title that would reach the head (crown) with it starts at the bar itself, as close-ups need
  const top = (F, { crown = 0, height = 0 } = {}) => { const b = F && F.safe && +F.safe.top ? +F.safe.top : 0; return !b ? 70 : b + (crown && b + GAP + height > crown ? 0 : GAP); };
  function frame(ex, app) {
    ex = obj(ex); app = obj(app); if (!ex || !app || ex.reframed) return ex || app;
    return { ...ex, safe: Object.fromEntries(EDGES.map(e => [e, Math.max(+(ex.safe || {})[e] || 0, +(app.safe || {})[e] || 0)])), column: app.column || null, gridCrop: app.gridCrop || null };
  }
  const column = F => (F && F.column ? { x0: 1080 - F.column.width, x1: 1080, y0: (+F.y0 || 0) + F.column.fromY, y1: 1920 } : null);
  const moved = (b, k) => ({ x0: k.cx + (b.x0 - k.cx) * k.s + k.dx, x1: k.cx + (b.x1 - k.cx) * k.s + k.dx, y0: k.cy + (b.y0 - k.cy) * k.s + k.dy, y1: k.cy + (b.y1 - k.cy) * k.s + k.dy });
  // F: frame(). R: the rect of its margins. Fitted again where the earlier steps left it, never smaller than 60% in all
  function extra(F, R, { raw, box, xf, open }) {
    const c = column(F), g = F.gridCrop; let r = R;
    if (g && open) r = { x0: Math.max(r.x0, g.x0), x1: Math.min(r.x1, g.x1), y0: Math.max(r.y0, g.y0), y1: Math.min(r.y1, g.y1) };
    if (c && box.y1 > c.y0 && box.x1 > c.x0) r = { ...r, x1: Math.min(r.x1, c.x0) };
    if (r === R) return null;
    const k0 = xf || { cx: (raw.x0 + raw.x1) / 2, cy: (raw.y0 + raw.y1) / 2, dx: 0, dy: 0, s: 1 }, W = raw.x1 - raw.x0, H = raw.y1 - raw.y0, at = (v, a, b) => Math.max(a, Math.min(b, v));
    const s = Math.floor(Math.max(LEAST, Math.min(k0.s || 1, (r.x1 - r.x0) / W, (r.y1 - r.y0) / H)) * 1e3 + 1e-9) / 1e3, w = W * s, h = H * s; // rounded down, so it does fit
    const k = { cx: k0.cx, cy: k0.cy, s, dx: Math.round(at(k0.cx + (k0.dx || 0), r.x0 + w / 2, r.x1 - w / 2) - k0.cx), dy: Math.round(at(k0.cy + (k0.dy || 0), r.y0 + h / 2, r.y1 - h / 2) - k0.cy) }, B = moved(raw, k);
    return ['x0', 'x1', 'y0', 'y1'].every(e => Math.abs(B[e] - box[e]) < 1) ? null : { xf: k, box: B };
  }
  // how far below its place a slam title may land before it rises there (kit/overlay.html riseOff): never past the frame's safe bottom (fleet 10:
  // in a 4:5 Feed frame a low title landed under the crop and rose into it). box: where it rests, R: the safe rect, d: the look's drop
  const land = (box, R, d) => Math.max(0, Math.min(d, Math.floor(R.y1 - box.y1)));
  return { frame, extra, column, top, land, GAP };
});
