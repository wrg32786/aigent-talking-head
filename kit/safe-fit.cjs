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
//      land() how far below its place a slam title may land: inside the safe rect; offFace() a safe-area move for a graphic that keeps off the eyes, or null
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
  function rect(frame) {
    if (!frame) return {x0:24, x1:1056, y0:24, y1:1896};
    const safe = frame.safe || {}, y = +frame.y0 || 0;
    return {x0:+safe.left || 0, x1:1080-(+safe.right || 0),
      y0:y+(+safe.top || 0), y1:y+(+frame.h || 1920)-(+safe.bottom || 0)};
  }
  function report(frame, app, elements) {
    const bounds = rect(frame);
    if (!frame || frame !== app) return bounds;
    return {...bounds, preset:app.name || 'custom', column:app.column || null, gridCrop:app.gridCrop || null,
      moved:elements.filter(e => /safe-area/.test(e.action)).map(e => ({kind:e.kind,start:e.start,text:e.text,from:e.box,to:e.final}))};
  }
  function union(a,b) {
    if (!a || !b) return a || b;
    return {x0:Math.min(a.x0,b.x0), y0:Math.min(a.y0,b.y0), x1:Math.max(a.x1,b.x1), y1:Math.max(a.y1,b.y1)};
  }
  const area = b => b ? Math.max(0,b.x1-b.x0)*Math.max(0,b.y1-b.y0) : 0;
  function moved(b,k) {
    if (!b || !k) return b;
    const {cx,cy} = k, scale = k.s || 1, dx = k.dx || 0, dy = k.dy || 0;
    return {x0:cx+(b.x0-cx)*scale+dx, x1:cx+(b.x1-cx)*scale+dx,
      y0:cy+(b.y0-cy)*scale+dy, y1:cy+(b.y1-cy)*scale+dy};
  }
  function fitInto(b,r,minimum=0) {
    const cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2;
    const s=Math.max(LEAST,minimum,Math.min(1,(r.x1-r.x0)/(b.x1-b.x0),(r.y1-r.y0)/(b.y1-b.y0)));
    const box=moved(b,{cx,cy,s});
    const dx=box.x0<r.x0 ? r.x0-box.x0 : Math.min(0,r.x1-box.x1);
    const dy=box.y0<r.y0 ? r.y0-box.y0 : Math.min(0,r.y1-box.y1);
    if (Math.abs(dx)<.5 && Math.abs(dy)<.5 && s===1) return null;
    return {cx,cy,dx:Math.round(dx),dy:Math.round(dy),s:+s.toFixed(3)};
  }
  // Choose the nearest transform that passes the caller's collision check.
  function freeSpot(item,rect,accept,across) {
    const raw=item.raw, base=item.xf || {cx:(raw.x0+raw.x1)/2,cy:(raw.y0+raw.y1)/2};
    const dx=base.dx || 0, dy=base.dy || 0;
    let best=null, cost=Infinity;
    for (const factor of [1,.85,.7,.6,.5,.45]) {
      const s=+((base.s || 1)*factor).toFixed(3);
      if (s<item.smin-1e-3) continue;
      const hw=(raw.x1-raw.x0)*s/2, hh=(raw.y1-raw.y0)*s/2;
      const left=rect.x0+hw, right=rect.x1-hw, center=Math.min(right,Math.max(left,base.cx+dx));
      for (const x of across ? [center,left,right] : [center]) {
        for (let y=rect.y0+hh; y<=rect.y1-hh; y+=24) {
          const k={cx:base.cx,cy:base.cy,dx:Math.round(x-base.cx),dy:Math.round(y-base.cy),s};
          const distance=Math.hypot(k.dx-dx,k.dy-dy)+(1-factor)*900;
          if (distance<cost && accept(k,moved(raw,k))) {best=k; cost=distance;}
        }
      }
    }
    if (!best) return false;
    item.xf=best;
    item.box=moved(raw,best);
    return true;
  }
  // F: frame(). R: the rect of its margins. Fitted again where the earlier steps left it, never smaller than 60% in all
  function extra(F, R, { raw, box, xf, open, minScale = 0 }) {
    const c = column(F), g = F.gridCrop; let r = R;
    if (g && open) r = { x0: Math.max(r.x0, g.x0), x1: Math.min(r.x1, g.x1), y0: Math.max(r.y0, g.y0), y1: Math.min(r.y1, g.y1) };
    if (c && box.y1 > c.y0 && box.x1 > c.x0) r = { ...r, x1: Math.min(r.x1, c.x0) };
    if (r === R) return null;
    const k0 = xf || { cx: (raw.x0 + raw.x1) / 2, cy: (raw.y0 + raw.y1) / 2, dx: 0, dy: 0, s: 1 }, W = raw.x1 - raw.x0, H = raw.y1 - raw.y0, at = (v, a, b) => Math.max(a, Math.min(b, v));
    const s = Math.floor(Math.max(LEAST, minScale, Math.min(k0.s || 1, (r.x1 - r.x0) / W, (r.y1 - r.y0) / H)) * 1e3 + 1e-9) / 1e3, w = W * s, h = H * s; // rounded down, so it does fit
    const k = { cx: k0.cx, cy: k0.cy, s, dx: Math.round(at(k0.cx + (k0.dx || 0), r.x0 + w / 2, r.x1 - w / 2) - k0.cx), dy: Math.round(at(k0.cy + (k0.dy || 0), r.y0 + h / 2, r.y1 - h / 2) - k0.cy) }, B = moved(raw, k);
    return ['x0', 'x1', 'y0', 'y1'].every(e => Math.abs(B[e] - box[e]) < 1) ? null : { xf: k, box: B };
  }
  // A graphic is never slid onto the face (a scene past the Reels safe edge was slid 191 px left onto the face). k: the move
  // the safe area asks for; Z: the eyes of the face over its time (a card may cover the chin). When k puts it on the eyes and it was not there,
  // it shrinks where it stands, else it goes to the other side of the face, else under the chin, no smaller than 60%. null when none fits
  const meets = (a, b, margin=0) => !!a && !!b && a.x0 < b.x1+margin && b.x0 < a.x1+margin && a.y0 < b.y1+margin && b.y0 < a.y1+margin, over = (a, b) => !a || !b ? 0 : Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  function offFace({ raw, k, R, Z, M = 18 }) {
    if (!k || !Z || over(moved(raw, k), Z) <= over(raw, Z) + (raw.x1 - raw.x0) * (raw.y1 - raw.y0) * 0.01) return k;
    const W = raw.x1 - raw.x0, H = raw.y1 - raw.y0, cx = (raw.x0 + raw.x1) / 2, cy = (raw.y0 + raw.y1) / 2, side = cx >= (Z.x0 + Z.x1) / 2 ? 1 : -1;
    let best = null; const keep = (x, y, s, cost) => { const q = { cx, cy, s: +s.toFixed(3), dx: Math.round(x - cx), dy: Math.round(y - cy) }, B = moved(raw, q);
      if (B.x0 < R.x0 - 1 || B.x1 > R.x1 + 1 || B.y0 < R.y0 - 1 || B.y1 > R.y1 + 1 || meets(B, Z)) return; if (!best || cost < best.cost) best = { q, cost }; };
    for (let s = Math.min(1, k.s || 1); s >= LEAST - 1e-6; s -= 0.05) {
      const w = W * s, h = H * s, y = Math.min(R.y1 - h / 2, Math.max(R.y0 + h / 2, cy + (k.dy || 0))), lose = (1 - s) * 600;
      keep(Math.min(R.x1 - w / 2, Z.x1 + M + w / 2), y, s, lose + (side > 0 ? 0 : 400)); // right of the face
      keep(Math.max(R.x0 + w / 2, Z.x0 - M - w / 2), y, s, lose + (side < 0 ? 0 : 400)); // left of it
      keep(Math.min(R.x1 - w / 2, Math.max(R.x0 + w / 2, cx + (k.dx || 0))), Z.y1 + M + h / 2, s, lose + 800); // under the chin
    }
    return best ? best.q : null;
  }
  // how far below its place a slam title may land before it rises there (kit/overlay.html riseOff): never past the frame's safe bottom (
  // in a 4:5 Feed frame a low title landed under the crop and rose into it). box: where it rests, R: the safe rect, d: the look's drop
  const land = (box, R, d) => Math.max(0, Math.min(d, Math.floor(R.y1 - box.y1)));
  return { frame, rect, report, union, area, intersects:meets, overlap:over, moved, fitInto, freeSpot, extra, column, top, land, offFace, GAP };
});
