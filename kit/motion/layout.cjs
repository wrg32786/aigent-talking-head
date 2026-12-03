// Panel layout rule, shared by the page runtime (inlined into every motion page) and by the tests.
// A scene's body (everything but the header) is measured once it has settled and then placed in the panel's safe
// area: centred between safeTop and safeBottom (the reference reels keep their content in the middle of the top
// half, a little below its middle, with room for the phone's own top bar), and, in "fill" mode, scaled up or down so
// it fills the safe area's width or height, whichever comes first (capped by maxScale/minScale).
//   box   { x0, y0, x1, y1 }  the settled content, in panel pixels
//   L     { fit: 'fill' | 'center' | 'none', safeTop, safeBottom, headerH, fillW, minScale, maxScale, scale, dx, dy, center }
//   box: [x, y, w, h] puts the content on exactly that place: shares of the whole 9:16 frame, as a teardown measures them
//   (kit/scene_look.py), also in a half-height panel. main: a selector, when only that element is what was measured.
//   returns { s, dx, dy, ox, oy }  apply as transform-origin ox oy; transform translate(dx, dy) scale(s)
(function (root) {
  var DEFAULTS = { fit: 'fill', safeTop: 0.15, safeBottom: 0.905, headerH: 0.035, fillW: 0.94, minScale: 0.7, maxScale: 1.5, scale: 1, dx: 0, dy: 0, center: null, at: null, box: null, main: null };
  function num(v, d) { v = +v; return isFinite(v) && v === v ? v : d; }
  function solve(box, L, W, H, header) {
    L = Object.assign({}, DEFAULTS, L || {}); // at: null falls back in the page runtime
    var id = { s: 1, dx: 0, dy: 0, ox: W / 2, oy: H / 2 };
    if (!box || (!L.box && (L.fit === 'none' || L.fit === false))) return id;
    var w = box.x1 - box.x0, h = box.y1 - box.y0;
    if (!(w > 1 && h > 1)) return id;
    if (L.box) {
      var F = W * 16 / 9, b = L.box, mx = (box.x0 + box.x1) / 2, my = (box.y0 + box.y1) / 2;
      // width leads (a card's height changes while its text comes in); a box much flatter than the content limits it
      var k = Math.min(b[2] * W / w, 1.12 * b[3] * F / h) * num(L.scale, 1);
      return { s: +k.toFixed(4), dx: +((b[0] + b[2] / 2) * W - mx).toFixed(2), dy: +((b[1] + b[3] / 2) * F - my).toFixed(2), ox: +mx.toFixed(2), oy: +my.toFixed(2) };
    }
    var top = (num(L.safeTop, DEFAULTS.safeTop) + (header ? num(L.headerH, DEFAULTS.headerH) : 0)) * H, bottom = num(L.safeBottom, DEFAULTS.safeBottom) * H;
    var safeH = Math.max(1, bottom - top), cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    var s = 1;
    if (L.fit === 'fill') s = Math.min(num(L.fillW, 0.94) * W / w, safeH / h), s = Math.max(num(L.minScale, 0.7), Math.min(num(L.maxScale, 1.5), s));
    s *= num(L.scale, 1);
    var target = L.center != null ? num(L.center, 0.54) * H : (top + bottom) / 2;
    var dy = target - cy + num(L.dy, 0) * H;
    var m = (1 - num(L.fillW, 0.94)) / 2 * W, left = cx - w * s / 2, right = cx + w * s / 2, dx = 0;
    if (left < m) dx = m - left; else if (right > W - m) dx = W - m - right;
    if (right - left > W - 2 * m) dx = W / 2 - cx;
    dx += num(L.dx, 0) * W;
    return { s: +s.toFixed(4), dx: +dx.toFixed(2), dy: +dy.toFixed(2), ox: +cx.toFixed(2), oy: +cy.toFixed(2) };
  }
  // where a settled box ends up (for checks)
  function place(box, t) {
    var f = function (v, o) { return o + (v - o) * t.s; };
    return { x0: f(box.x0, t.ox) + t.dx, x1: f(box.x1, t.ox) + t.dx, y0: f(box.y0, t.oy) + t.dy, y1: f(box.y1, t.oy) + t.dy };
  }
  var api = { DEFAULTS: DEFAULTS, solve: solve, place: place, check: function (L) {
    var errs = [], ok = { fit: ['fill', 'center', 'none'] };
    if (L == null) return errs;
    if (typeof L !== 'object' || Array.isArray(L)) return ['layout must be an object'];
    Object.keys(L).forEach(function (k) {
      if (!(k in DEFAULTS)) errs.push('layout.' + k + ' is not a layout option (' + Object.keys(DEFAULTS).join(', ') + ')');
      else if (k === 'at') { if (L[k] != null && !(Array.isArray(L[k]) && L[k].every(function (v) { return +v >= 0 && +v <= 1; }))) errs.push('layout.at is a list of fractions of the scene (0 to 1) to measure at'); }
      else if (k === 'box') { if (L[k] != null && !(Array.isArray(L[k]) && L[k].length === 4 && L[k].every(function (v) { return isFinite(+v); }) && L[k][2] > 0 && L[k][3] > 0)) errs.push('layout.box is [x, y, width, height], shares of the frame'); }
      else if (k === 'main') { if (L[k] != null && typeof L[k] !== 'string') errs.push('layout.main is a selector'); }
      else if (k === 'fit') { if (ok.fit.indexOf(L[k]) < 0 && L[k] !== false) errs.push('layout.fit is fill, center or none'); }
      else if (L[k] != null && !isFinite(+L[k])) errs.push('layout.' + k + ' is a number');
    });
    return errs;
  } };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MotionLayout = api;
})(typeof window !== 'undefined' ? window : this);
