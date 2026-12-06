// A typed chat line (brief26 A1): a chat box where the line someone types comes in letter by letter as it is said, the send button pressed as it ends, then
// the box goes. The letters follow the voice, not a fixed cadence: typing starts on the first word of the phrase and the last letter lands on the last word's
// start (kit/word-onset times, handed over by kit/word-edits.cjs as "typed"). Drawn by the page itself, like the iris (kit/scenes.cjs BUILT typed-chat,
// kit/overlay.html DRAWS); its colors are white and grey and the reel's accent, its font the reel's second face.
// What was looked at (2026-12-05): hyperframes (Apache-2.0) typed-prompt and chat-message for the box, the caret and the send press; remotion-dev/typewriter
// (MIT) for typing by slicing the text by frame. Their code is GSAP and React timelines; only the timing ideas are used here.
// In:  the flip (captions.js mode 39: start, end, text, typed [word starts], x, y, w, h as fractions), the time, and from the page: rr (a rounded box path),
//      font(px) (the reel's second face), accent (the reel's accent color), shadow (its lift), face(t) (the face then, { x0, y0, x1, y1 }, or null)
// Where: under the face when it fits above the captions (BOTTOM), else above the head, never on the face
// Out: shown(flip, t) how many letters show; draw(ctx, flip, t, page) draws it
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.TypedChat = make(); })(this, () => {
  const ONE = 0.25, PRESS = 0.14, LEAVE = 0.18, BOTTOM = 1290, TOP = 260, GAP = 30; // one word types in a quarter second; the press; the way out; the room
  // where the box stands: as the flip has it, moved under the face, or above it when under it would reach the captions
  const placeY = (y, h, z) => (!z || y > z.y1 + GAP || y + h < z.y0 - GAP ? y : z.y1 + GAP + h <= BOTTOM ? z.y1 + GAP : Math.max(TOP, z.y0 - GAP - h));
  const words = o => String((o && o.text) || '').trim().split(/\s+/).filter(Boolean);
  // the times typing starts and ends: the first word's start, the last word's start (a single word types in ONE)
  const span = (o, start) => { const T = (Array.isArray(o.typed) ? o.typed : []).map(Number).filter(Number.isFinite), a = T.length ? T[0] : start; return [a, T.length > 1 ? T[T.length - 1] : a + ONE]; };
  function shown(o, t) { const text = words(o).join(' '), [a, z] = span(o, +o.start || 0); return t <= a ? 0 : t >= z ? text.length : Math.floor((text.length * (t - a)) / Math.max(0.01, z - a)); }
  function draw(ctx, c, t, P) {
    const o = c[4] || {}, text = words(o).join(' '), [, z] = span(o, c[0]), end = c[1], W = 1080, H = 1920, x = (o.x ?? 0.08) * W, w = (o.w ?? 0.7) * W, h = (o.h ?? 0.07) * H, y = placeY((o.y ?? 0.575) * H, h, P.face ? P.face(t) : null);
    const into = Math.min(1, (t - c[0]) / 0.18), out = Math.max(0, Math.min(1, (end - t) / LEAVE)), a = Math.max(0, Math.min(into, out)); if (a <= 0) return;
    const n = shown({ ...o, start: c[0] }, t), r = h / 2, b = h * 0.72, pad = h * 0.42, press = t >= z && t < z + PRESS ? 0.86 : 1;
    ctx.save(); ctx.globalAlpha = a; ctx.translate(0, (1 - a) * 24);
    const box = () => P.rr(ctx, x, y, w, h, r); if (P.shadow) P.shadow(box, h / 140); box(); ctx.fillStyle = '#ffffff'; ctx.fill();
    // the line, shrunk to fit beside the button, and the caret after it: solid while typing, blinking before and after
    let px = h * 0.42; ctx.font = P.font(px); const room = w - pad * 2 - b - h * 0.2; while (px > 18 && ctx.measureText(text).width > room) { px *= 0.92; ctx.font = P.font(px); }
    ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = '#1c1c1e'; const s = text.slice(0, n); ctx.fillText(s, x + pad, y + h / 2);
    const typing = t > span(o, c[0])[0] && t < z; if (typing || Math.floor((t - c[0]) * 2) % 2 === 0) { ctx.fillStyle = '#6e6e73'; ctx.fillRect(x + pad + ctx.measureText(s).width + 3, y + h / 2 - px * 0.55, Math.max(2, px * 0.07), px * 1.1); }
    // the send button, pressed as the line ends
    const bx = x + w - pad * 0.35 - b / 2, by = y + h / 2; ctx.save(); ctx.translate(bx, by); ctx.scale(press, press); ctx.beginPath(); ctx.arc(0, 0, b / 2, 0, Math.PI * 2); ctx.fillStyle = P.accent || '#1c1c1e'; ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(2, b * 0.09); ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, b * 0.22); ctx.lineTo(0, -b * 0.22); ctx.moveTo(-b * 0.17, -b * 0.05); ctx.lineTo(0, -b * 0.22); ctx.lineTo(b * 0.17, -b * 0.05); ctx.stroke(); ctx.restore();
    ctx.restore();
  }
  return { shown, draw, span, placeY, ONE };
});
