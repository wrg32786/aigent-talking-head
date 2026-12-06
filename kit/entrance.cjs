// How a big word comes on (Higgsfield section 9, the animation vocabulary): the slam of a hero word is fully there from its first frame and only settles in scale,
// from SLAM_FROM to 1 over SLAM_FRAMES on the arrival curve, so the arrival is the hit. A slam that started at 1.3 or 1.7 had a first frame wider than the screen
// (Higgsfield 16), and an overshoot of 1.5 read as bouncy: the overshoot curve is OVERSHOOT (0.22, 1.22, 0.36, 1), and a script word gets none.
// Plain numbers in and out, so it runs in the overlay's page (kit/overlay-files.mjs brings it) and in a test.
// In:  dt, the seconds since the word came on (and fps, the reel's frames a second)
// Out: slam(dt, fps) { scale, alpha }; ease(x) the arrival curve; over(x, script) the overshoot curve (none on a script word); bezier(x1, y1, x2, y2)(x); SLAM_FROM,
//      SLAM_FRAMES, ARRIVE, OVERSHOOT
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
  return { slam, ease, over, bezier, SLAM_FROM, SLAM_FRAMES, ARRIVE, OVERSHOOT };
});
