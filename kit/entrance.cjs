// How a big word comes on (Higgsfield section 9, the animation vocabulary): the slam of a hero word is fully there from its first frame and only settles in scale,
// from SLAM_FROM to 1 over SLAM_FRAMES on the arrival curve, so the arrival is the hit. A slam that started at 1.3 or 1.7 had a first frame wider than the screen
// (Higgsfield 16), and an overshoot of 1.5 read as bouncy: the overshoot curve is OVERSHOOT (0.22, 1.22, 0.36, 1), and a script word gets none.
// Shared by solo, lockup and spoken phrase titles in the preview and render.
// In: seconds since the word arrived, its line and size, the canvas and its visible bounds.
// Out: slam(dt, fps) { scale, alpha }; ease(x) the arrival curve; over(x, script) the overshoot curve (none on a script word); bezier(x1, y1, x2, y2)(x); SLAM_FROM,
//      SLAM_FRAMES, ARRIVE, OVERSHOOT. inside() keeps moving ink inside the visible bounds. typed() advances a title caret by whole words.
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.Entrance = make(); })(this, () => {
  const SLAM_FROM = 1.16, SLAM_FRAMES = 6, ARRIVE = [0.2, 0.7, 0.1, 1], OVERSHOOT = [0.22, 1.22, 0.36, 1];
  // a CSS cubic-bezier as a function of x in 0..1: y at the t whose x it is (Newton, then halving where it stalls)
  function bezier(x1, y1, x2, y2) {
    const X = t => 3 * x1 * t * (1 - t) ** 2 + 3 * x2 * t * t * (1 - t) + t ** 3, Y = t => 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3, dX = t => 3 * x1 * (1 - t) ** 2 + 6 * (x2 - x1) * t * (1 - t) + 3 * (1 - x2) * t * t;
    return x => { if (x <= 0) return 0; if (x >= 1) return 1; let t = x; for (let i = 0; i < 8; i++) { const d = dX(t); if (Math.abs(d) < 1e-6) break; t -= (X(t) - x) / d; } if (t < 0 || t > 1 || Math.abs(X(t) - x) > 1e-4) { let a = 0, b = 1; t = x; for (let i = 0; i < 40; i++) { if (X(t) < x) a = t; else b = t; t = (a + b) / 2; } } return Y(t); };
  }
  const ease = bezier(...ARRIVE), overshoot = bezier(...OVERSHOOT);
  const over = (x, script = false) => (script ? ease(x) : overshoot(x));
  const slam = (dt, fps = 24) => ({ scale: SLAM_FROM - (SLAM_FROM - 1) * ease(Math.max(0, Math.min(1, dt * fps / SLAM_FRAMES))), alpha: dt >= 0 ? 1 : 0 });
  // Apply the entrance about the middle of the complete word or line. The typesetter owns its position and ink.
  function move(ctx, mode, dt, line, size, { expo, elastic, spring, shear = true }) {
    const progress = (duration, delay = 0) => Math.max(0, Math.min(1, (dt - delay) / duration));
    if (mode === 'none') return;
    if (mode === 'stagger-rise' || mode === 'blur-rise') {
      const blur = mode === 'blur-rise';
      const q = blur ? expo(progress(.45)) : expo(progress(.32, line * .08));
      ctx.globalAlpha *= q;
      if (blur) ctx.filter = `blur(${((1-q)*22).toFixed(1)}px)`;
      ctx.translate(0, (1 - q) * size * (blur ? .9 : .42));
    } else if (mode === 'slide-left') {
      const q = expo(progress(.4, line * .06));
      ctx.globalAlpha *= Math.min(1, q * 3);
      ctx.translate((1 - q) * 900, 0);
      if (shear) ctx.transform(1, 0, -(1 - q) * .35, 1, 0, 0);
    } else if (mode === 'drop') {
      const q = Math.min(1.06, spring(dt - line * .08, 2.4, .42));
      ctx.globalAlpha *= progress(.08, line * .08);
      ctx.translate(0, -(1 - q) * size * .8);
    } else if (mode === 'flip') {
      const q = progress(.4, line * .08);
      ctx.globalAlpha *= Math.min(1, q * 4);
      ctx.scale(1, Math.max(.02, Math.cos((1 - over(q)) * Math.PI/2)));
    } else {
      let scale;
      if (mode === 'slam') {
        scale = slam(dt).scale;
        if (dt < .5) ctx.translate(Math.exp(-12*dt) * Math.sin(dt*70) * 14, 0);
      } else if (mode === 'elastic') {
        scale = elastic(progress(.7));
        ctx.globalAlpha *= progress(.08);
      } else {
        scale = Math.max(.01, over(progress(.32)));
        ctx.globalAlpha *= progress(.05);
      }
      ctx.scale(scale, scale);
    }
  }

  function typed(text, count) {
    // The caret advances to the end of a word on its first keystroke.
    while (count > 0 && count < text.length && !/\s/.test(text[count - 1]) && !/\s/.test(text[count])) count++;
    return text.slice(0, count);
  }

  // Fit the transformed ink before painting it. Bounds are in the canvas's device space,
  // including when the judge draws a scaled sample. No clipping or changes to the font's proportions.
  function inside(ctx, text, x, y, bounds, fit) {
    const m = ctx.getTransform(), ink = ctx.measureText(text);
    const points = [x - ink.actualBoundingBoxLeft, x + ink.actualBoundingBoxRight].flatMap(u =>
      [y - ink.actualBoundingBoxAscent, y + ink.actualBoundingBoxDescent].map(v => m.transformPoint({x:u, y:v})));
    const xs = points.map(p => p.x), ys = points.map(p => p.y);
    const l = Math.min(...xs), r = Math.max(...xs), t = Math.min(...ys), b = Math.max(...ys);
    if (bounds.column && fit) {
      const k = fit([{x0:l,x1:r,y0:t,y1:b}],bounds,bounds.column);
      if (k) ctx.setTransform(m.a*k.s,m.b*k.s,m.c*k.s,m.d*k.s,(m.e-k.cx)*k.s+k.cx+k.dx,(m.f-k.cy)*k.s+k.cy+k.dy);
      return;
    }
    const scale = Math.min(1, (bounds.x1 - bounds.x0) / (r-l || 1), (bounds.y1 - bounds.y0) / (b-t || 1));
    const dx = Math.max(bounds.x0 - l*scale, Math.min(0, bounds.x1 - r*scale));
    const dy = Math.max(bounds.y0 - t*scale, Math.min(0, bounds.y1 - b*scale));
    ctx.setTransform(m.a*scale, m.b*scale, m.c*scale, m.d*scale, m.e*scale+dx, m.f*scale+dy);
  }
  // Give the opening words a short stagger. A word already up keeps its earlier
  // onset. A typed entrance advances on the same schedule, one complete word at a time.
  function opening(tokens, count) {
    for (const k of tokens) {
      if (k.i >= count) continue;
      const at = .08 * k.i / Math.max(1, count - 1);
      k.a = Math.min(k.a, at - .18);
      k.ta = Math.min(k.ta, at);
    }
  }
  return { opening, move, typed, inside, slam, ease, over, bezier, SLAM_FROM, SLAM_FRAMES, ARRIVE, OVERSHOOT };
});
