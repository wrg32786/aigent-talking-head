// Motion runtime: the one script on a motion track page (kit/motion/engine.cjs builds the page). window.seek(t) puts
// every scene in its state at t seconds, from the steps in window.__ANIM; nothing runs on a clock, so a frame at t is
// always the same picture (headless Chrome takes one screenshot per frame, kit/motion/render.mjs).
(function () {
  var A = window.__ANIM || {}, scenes = [].slice.call(document.querySelectorAll('.scene'));
  var E = {
    linear: function (k) { return k; }, in: function (k) { return k * k * k; }, out: function (k) { return 1 - Math.pow(1 - k, 3); },
    inout: function (k) { return k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; },
    back: function (k) { var c = 1.9, d = c + 1; return 1 + d * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); },
    expo: function (k) { return k >= 1 ? 1 : 1 - Math.pow(2, -10 * k); },
    spring: function (k) { return k >= 1 ? 1 : 1 - Math.exp(-6 * k) * Math.cos(k * Math.PI * 2.4); },
    elastic: function (k) { return k <= 0 ? 0 : k >= 1 ? 1 : Math.pow(2, -10 * k) * Math.sin((k * 10 - .75) * (2 * Math.PI / 3)) + 1; }
  };
  var DEF = { opacity: 1, x: 0, y: 0, scale: 1, sx: 1, sy: 1, rotate: 0, blur: 0, clip: 1, clipY: 1 };
  // per scene: elements, each with its tween segments per prop, its text and count steps and its class switches
  var plan = {};
  scenes.forEach(function (sc) {
    var id = sc.id.slice(3), steps = A[id] || [], els = new Map();
    function slot(el) { if (!els.has(el)) els.set(el, { props: {}, text: [], count: [], cls: [], base: { text: el.textContent } }); return els.get(el); }
    steps.forEach(function (st, i) {
      var nodes; try { nodes = sc.querySelectorAll(st.sel); } catch (e) { nodes = []; }
      [].forEach.call(nodes, function (el, j) {
        var s = slot(el), at = +st.at + (st.stagger ? j * st.stagger : 0), dur = Math.max(0.001, +st.dur || 0.3);
        if (st.to || st.from) {
          var keys = Object.keys(Object.assign({}, st.from || {}, st.to || {}));
          keys.forEach(function (p) { (s.props[p] = s.props[p] || []).push({ at: at, dur: dur, from: st.from && st.from[p] != null ? +st.from[p] : null, to: st.to && st.to[p] != null ? +st.to[p] : null, ease: E[st.ease] || E.out, i: i }); });
        }
        if (st.text != null) s.text.push({ at: at, dur: +st.dur || 0.8, text: String(st.text) });
        if (st.count) s.count.push({ at: at, dur: +st.dur || 1, a: +st.count[0], b: +st.count[1], pre: st.prefix || '', suf: st.suffix || '', dec: +st.decimals || 0 });
        if (st.add) s.cls.push({ at: at, add: st.add });
        if (st.remove) s.cls.push({ at: at, remove: st.remove });
      });
    });
    els.forEach(function (s) {
      Object.keys(s.props).forEach(function (p) {
        var segs = s.props[p].sort(function (a, b) { return a.at - b.at || a.i - b.i; }), prev = DEF[p];
        segs.forEach(function (g) { if (g.from == null) g.from = prev; if (g.to == null) g.to = g.from; prev = g.to; });
      });
      s.text.sort(function (a, b) { return a.at - b.at; }); s.cls.sort(function (a, b) { return a.at - b.at; });
      s.baseCls = null;
    });
    // the scene's body goes in one layer (everything but the header), which the layout rule can move and scale
    var lay = document.createElement('div'); lay.className = 'lay'; lay.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0';
    [].slice.call(sc.children).forEach(function (c) { if (!(c.classList.contains('hdr') || c.classList.contains('prog') || c.hasAttribute('data-fixed'))) lay.appendChild(c); });
    sc.appendChild(lay);
    var LY = {}; try { LY = JSON.parse(sc.dataset.layout || '{}'); } catch (e) {}
    plan[id] = { lay: lay, L: LY, fit: null, el: sc, start: +sc.dataset.start, end: +sc.dataset.end, els: els, frames: [].slice.call(sc.querySelectorAll('img.mf-frames')) };
  });
  function val(segs, t) {
    if (t < segs[0].at) return segs[0].from;
    var g = segs[0];
    for (var i = 0; i < segs.length; i++) if (segs[i].at <= t) g = segs[i]; else break;
    var k = Math.min(1, Math.max(0, (t - g.at) / g.dur));
    return g.from + (g.to - g.from) * g.ease(k);
  }
  function apply(P, t) {
    P.els.forEach(function (s, el) {
      var v = {};
      for (var p in s.props) v[p] = val(s.props[p], t);
      if (Object.keys(s.props).length) {
        var tf = '';
        if (v.x != null || v.y != null) tf += 'translate(' + (v.x || 0) + 'px,' + (v.y || 0) + 'px) ';
        if (v.rotate != null) tf += 'rotate(' + v.rotate + 'deg) ';
        if (v.scale != null) tf += 'scale(' + v.scale + ') ';
        if (v.sx != null || v.sy != null) tf += 'scale(' + (v.sx == null ? 1 : v.sx) + ',' + (v.sy == null ? 1 : v.sy) + ') ';
        el.style.transform = tf;
        if (v.opacity != null) el.style.opacity = Math.max(0, Math.min(1, v.opacity));
        if (v.blur != null) el.style.filter = v.blur > 0.05 ? 'blur(' + v.blur + 'px)' : '';
        if (v.clip != null || v.clipY != null) { var c = v.clip == null ? 1 : v.clip, cy = v.clipY == null ? 1 : v.clipY; el.style.clipPath = 'inset(0 ' + ((1 - c) * 100).toFixed(2) + '% ' + ((1 - cy) * 100).toFixed(2) + '% 0)'; }
      }
      if (s.text.length) {
        var tx = null;
        s.text.forEach(function (x) { if (t >= x.at) { var n = Math.round(x.text.length * Math.min(1, (t - x.at) / x.dur)); tx = x.text.slice(0, n); } });
        el.textContent = tx == null ? '' : tx;
        el.classList.toggle('typing', tx != null && s.text.some(function (x) { return t >= x.at && t < x.at + x.dur + 0.4; }));
      }
      if (s.count.length) {
        var cv = null;
        s.count.forEach(function (x) { if (t >= x.at) { var k = Math.min(1, (t - x.at) / x.dur); k = 1 - Math.pow(1 - k, 3); cv = x.pre + (x.a + (x.b - x.a) * k).toFixed(x.dec) + x.suf; } });
        if (cv != null) el.textContent = cv; else el.textContent = s.count[0].pre + s.count[0].a.toFixed(s.count[0].dec) + s.count[0].suf;
      }
      if (s.cls.length) {
        if (s.baseCls == null) s.baseCls = el.className;
        var on = {};
        s.cls.forEach(function (x) { if (t >= x.at) { if (x.add) on[x.add] = 1; if (x.remove) on[x.remove] = 0; } });
        s.cls.forEach(function (x) { var c = x.add || x.remove; el.classList.toggle(c, !!on[c] || (s.baseCls.split(/\s+/).indexOf(c) >= 0 && on[c] !== 0)); });
      }
    });
  }
  var pending = [];
  window.seek = function (t) {
    pending = [];
    for (var id in plan) {
      var P = plan[id], vis = t >= P.start && t < P.end;
      P.el.style.display = vis ? 'block' : 'none';
      if (!vis) continue;
      var lt = t - P.start;
      apply(P, lt);
      P.lay.style.transformOrigin = P.fit ? P.fit.ox + 'px ' + P.fit.oy + 'px' : '';
      P.lay.style.transform = P.fit ? 'translate(' + P.fit.dx + 'px,' + P.fit.dy + 'px) scale(' + P.fit.s + ')' : '';
      P.frames.forEach(function (img) {
        var n = Math.floor((lt - (+img.dataset.at || 0)) * +img.dataset.fps), cnt = +img.dataset.count || 1;
        if (n < 0) { img.style.visibility = 'hidden'; return; }
        n = Math.min(cnt - 1, n); img.style.visibility = 'visible';
        var src = img.dataset.frames + '/' + String(n + 1).padStart(4, '0') + '.png';
        if (img.getAttribute('src') !== src) { img.setAttribute('src', src); pending.push(img.decode().catch(function () {})); }
      });
    }
    return pending.length ? Promise.all(pending).then(function () { return true; }) : true;
  };
  // the layout rule: measure each scene's settled body (text and painted boxes, as the picture shows them at a few
  // moments late in the scene), then place it with MotionLayout.solve (layout.cjs)
  function painted(el, cs) {
    if (el.tagName === 'IMG' || el.tagName === 'CANVAS') return true;
    var a = function (c) { var m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 0; var p = m[1].split(','); return p.length > 3 ? +p[3] : 1; };
    if (a(cs.backgroundColor) > 0.03 || (cs.backgroundImage && cs.backgroundImage !== 'none')) return true;
    return parseFloat(cs.borderTopWidth) > 0 && a(cs.borderTopColor) > 0.03;
  }
  // a text line's visible height: the cap height down to the deepest descender it has, not the font's full line box
  var cv = document.createElement('canvas').getContext('2d');
  function ink(q, cs, text) {
    try {
      cv.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      var H = cv.measureText('H'), g = cv.measureText('g'), up = H.actualBoundingBoxAscent, dn = /[gjpqy,;()\/|]/.test(text) ? g.actualBoundingBoxDescent : 0;
      if (!(up > 0)) return q;
      var base = q.top + (q.height - (H.fontBoundingBoxAscent + H.fontBoundingBoxDescent)) / 2 + H.fontBoundingBoxAscent;
      return { left: q.left, right: q.right, top: base - up, bottom: base + dn };
    } catch (e) { return q; }
  }
  function measure(P) {
    var W = innerWidth, H = innerHeight, b = null;
    var cur = null;   // the element whose pixels these are: its clipping ancestors (overflow hidden) cut the rect
    function add(r) {
      for (var n = cur && cur.parentElement; n && n !== P.lay.parentElement; n = n.parentElement) {
        var c = getComputedStyle(n);
        if (n !== P.lay && (c.overflowX !== 'visible' || c.overflowY !== 'visible')) { var k = n.getBoundingClientRect(); r = { left: Math.max(r.left, k.left), right: Math.min(r.right, k.right), top: Math.max(r.top, k.top), bottom: Math.min(r.bottom, k.bottom) }; }
      }
      var x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(W, r.right), y1 = Math.min(H, r.bottom);
      if (x1 - x0 < 2 || y1 - y0 < 2 || (x1 - x0) * (y1 - y0) > 0.9 * W * H) return;
      var nm = cur ? (cur.className && cur.className.baseVal === undefined ? String(cur.className) : cur.tagName).trim().split(/\s+/).slice(0, 2).join('.') || cur.tagName : '?';
      if (!b) { b = { x0: x0, y0: y0, x1: x1, y1: y1, e: { x0: nm, y0: nm, x1: nm, y1: nm } }; return; }
      if (x0 < b.x0) { b.x0 = x0; b.e.x0 = nm; } if (y0 < b.y0) { b.y0 = y0; b.e.y0 = nm; } if (x1 > b.x1) { b.x1 = x1; b.e.x1 = nm; } if (y1 > b.y1) { b.y1 = y1; b.e.y1 = nm; }
    }
    function visible(el) {
      var o = 1;
      for (var n = el; n && n !== P.lay; n = n.parentElement) { var c = getComputedStyle(n); if (c.display === 'none' || c.visibility === 'hidden') return false; o *= parseFloat(c.opacity); }
      return o > 0.3;
    }
    var only = P.L && P.L.main ? P.lay.querySelector(P.L.main) : null;
    [].forEach.call(only ? [only] : P.lay.querySelectorAll('*'), function (el) {
      if (el.closest('svg') && el.tagName !== 'svg') return;
      var cs = getComputedStyle(el); if (!visible(el)) return; cur = el;
      if (el.tagName === 'svg' || painted(el, cs)) add(el.getBoundingClientRect());
      [].forEach.call(el.childNodes, function (n) { if (n.nodeType === 3 && n.textContent.trim()) { var r = document.createRange(); r.selectNodeContents(n); [].forEach.call(r.getClientRects(), function (q) { add(ink(q, cs, n.textContent)); }); } });
    });
    return b;
  }
  // text that must stay under a width: data-fit="<px>" shrinks the font until its widest line is that wide or less
  function fitText() {
    [].forEach.call(document.querySelectorAll('[data-fit]'), function (el) {
      var sc = el.closest('.scene'), shown = sc.style.display; sc.style.display = 'block';
      // a fixed element (data-fixed, a header) is outside the layout layer: there is no layer to straighten for it
      var lay = el.closest('.lay') || { style: {} }, tf = lay.style.transform; lay.style.transform = '';
      var max = +el.getAttribute('data-fit'), base = parseFloat(getComputedStyle(el).fontSize), w = 0;
      [].forEach.call(el.childNodes, function (n) { if (n.nodeType === 3) { var r = document.createRange(); r.selectNodeContents(n); [].forEach.call(r.getClientRects(), function (q) { w = Math.max(w, q.width); }); } });
      if (w > max) el.style.fontSize = (base * max / w).toFixed(2) + 'px';
      lay.style.transform = tf; sc.style.display = shown;
    });
  }
  function fitAll() {
    var W = innerWidth, H = innerHeight;
    for (var id in plan) {
      var P = plan[id], L = P.L || {}; P.fit = null; P.box = null;
      var u = null, at = L.at || [0.55, 0.75, 0.92];
      at.forEach(function (f) {
        window.seek(P.start + f * (P.end - P.start)); var b = measure(P);
        if (b) { if (!u) u = b; else { ['x0', 'y0'].forEach(function (k) { if (b[k] < u[k]) { u[k] = b[k]; u.e[k] = b.e[k]; } }); ['x1', 'y1'].forEach(function (k) { if (b[k] > u[k]) { u[k] = b[k]; u.e[k] = b.e[k]; } }); } }
      });
      P.box = u; P.fit = u && (L.box || (L.fit && L.fit !== 'none')) ? MotionLayout.solve(u, L, W, H, !!L.header) : null;
    }
    window.__FIT = Object.keys(plan).map(function (id) { return { id: id, box: plan[id].box, fit: plan[id].fit }; });
  }
  // every font the page declares is loaded first (a font used only inside a scene that is not showing yet would
  // otherwise load late, and the first measure and frame would use the fallback)
  window.MOTION_READY = Promise.all(Array.from(document.fonts).map(function (f) { return f.load().catch(function () {}); })).then(function () { return document.fonts.ready; }).then(function () { fitText(); fitAll(); window.seek(0); return true; });
})();
