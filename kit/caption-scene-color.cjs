// Measure each caption against its shot at the 20th percentile. Prefer a readable band for
// the full line. A tight edge shadow helps when the reference ink still falls below 3:1.
// In:  the folder of a draft or render (cut.json, captions.js, the clips), the inks of its captions and the line they stand on; a reader
//      (band_ink.py by default) that gives the 20th percentile contrast of each colour for each band
// Out: captions.js: the caption flips (split where it helps), "inkDark" [[start, end]] for the dark ink, a measured band or a minimal edge shadow with
//      contrastRead on a line no ink can carry; lines for the log that say which words and why
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), R = require('./rules.cjs'), SPL = require('./split.cjs'), BW = require('./boost-windows.cjs');
const LIMIT = { floor: 3, band: 70, width: 0.6, words: 2, seconds: 0.75 };
const HEX = /^#[0-9a-f]{6}$/i, rgb = h => [1, 3, 5].map(i => parseInt(String(h).slice(i, i + 2), 16)), hex = v => '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('');
// the colour the overlay's dark ink puts on screen for an ink: invert(1), then hue-rotate(180deg) (the CSS filter matrix at 180 degrees)
const HUE = [[-0.574, 1.43, 0.144], [0.426, 0.43, 0.144], [0.426, 1.43, -0.856]];
const dark = c => { const v = rgb(c).map(x => 255 - x); return hex(HUE.map(r => r[0] * v[0] + r[1] * v[1] + r[2] * v[2])); };
const r3 = x => +(+x).toFixed(3);

