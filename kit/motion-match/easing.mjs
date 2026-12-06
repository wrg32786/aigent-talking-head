// motion-match/easing: which easing is this? Fit a measured series to named easings, and diff two series.
// Ported from reanimate's easing.ts (https://github.com/NiazMorshed2007/reanimate, MIT, Copyright (c) 2026 Niaz Morshed;
// see kit/motion-match/LICENSE-reanimate.txt). Rewritten for Node with no dependencies.
//
//   EASINGS                                   name -> (t 0..1) -> progress
//   fit(series, { floor }?)                   series is [[t_ms, value], ...] in time order
//        -> { samples, start, end, change, delayMs, visibleDurationMs, overshootPct, family, verdict, bestFits[] } or null (too few samples)
//        family: 'linear' | 'ease-out' | 'ease-in' | 'ease-in-out' | 'spring' | 'none' (the kind a person would say)
//        bestFits: [{ name, rmse, durationMs }] best first; rmse < 0.03 is a good fit, under 0.08 approximate
//   compareSeries(a, b)                       -> { maxAbsDiff, meanAbsDiff, sameFamily } both series from t = 0 at their trigger
const bez = (x1, y1, x2, y2) => t => {
  let lo = 0, hi = 1, u = t;
  for (let i = 0; i < 30; i++) { u = (lo + hi) / 2; const x = 3 * (1 - u) ** 2 * u * x1 + 3 * (1 - u) * u ** 2 * x2 + u ** 3; if (x < t) lo = u; else hi = u; }
  return 3 * (1 - u) ** 2 * u * y1 + 3 * (1 - u) * u ** 2 * y2 + u ** 3;
};
export const EASINGS = {
  'linear': t => t,
  'ease': bez(0.25, 0.1, 0.25, 1), 'ease-in': bez(0.42, 0, 1, 1), 'ease-out': bez(0, 0, 0.58, 1), 'ease-in-out': bez(0.42, 0, 0.58, 1),
  'material standard': bez(0.4, 0, 0.2, 1), 'material emphasized': bez(0.2, 0, 0, 1),
  'easeOutExpo': bez(0.16, 1, 0.3, 1), 'easeOutQuint': bez(0.22, 1, 0.36, 1), 'easeOutCubic': bez(0.33, 1, 0.68, 1), 'easeOutQuart': bez(0.25, 1, 0.5, 1), 'easeOutQuad': bez(0.5, 1, 0.89, 1),
  'easeInOutCubic': bez(0.65, 0, 0.35, 1), 'easeInOutQuint': bez(0.83, 0, 0.17, 1), 'easeInOutExpo': bez(0.87, 0, 0.13, 1), 'easeInOutQuart': bez(0.76, 0, 0.24, 1), 'easeInOutQuad': bez(0.45, 0, 0.55, 1),
  'easeInCubic': bez(0.32, 0, 0.67, 0), 'easeInExpo': bez(0.7, 0, 0.84, 0), 'easeOutBack': bez(0.34, 1.56, 0.64, 1), 'easeInOutBack': bez(0.68, -0.6, 0.32, 1.6),
  'easeOutCirc': bez(0.075, 0.82, 0.165, 1),
};
const familyOf = name => (name === 'linear' ? 'linear' : /Back/.test(name) ? 'spring' : /InOut|in-out|ease$|standard|emphasized/.test(name) ? 'ease-in-out' : /Out|out/.test(name) ? 'ease-out' : /In|in/.test(name) ? 'ease-in' : 'ease-in-out');

export function fit(series, { floor = 0.002 } = {}) {
  if (!Array.isArray(series) || series.length < 4) return null;
  const t0 = series[0][0], start = series[0][1], end = series[series.length - 1][1], range = end - start;
  if (!range) return { samples: series.length, start, end, change: 0, delayMs: 0, visibleDurationMs: 0, overshootPct: 0, family: 'none', verdict: 'no motion', bestFits: [] };
  const eps = Math.max(Math.abs(range) * 0.01, floor);
  let first = series.findIndex(([, v]) => Math.abs(v - start) > eps), last = series.length - 1;
  for (let i = series.length - 1; i > 0; i--) if (Math.abs(series[i][1] - end) > eps) { last = Math.min(series.length - 1, i + 1); break; }
  if (first < 1) first = 1;
  const base = series[first - 1][0], delayMs = base - t0, durMs = series[last][0] - base;
  const over = Math.max(0, (Math.max(...series.map(([, v]) => (v - start) * Math.sign(range))) - Math.abs(range)) / Math.abs(range));
  const fitFrom = (bi, dur) => { // the duration is free (1x to 2x what is visible): long tails fall under the 1% floor
    const b0 = series[bi][0], raw = series.slice(bi).map(([t, v]) => [t - b0, (v - start) / range]), out = [];
    for (const [name, fn] of Object.entries(EASINGS)) {
      let best = { rmse: Infinity, durationMs: dur };
      for (let k = 1; k <= 2.0001; k += 0.05) {
        const d = dur * k, pts = raw.filter(([t]) => t <= d * 1.05);
        const err = Math.sqrt(pts.reduce((s, [t, y]) => s + (fn(Math.min(1, Math.max(0, t / d))) - y) ** 2, 0) / pts.length);
        if (err < best.rmse) best = { rmse: err, durationMs: Math.round(d) };
      }
      out.push({ name, rmse: +best.rmse.toFixed(4), durationMs: best.durationMs });
    }
    return out.sort((a, b) => a.rmse - b.rmse);
  };
  // two readings: the move starts where it first changes (a delay, then the curve), or at the first sample (a slow start is part of an ease-in)
  let fits = [], delay = delayMs;
  if (durMs > 0) {
    fits = fitFrom(first - 1, durMs);
    if (first - 1 > 0) { const whole = fitFrom(0, series[last][0] - t0); if (whole[0].rmse < fits[0].rmse - 0.01) { fits = whole; delay = 0; } }
  }
  const top = fits[0], family = over > 0.02 ? 'spring' : top ? familyOf(top.name) : 'none';
  return { samples: series.length, start: +start.toFixed(3), end: +end.toFixed(3), change: +range.toFixed(3), delayMs: Math.round(delay), visibleDurationMs: Math.round(durMs), overshootPct: +(over * 100).toFixed(1), family,
    verdict: over > 0.02 ? 'spring-like (overshoots)' : top ? `${top.name} over ~${top.durationMs} ms${top.rmse < 0.03 ? ' (good fit)' : top.rmse < 0.08 ? ' (approximate)' : ' (poor fit)'}` : 'no motion', bestFits: fits.slice(0, 5) };
}

// both series have t = 0 at their trigger: compared at the same t, nearest sample
export function compareSeries(a, b) {
  if (!a.length || !b.length) return { maxAbsDiff: null, meanAbsDiff: null, sameFamily: false };
  const at = (s, t) => { let best = s[0]; for (const p of s) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p; return best[1]; };
  const d = a.map(([t, v]) => Math.abs(at(b, t) - v)), fa = fit(a), fb = fit(b);
  return { maxAbsDiff: +Math.max(...d).toFixed(4), meanAbsDiff: +(d.reduce((s, x) => s + x, 0) / d.length).toFixed(4), sameFamily: !!fa && !!fb && fa.family === fb.family, families: [fa && fa.family, fb && fb.family] };
}
