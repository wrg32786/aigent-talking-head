// No camera move the plan did not ask for (lap2: the camera pushed in on the face while a page filled the top half, and nobody asked). A shot's framing is
// asked for when the reference's framing is copied there (cut.json refShots), when its line's treatment moves the camera (a punch-in on a turn, a focus zoom,
// a zoom or whip into it), when the camera plan or the B-roll brain's plan put it there (a segment with "camera" or "brainPunch"), or when the person set it
// (a segment with "asked"). Anything tighter than that is a push-in nobody asked for. While a page fills the top half nothing pushes in on the face at all,
// whoever asked.
// In:  lines [{ n, a, b, said, moves: bool }] on the reel clock, cut ({ segs: [{ in, out, pad, zoom, camera, asked, brainPunch }], refShots, inserts })
// Out: drift(lines, cut) [{ seg, at, end, zoom, base, n, said, why }]; fix(cut, drifts) the cut with those segments back on their own framing, and plain lines
'use strict';
const OVER = 1.03, SPLITS = ['top', 'frame'];
const r2 = x => +(+x).toFixed(2);
function spans(cut) { let t = 0; return (cut.segs || []).map((s, i) => { const a = t; t += (+s.out - (+s.in || 0)) + (+s.pad || 0); return { i, a, b: t, s }; }); }
// the framing the reference asks for at t, or 1 (the take as it is)
const baseAt = (cut, a, b) => { const r = (cut.refShots || []).filter(x => x && +x.end > a && +x.start < b).sort((p, q) => (Math.min(b, q.end) - Math.max(a, q.start)) - (Math.min(b, p.end) - Math.max(a, p.start)))[0]; return r && +r.zoom > 0 ? +r.zoom : 1; };
function drift(lines, cut) {
  const out = [], pages = (cut.inserts || []).filter(x => x && !x.skip && SPLITS.includes(x.place) && (x.page || x.card) && +x.dur > 0);
  for (const { i, a, b, s } of spans(cut)) {
    const z = +s.zoom || 1, base = baseAt(cut, a, b); if (z <= base * OVER) continue;
    const on = lines.filter(L => L.b > a && L.a < b), L = on.sort((p, q) => (Math.min(b, q.b) - Math.max(a, q.a)) - (Math.min(b, p.b) - Math.max(a, p.a)))[0] || null;
    const page = pages.find(x => +x.at < b && +x.at + +x.dur > a);
    if (page) { out.push({ seg: i, at: r2(Math.max(a, +page.at)), end: r2(Math.min(b, +page.at + +page.dur)), zoom: z, base, n: L ? L.n : null, said: L ? L.said : '', why: 'a page fills the top half then, and the camera pushes in on the face under it' }); continue; }
    if (s.cadence || s.camera || s.asked || s.brainPunch || (L && L.moves)) continue;
    out.push({ seg: i, at: r2(a), end: r2(b), zoom: z, base, n: L ? L.n : null, said: L ? L.said : '', why: `the camera pushes in to ${Math.round(z * 100)}% there, and nothing in the plan asks for a move on that line` });
  }
  return out;
}
function fix(cut, ds) {
  const log = [];
  for (const d of ds) { const s = cut.segs[d.seg]; if (!s || s.asked) continue; s.zoom = d.base; log.push(`camera: the push-in at ${d.at.toFixed(1)} s is taken out (${d.why})`); }
  return { cut, log };
}
module.exports = { drift, fix, spans, OVER };