// what is under the caption line at time t: the clip, its time and the band of it to read, for kit/band_ink.py
function pictureAt(cut, t, y) {
  const B = LIMIT.band, w = Math.round(1080 * LIMIT.width), ins = (cut.inserts || []).filter(x => x && !x.skip && +x.dur > 0 && t >= +x.at && t < +x.at + +x.dur && x.place !== 'pip').pop();
  if (ins && !ins.file) return null; // a card made later, or a frame: not read here (a framed backdrop has its own ink, kit/split.cjs lightBg)
  // a flicker holds full frame after its strobe (kit/broll-places.cjs); bands round you are not read
  if(ins?.nativeFrame && (!ins.place || ins.place==='full')){
    const framing=require('./insert-framing.cjs'), H=cut.frame?.h||1920;
    const {panel:framedPanel,room,surface}=framing.geometry(ins.nativeFrame,1080,H,ins.nativeFrame.subject,ins.fit==='whole');
    if(framing.video(ins) && (framedPanel?.landscape || surface)){
      const panel=surface ? {...surface,sw:Math.round(surface.sw),sh:Math.round(surface.sh),dy:0} : framedPanel;
      const width=Math.min(w,panel.fw), h=Math.min(B,panel.fh), cy=H*(room[1]+room[3]/2);
      return {file:ins.file,t:(+ins.in||0)+t-ins.at,size:[panel.sw,panel.sh],split:true,
        rect:[panel.x+Math.max(0,Math.min(panel.fw-width,1080*(room[0]+room[2]/2)-(1080-panel.fw+width)/2)),panel.y+cy-panel.dy-h/2,width,h]};
    }
  }
  if (ins && (!ins.place || ins.place === 'full' || ins.place === 'flicker')) return { file: ins.file, t: (+ins.in || 0) + t - +ins.at, size: [1080, 1920], rect: [540 - w / 2, y - B / 2, w, B] };
  if (ins && ins.place !== 'top') return null;
  if (ins) { // the captions stand on the line the split leaves for them, on the B-roll in the panel (shortcut: the panel's clip read as cover, a run shown whole reads a little off)
    const g = SPL.layout(ins, null, { mask: !!cut.mask, frame: cut.frame || null }), p = g.panel;
    return { file: ins.file, t: (+ins.in || 0) + t - +ins.at, size: [p.w, p.h], rect: [p.w / 2 - w / 2, g.capY - p.y - B / 2, w, B], split: true };
  }
  const g = R.timeline(cut).segs.find(x => t >= x.start && t < x.end); if (!g || !g.s.file) return null;
  // the zoom and punch of the shot (kit/assemble.cjs: the window (1 - 1/zoom) x punch from the top left) put another part of the clip there
  const s = g.s, z = Math.max(1, +s.zoom || 1), px = s.punchX ?? 0.5, py = s.punchY ?? R.PUNCH.y, at = (q, c) => (q + (z - 1) * c) / z;
  const h = Math.max(2, B / z), ww = w / z;
  return { file: s.file, t: (+s.in || 0) + t - g.start, size: [1080, 1920], rect: [at(0.5, px) * 1080 - ww / 2, at(y / 1920, py) * 1920 - h / 2, ww, h] };
}
// the parts of a line between the cuts of the picture, each with the times it is read at
function parts(f, cuts) {
  const a = +f.start, b = +f.end, at = [a, ...cuts.filter(c => c > a + 0.05 && c < b - 0.05).sort((x, y) => x - y), b], out = [];
  for (let i = 1; i < at.length; i++) { const p = at[i - 1], q = at[i], d = q - p; out.push({ a: r3(p), b: r3(q), ts: d > 1.5 ? [p + d * 0.3, p + d * 0.7] : [p + d / 2] }); }
  return out;
}
// the kit's own Python, with numpy (kit/reel.cjs finds it the same way)
const ROOT = path.dirname(__dirname), PY = () => process.env.PYTHON || [path.join(ROOT, '.venv', 'Scripts', 'python.exe'), path.join(ROOT, '.venv', 'bin', 'python')].find(f => fs.existsSync(f)) || 'python3';
function bandInk(reads, colours, build) {
  if (!reads.length) return [];
  const req = { colours, reads: reads.map(r => ({ ...r, file: path.resolve(build, r.file) })) };
  try { return JSON.parse(execFileSync(PY(), [path.join(__dirname, 'band_ink.py')], { input: JSON.stringify(req), encoding: 'utf8', maxBuffer: 1 << 24, env: { ...process.env, PYTHONUTF8: '1' } })).p20; } catch { return reads.map(() => null); }
}
// what each part needs: 'as' (it reads as the look draws it), 'dark' (the dark ink reads), 'shade' (neither does), or null (not read).
// inks: the colours of the line as drawn; own: the look is ours, so the ink may turn dark. read(reads, colours) -> [[p20 of each colour] or null]
function plan(caps, cut, { inks, y, own = true, bottom = 1600 }, read) {
  const cuts = BW.cutsOf(cut), lines = (caps.flips || []).filter(f => f && f.mode === 0 && (f.contrastRead != null || (f.shadow == null && f.contrast == null)) && f.style !== 'pill');
  const jobs = lines.map(f => ({ f, parts: parts(f, cuts).map(p => ({ ...p, reads: p.ts.map(t => pictureAt(cut, t, (f.y || y))) })) }));
  const reads = jobs.flatMap(j => j.parts.flatMap(p => p.reads.filter(Boolean))), colours = [...inks, ...inks.map(dark)], got = read(reads, colours);
  let k = 0;
  for (const j of jobs) for (const p of j.parts) {
    const rs = p.reads.map(r => (r ? got[k++] : null)).filter(Boolean); if (!rs.length) { p.need = null; continue; }
    const worst = from => Math.min(...rs.map(r => Math.min(...r.slice(from, from + inks.length))));
    p.as = +worst(0).toFixed(2); p.dark = +worst(inks.length).toFixed(2); p.split = p.reads.some(r => r && r.split);
    p.need = p.as >= LIMIT.floor ? 'as' : own && p.dark >= LIMIT.floor ? 'dark' : 'shade';
  }
  // Keep one stable band for the entire line. An authored position or a panel
  // already has a layout. Only move when every sampled frame reads there.
  const probes = [];
  for (const job of jobs) {
    if (job.f.lock || job.f.y || job.parts.some(p => !p.need || p.split) || !job.parts.some(p => p.need === 'shade')) continue;
    for (const dy of [-96, 96, -192, 192]) {
      const band = y + dy;
      if (band < 1920 * .55 || band > bottom) continue;
      const reads = job.parts.flatMap(p => p.ts.map(t => pictureAt(cut,t,band)));
      if (reads.every(Boolean)) probes.push({job, band, reads});
    }
  }
  const values = probes.length ? read(probes.flatMap(p => p.reads), colours) : [];
  let offset = 0;
  for (const p of probes) {
    const scores = values.slice(offset, offset += p.reads.length);
    if (p.job.band || scores.length !== p.reads.length || !scores.every(v => v && Math.min(...v.slice(0, inks.length)) >= LIMIT.floor)) continue;
    p.job.band = p.band;
    for (const part of p.job.parts) part.need = 'as';
  }
  return jobs;
}
// a line cut at t: the words said before it and after it, each piece with its own bold word
function cutLine(f, t) {
  const ws = f.words || [], i = ws.findIndex(w => +w[0] >= t - 1e-6); if (i <= 0 || i >= ws.length) return null;
  const piece = (l, a, b, from) => { const g = { ...f, start: r3(a), end: r3(b), words: l, text: l.map(w => w[2]).join(' ') };
    if (Array.isArray(f.hero)) { const h = f.hero.map(x => x - from).filter(x => x >= 0 && x < l.length); if (h.length) g.hero = h; else delete g.hero; }
    else if (typeof f.hero === 'string' && !l.some(w => String(w[2]).toLowerCase().includes(f.hero.toLowerCase()))) delete g.hero;
    if (g.hero == null) { const h = require('./script-sense/index.cjs').captionHero(l.map(w => w[2])); if (h) g.hero = [h.i]; }
    return g; };
  return [piece(ws.slice(0, i), f.start, t, 0), piece(ws.slice(i), t, f.end, i)];
}
const fits = g => (g.words || []).length >= LIMIT.words && g.end - g.start >= LIMIT.seconds;
// the plan into the captions: returns the lines for the log
function apply(caps, jobs) {
  const said = [], dark = [], out = [];
  for (const f of caps.flips || []) { if (f && f.contrastRead != null) { delete f.contrastY; delete f.shadow; delete f.contrast; delete f.contrastRead; } } // the draft's own treatment is read again
  const job = new Map(jobs.map(j => [j.f, j]));
  for (const f of caps.flips || []) {
    const j = job.get(f); if (!j) { out.push(f); continue; }
    if (j.band) { f.contrastY = j.band; f.contrastRead = Math.min(...j.parts.map(p => p.as)); said.push(`"${f.text}" moves to a clearer band at ${j.band} px`); }
    const ps = j.parts.filter(p => p.need); if (!ps.length) { out.push(f); continue; }
    // pieces: consecutive parts that want the same, split off where they change and each piece is long enough
    let pieces = [{ g: f, ps: [] }];
    for (const p of ps) { const cur = pieces[pieces.length - 1]; const prev = cur.ps[cur.ps.length - 1];
      if (prev && prev.need !== p.need) { const two = cutLine(cur.g, p.a); if (two && fits(two[0]) && fits(two[1])) { cur.g = two[0]; pieces.push({ g: two[1], ps: [p] }); said.push(`"${f.text}" is split at ${p.a.toFixed(2)} s, where the picture changes and so does its ink`); continue; } }
      cur.ps.push(p); }
    for (const { g, ps: qs } of pieces) {
      out.push(g); const words = `"${g.text}"`;
      if (qs.some(p => p.need === 'shade')) { const w = Math.min(...qs.map(p => p.as)); Object.assign(g, { shadow: 'minimal', contrast: 0, contrastRead: w }); said.push(`${words} gets a tight edge shadow: no ink reads there (${w}:1 at the 20th percentile${qs.some(p => p.split) ? ', on the split panel' : ''})`); }
      else for (const p of qs) if (p.need === 'dark') { dark.push([p.a, p.b]); said.push(`${words} is in dark ink from ${p.a.toFixed(2)} to ${p.b.toFixed(2)} s: ${p.dark}:1 there, the look's ink ${p.as}:1${p.split ? ' (on the split panel)' : ''}`); }
    }
  }
  caps.flips = out;
  const merged = dark.sort((a, b) => a[0] - b[0]).reduce((l, w) => { const z = l[l.length - 1]; if (z && w[0] <= z[1] + 1e-3) z[1] = Math.max(z[1], w[1]); else l.push([...w]); return l; }, []);
  if (merged.length) caps.inkDark = merged; else delete caps.inkDark;
  return said;
}
// a draft is done, or a render starts. inks and y: the look's (kit/caption-contrast.cjs works them out)
function into(build, options, read = (reads, colours) => bandInk(reads, colours, build)) {
  const capF = path.join(build, 'captions.js'), cutF = path.join(build, 'cut.json'); if (!fs.existsSync(capF) || !fs.existsSync(cutF)) return [];
  const cut = JSON.parse(fs.readFileSync(cutF, 'utf8'));
  require('./insert-framing.cjs').prepare(cut,build);
  const caps = R.readCaptions(capF), had = JSON.stringify(caps), said = apply(caps, plan(caps,cut,options,read));
  if (JSON.stringify(caps) !== had) fs.writeFileSync(capF, 'window.CAPTIONS=' + JSON.stringify(caps, null, 1) + ';\n');
  return said;
}
function backingRow(shown, caps) {
  const at = shown.captionBackings ?? (caps.flips || []).filter(f => f.mode === 0 && f.contrast > 0).map(f => ({at:f.start,word:f.text,extraPx:require('./text-ink.cjs').patchPad}));
  return {id:'caption backing within ink',ok:!at.some(f => f.extraPx > 4),at,fix:'Use a clear band or a tight shadow on the letters.'};
}
module.exports = { backingRow, LIMIT, dark, pictureAt, parts, plan, cutLine, apply, into, bandInk };
