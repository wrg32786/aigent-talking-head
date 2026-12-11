// The end card: the ask becomes the last card of the reel, inside the render, the storyboard, the quick preview and
// every size, not a card joined on after it. Higgsfield 6.2: "is the call to action: end card, with the click on the last word". Lap3d (2026-12-05): a card that
// came in up to LEAD before the last word covered the face while the person still talked, and it wrote the spoken words on itself, so the ask word stood twice
// (SUCCESS on the held title and on the card). So the card lands after the ask's last word (LAND), it says the ask once (split: the verb on the button, the
// rest big: "Comment SUCCESS" is SUCCESS over a Comment button; the plan or the person can set both), its button presses PRESS_AT after it lands, it holds
// SECONDS (2 to 4 s in all), and the reel runs that much longer (cut.json tail), the voice untouched. The held ask title hands over when it lands. It fills the frame in the
// reel's own colors and fonts, with a light sweep in, the ask big and the button under it; in a 4:5 or square export it lays itself out in that frame.
// What was looked at (2026-12-05): hyperframes (Apache-2.0) cta-close, cta-lockup and logo-brand-close for the beats of a closing card; only their timing is used.
// In:  the flip (captions.js mode 39 scene end-card: start, end, text, button, at the click), the time, and from the page: bg, text, accent colors, the display
//      and second fonts, frame (the export's frame: y0, h, safe); for the cut: its spoken length and the card's end; for verify: captions and the reel's length
// Out: draw(ctx, flip, t, page); tail(spoken, end, was) the cut's tail; verb(text) the button's word; split(said) { text, button }, the ask once; fitButton(measure,
//      max) its width and size; check(caps, seconds) the plain reason a render misses the card in its plan, or null
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.EndCard = make(); })(this, () => {
  const SECONDS = 2.3, LEAD = 1.2, LAND = 0.04, PRESS_AT = 0.6, IN = 0.25, SWEEP = 0.5, PRESS = 0.16; // it lands LAND after the ask's last word and stays SECONDS; LEAD: how early it once came
  const VERB = /\b(join|comment|follow|start|subscribe|tap|click|grab|get|book|sign up|download|try|dm)\b/i;
  // the verb of the ask: one of VERB, else the ask's own first word when more follows it ("Check the link", item 5 of fx26 run 2b: never a fixed "Go"); Go for no ask
  const lead = s => String(s || '').replace(/^(and|so|then|just|now|please)\s+/i, '').replace(/[.,;:!]+$/, '').trim(), cap = w => w[0].toUpperCase() + w.slice(1).toLowerCase();
  const own = s => { const m = /^(\p{L}[\p{L}'’]+)\s+\S/u.exec(lead(s)); return m ? { index: 0, 0: m[1], 1: m[1] } : null; };
  const verb = text => { const m = VERB.exec(String(text || '')) || own(text); return m ? cap(m[1]) : 'Go'; };
  // the ask once: its verb on the button, the rest big ("Comment SUCCESS" is SUCCESS; "join our growing bread club" is OUR GROWING BREAD CLUB over Join)
  const split = said => { const s = lead(said), m = VERB.exec(s) || own(s), rest = m ? (s.slice(0, m.index) + s.slice(m.index + m[0].length)).replace(/^\s*(for|to|on|in|the|and)?\s+/i, '').trim() : ''; return { text: rest || s, button: verb(s) }; };
  const tail = (spoken, end, was) => +Math.max(was == null ? 0.3 : +was, end - spoken).toFixed(3);
  // the button is as wide as its word ("Comment" in a wide face ran past a fixed pill), and the word shrinks only when the widest button is too narrow.
  // measure(px): the word's width at that size
  const fitButton = (measure, max, px = 56) => { let w = measure(px); while (w + 100 > max && px > 30) { px -= 4; w = measure(px); } return { w: Math.max(360, Math.min(max, w + 100)), px }; };
  // the end card: the drawn one, or a card made with studio_make_scene end: true (kit/word-edits.cjs marks its flip endCard)
  const isCard = f => !!f && f.mode === 39 && (f.scene === 'end-card' || f.endCard === true);
  function check(caps, seconds) {
    const c = ((caps && caps.flips) || []).find(isCard); if (!c) return null;
    return +seconds + 0.1 >= +c.end ? null : `the end card of the plan ends at ${(+c.end).toFixed(2)} s, but the video ends at ${(+seconds).toFixed(2)} s: render it again so the card is in it`;
  }
  // the words in two lines at most, as big as fit
  const lines = (ctx, text, font, max, px) => { let size = px; for (;;) { ctx.font = font(size); const ws = String(text).split(/\s+/), L = [''];
    for (const w of ws) { const t = L[L.length - 1] ? `${L[L.length - 1]} ${w}` : w; if (ctx.measureText(t).width <= max || !L[L.length - 1]) L[L.length - 1] = t; else L.push(w); }
    if (L.length <= 2 && L.every(l => ctx.measureText(l).width <= max) || size < 40) return { L, size }; size *= 0.9; } };
  function draw(ctx, c, t, P) {
    const o = c[4] || {}, dt = t - c[0], a = Math.min(1, Math.max(0, dt / IN)); if (a <= 0) return;
    const F = P.frame && P.frame.reframed ? P.frame : { y0: 0, h: 1920, safe: (P.frame && P.frame.safe) || { top: 220, bottom: 420, left: 60, right: 120 } };
    const top = F.y0 + F.safe.top, bottom = F.y0 + F.h - F.safe.bottom, left = F.safe.left + 30, width = 1080 - left - F.safe.right - 30, mid = (top + bottom) / 2;
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = P.bg; ctx.fillRect(0, 0, 1080, 1920);
    if (dt < SWEEP) { const x = -400 + (dt / SWEEP) * 1880, g = ctx.createLinearGradient(x - 220, 0, x + 220, 0); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(255,255,255,0.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, 1920); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    if (o.brand) { ctx.font = P.small(44); ctx.fillStyle = P.muted || P.text; ctx.fillText(String(o.brand).toUpperCase(), 540, top + 70); }
    const said = String(o.text || '').replace(/^(and|so|then|just|now)\s+/i, ''), { L, size } = lines(ctx, said[0] ? said[0].toUpperCase() + said.slice(1) : '', P.font, width, 120);
    ctx.font = P.font(size); ctx.fillStyle = P.text; L.forEach((l, i) => ctx.fillText(l, 540, mid - (L.length - 1) * size * 0.55 + i * size * 1.1 - size * 0.2));
    // the button, pressed on the last word of the ask
    const label = String(o.button || verb(said)), B = fitButton(px => { ctx.font = P.small(px); return ctx.measureText(label).width; }, width);
    const press = o.at != null && t >= o.at && t < o.at + PRESS ? 0.9 : 1, bw = B.w, bh = 120, by = mid + size * 0.9 + 40;
    ctx.save(); ctx.translate(540, by + bh / 2); ctx.scale(press, press); P.rr(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2); ctx.fillStyle = P.accent; ctx.fill();
    ctx.font = P.small(B.px); ctx.fillStyle = P.bg; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, 4); ctx.restore();
    if (o.at != null && t >= o.at && t < o.at + 0.6) { const k = (t - o.at) / 0.6; ctx.strokeStyle = P.accent; ctx.globalAlpha = a * (1 - k); ctx.lineWidth = 6; P.rr(ctx, 540 - bw / 2 - k * 40, by - k * 40, bw + k * 80, bh + k * 80, bh / 2 + k * 40); ctx.stroke(); }
    ctx.restore();
  }
  return { draw, tail, verb, split, check, isCard, fitButton, SECONDS, LEAD, LAND, PRESS_AT };
});
