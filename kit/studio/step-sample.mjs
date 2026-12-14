// The live sample on every step ("Your video so far"): a few seconds of the person's own video with their picks.
// ffmpeg makes the picture small and fast (kit/assemble.cjs with SAMPLE_SCALE and SAMPLE_FAST on a clipped copy of
// cut.json); the page draws the words live with kit/overlay.html and the job's own captions.js, so words cost nothing.
//   GET /api/sample?step=<id>[&at=<seconds>]  -> { status, url, t0, dur, parts, overlay, words }
//   GET /api/sample/file/<sig>.mp4            the sample picture
//   GET /api/sample/overlay/<file>            overlay.html and the files it loads, for the open video
// Never blocks the server: the build is a child process with a timeout, one at a time per video, newest wins.
import { createHash } from 'crypto';
import { spawn } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, isAbsolute, join, relative, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import * as LIVE from './preview.mjs';
import * as MEDIA from './media.mjs';
import * as OF from '../overlay-files.mjs';
import { copiesStyle } from './reference.mjs';
import { ownCall, NOT_OWN } from './own-call.mjs'; // a sample starts a render: the page's or the agent's ask only

const require = createRequire(import.meta.url);
const R = require('../rules.cjs');
const K = require('../packs.cjs');
const LK = require('../look.cjs');
const ASSEMBLE = join(dirname(dirname(fileURLToPath(import.meta.url))), 'assemble.cjs');

export const DUR = 6, KEEP = 12, TIMEOUT = 25000, SCALE = '360x640';
const r3 = x => +(+x).toFixed(3);
const playable = x => x && x.file && !x.skip;
// the end of the last segment (the tail is left out of samples)
const lenOf = cut => { const s = R.timeline(cut).segs; return s.length ? s[s.length - 1].end : 0; };

// Which seconds best show a step's choice. ctx: { flips (captions.js), at (a time inside the chosen B-roll shot) }.
// Returns { t0, dur, parts: [{ t0, dur }] } on the reel's clock, or null (Render plays the finished file).
// Review has up to three parts played back to back: the hook, the best B-roll shot and the ending.
export function windowOf(cut, ctx = {}, step) {
  const len = lenOf(cut);
  if (step === 'render' || !(len > 0)) return null;
  const W = (t0, dur = DUR) => { const d = Math.min(dur, len); return { t0: r3(Math.max(0, Math.min(t0, len - d))), dur: r3(d) }; };
  const ins = (cut.inserts || []).filter(playable).slice().sort((a, b) => a.at - b.at);
  const takeover = ins.find(x => !x.place || x.place === 'full') || ins[0];
  let parts = [W(0)];
  if (step === 'cut') { const seam = R.timeline(cut).seams[0]; if (seam != null) parts = [W(seam - 2)]; }
  else if (step === 'text') {
    // the window with the most titles and graphics (a plain caption has mode 0 or none)
    const marks = (ctx.flips || []).filter(f => f && f.mode).map(f => +f.start).sort((a, b) => a - b);
    let best = 0;
    for (const m of marks) { const w = W(m - 0.5), n = marks.filter(x => x >= w.t0 && x < w.t0 + w.dur).length; if (n > best) { best = n; parts = [w]; } }
  } else if (step === 'broll') {
    const x = (ctx.at != null && ins.find(i => ctx.at >= i.at - 0.01 && ctx.at < i.at + i.dur)) || takeover;
    if (x) parts = [W(x.at - 1.5, Math.max(5, Math.min(8, +x.dur + 3)))];
  } else if (step === 'music') { if (ins[0]) parts = [W(ins[0].at - 2)]; }
  else if (step === 'review') {
    if (len <= 15) parts = [W(0, len)];
    else {
      const hook = W(0, 5), end = W(len - 5, 5), mid = takeover ? W(takeover.at - 1, 5) : W(len / 2 - 2.5, 5);
      parts = [hook, ...(mid.t0 >= hook.dur && mid.t0 + mid.dur <= end.t0 ? [mid] : []), end];
    }
  }
  return { t0: parts[0].t0, dur: r3(parts.reduce((a, p) => a + p.dur, 0)), parts };
}

// A copy of cut.json clipped to the parts and shifted so the sample starts at 0. Never changes the cut it is given.
// dir: the build folder, so file paths still resolve when assemble runs somewhere else.
// The words layers, masks and the 4:5 frame are left out: the page draws words, and samples use no person mask.
// shortcut: a slow push restarts at the clip edge and split b-roll uses no face track, fine for a sample.
export function sampleCut(cut, parts, dir = '') {
  const C = structuredClone(cut), TL = R.timeline(C), PZ = C.punch === true ? R.PUNCH.zoom : (+C.punch || 0);
  const abs = f => (dir && typeof f === 'string' && f && !isAbsolute(f) ? resolve(dir, f) : f);
  const out = { ...C, segs: [], inserts: [], hits: [], sfx: {}, sfxHits: [], tail: 0, punch: 0 };
  for (const k of ['overlay', 'titles', 'panels', 'mask', 'person', 'headMask', 'frame', 'dropHits']) delete out[k];
  let off = 0;
  parts.forEach((p, n) => {
    const a = p.t0, b = p.t0 + p.dur, sh = t => r3(t - a + off), inside = t => t >= a && t < b;
    let first = true;
    for (const { i, start, end, s } of TL.segs) {
      const x0 = Math.max(a, start), x1 = Math.min(b, end), body = start + (s.pad || 0); // the picture starts after the pad
      if (x1 - x0 < 0.05) continue;
      // the punch toggle goes by segment number, so it is written onto each segment before the numbers change
      const seg = { ...s, file: abs(s.file), in: r3(s.in + Math.max(0, x0 - body)), out: r3(s.out - (end - x1)), pad: r3(Math.max(0, Math.min(body, x1) - x0)), zoom: s.zoom != null ? +s.zoom : 1 + (PZ && i % 2 === 1 ? PZ : 0) };
      if (seg.out - seg.in < 0.05) seg.out = r3(seg.in + 0.05);
      if (s.lut) seg.lut = abs(s.lut);
      // only the reel's real first frame fades in, and only a whole cut keeps its transition
      if (!(i === 0 && x0 === 0)) seg.fadeIn = 0;
      if (x0 > start || (first && n > 0)) { delete seg.transition; delete seg.transitionDur; }
      out.segs.push(seg); first = false;
    }
    for (const s of (C.inserts || []).filter(playable)) {
      const y0 = Math.max(a, +s.at), y1 = Math.min(b, +s.at + +s.dur), late = y0 > +s.at + 0.01, early = y1 < +s.at + +s.dur - 0.01;
      // a part that starts or stops in the middle of a shot has neither its way in nor its way out
      if (y1 - y0 >= 0.1) out.inserts.push({ ...(s.place === 'frame' ? LK.frameOf(s, LK.paint(dir)) : {}), ...s, file: abs(s.file), at: sh(y0), dur: r3(y1 - y0), in: r3(+(s.in || 0) + y0 - s.at), ...(late ? { cutIn: undefined } : {}), ...(early ? { cutOut: undefined } : {}), ...(s.fx ? { fx: { ...s.fx, ...(late ? { in: undefined, glitch: undefined } : {}), ...(early ? { out: undefined } : {}) } } : {}) });
    }
    for (const h of [...(C.hits || []), ...(C.dropHits || [])]) if (inside(h[0])) out.hits.push([sh(h[0]), h[1]]);
    for (const [k, list] of Object.entries(C.sfx || {})) for (const h of R.sfxHits(list)) if (inside(h.t)) (out.sfx[k] = out.sfx[k] || []).push(h.g != null ? [sh(h.t), h.g] : sh(h.t));
    for (const h of Array.isArray(C.sfxHits) ? C.sfxHits : []) if (inside(+h.t)) out.sfxHits.push({ ...h, t: sh(+h.t) });
    off = r3(off + Math.min(b, lenOf(C)) - a);
  });
  if (out.bed) { out.bedStart = r3(+(C.bedStart || 0) + parts[0].t0); if (!R.isBed(out.bed)) out.bed = abs(out.bed); }
  if (C.sounds) out.sounds = Object.fromEntries(Object.entries(C.sounds).map(([k, s]) => [k, { ...s, file: abs(s.file) }]));
  return out;
}

// One name per picture: the clipped cut (cuts, zooms, finish, inserts, sounds, music) and anything else that changes
// the pixels (the size, each file's date). Captions are not in it, so a words-only change never encodes.
export const sigOf = (sample, extra = null) => createHash('sha1').update(JSON.stringify({ v: 1, sample, extra })).digest('hex').slice(0, 20);

// the Look's part of the picture that a pick changes before the next draft: the finish and the music bed
export function lookOf(s) {
  let p = null; try { if (s.pack) p = K.toPreset(K.load(s.pack)); } catch {}
  const bed = (s.music || {}).bed, picks = s.picks || {};
  // your own theme and font come before the Look's, as in a draft (core.mjs runArgs); a copied reference sets the font until you pick one
  const theme = (picks.theme && picks.theme.allow[0]) || (p ? p.theme : null), mine = ((picks.font && picks.font.allow) || []).filter(f => f !== 'theme');
  const copied = copiesStyle(s.reference) || (!!s.styleLook && !(s.reference && s.reference.mode !== 'off' && s.reference.extracted));
  const fonts = mine.length && !(copied && !s.fontLock) ? mine.join(',') : p ? p.fonts : null;
  // your uploaded music stays: the Look's track never replaces it
  return { pack: s.pack || null, finish: p ? p.finish || (p.finishPool || [])[0] || null : null, bed: bed === 'none' ? false : R.isBed(bed) ? bed : null, packBed: bed !== 'upload' && p && R.isBed(p.bed) ? p.bed : null, theme, fonts };
}
export function applyLook(sample, look) {
  // a Look picked after the draft (or before any draft): its finish on every piece and its music
  const fresh = !!look.pack && look.pack !== sample.pack;
  if (fresh && look.finish) { sample.finish = look.finish; for (const g of sample.segs) delete g.finish; }
  if (look.bed === false) delete sample.bed;
  else if (look.bed || (fresh && look.packBed)) sample.bed = look.bed || look.packBed;
  return sample;
}

// ---------- the build: a child process, never the server's own thread ----------
const running = new Map(), failed = new Set(), slow = new Set();
// shortcut: on Windows only the assembler is stopped, its ffmpeg ends by itself; use taskkill /T if that ever hangs
const stop = child => { try { if (process.platform === 'win32') child.kill(); else process.kill(-child.pid, 'SIGKILL'); } catch {} };
export const statusOf = (key, sig, file) => (file && existsSync(file) ? 'ready' : running.has(key) && running.get(key).sig === sig ? 'building' : 'missing');
function prune(dir) {
  try { const fs_ = readdirSync(dir).filter(f => f.endsWith('.mp4')).map(f => ({ f, t: statSync(join(dir, f)).mtimeMs })).sort((a, b) => b.t - a.t);
    for (const x of fs_.slice(KEEP)) rmSync(join(dir, x.f), { force: true }); } catch {}
}
// Resolves true when dest was written. key: one build at a time per video; a new sig stops the older build.
export function build(key, sig, sample, dest, { timeout = TIMEOUT, scale = SCALE } = {}) {
  const cur = running.get(key);
  if (cur && cur.sig === sig) return cur.done;
  if (cur) { cur.old = true; stop(cur.child); }
  const work = mkdtempSync(join(tmpdir(), 'step-sample-')), tmp = join(work, 'out.mp4');
  writeFileSync(join(work, 'cut.json'), JSON.stringify(sample));
  const child = spawn(process.execPath, [ASSEMBLE, tmp], { cwd: work, stdio: 'ignore', detached: process.platform !== 'win32', env: { ...process.env, SAMPLE_SCALE: scale, SAMPLE_FAST: '1', MASK_WARNED: '1' } });
  const me = { sig, child, old: false };
  const timer = setTimeout(() => { me.late = true; stop(child); }, timeout);
  me.done = new Promise(done => {
    let ended = false;
    const end = code => { if (ended) return; ended = true; clearTimeout(timer);
      if (running.get(key) === me) running.delete(key);
      let ok = false;
      try { if (code === 0 && existsSync(tmp)) { mkdirSync(dirname(dest), { recursive: true }); copyFileSync(tmp, dest + '.part'); renameSync(dest + '.part', dest); ok = true; prune(dirname(dest)); } } catch {}
      // a build that ran out of time (a busy machine) gets one more try; any other failure, or a second timeout, is final
      if (!ok && !me.old) (me.late && !slow.has(sig) ? slow : failed).add(sig);
      try { rmSync(work, { recursive: true, force: true }); } catch {}
      done(ok); };
    child.on('close', end); child.on('error', () => end(1));
  });
  running.set(key, me);
  return me.done;
}

// ---------- the routes ----------
const stamp = f => { try { const st = statSync(f); return [st.size, Math.round(st.mtimeMs)]; } catch { return null; } };
// what to sample: the current draft's cut, else the start of the raw take
function sourceOf(ROOT, C, s) {
  const build_ = s.job ? join(ROOT, 'jobs', s.job, 'build') : null, cutF = build_ && join(build_, 'cut.json');
  if (cutF && C.draftIsCurrent(s) && existsSync(cutF)) {
    try { const cut = JSON.parse(readFileSync(cutF, 'utf8')), capF = join(build_, 'captions.js');
      if ((cut.segs || []).length) return { cut, dir: build_, capF: existsSync(capF) ? capF : null, cache: join(build_, 'samples') }; } catch {}
  }
  const rel = (s.footage || [])[0]; if (!rel || !existsSync(resolve(ROOT, rel))) return null;
  let d = 0; try { d = MEDIA.probe(rel).duration || 0; } catch {}
  return { cut: { segs: [{ file: resolve(ROOT, rel), in: 0, out: d > 0 ? Math.min(DUR, d) : DUR }], tail: 0 }, dir: '', capF: null, cache: join(MEDIA.mediaDir(), 'samples') };
}
const last = new Map(); // video and step -> the newest ready sample, shown while the next one builds
const files = new Map(); // sig -> file

export function sampleOf({ ROOT, C }, s, step, at) {
  const none = { status: 'missing', url: null };
  const src = sourceOf(ROOT, C, s); if (!src) return none;
  let flips = []; if (src.capF) { try { flips = R.readCaptions(src.capF).flips || []; } catch {} }
  const win = windowOf(src.cut, { flips, at }, step); if (!win) return none;
  const look = lookOf(s), sample = applyLook(sampleCut(src.cut, win.parts, src.dir), look);
  // the footage proxy decodes faster (same picture and timing, smaller)
  const stamps = [];
  for (const g of [...sample.segs, ...sample.inserts]) {
    stamps.push(stamp(g.file));
    if (sample.segs.includes(g)) { let p = null; try { p = MEDIA.proxyPath(relative(ROOT, g.file).split('\\').join('/')); } catch {} if (p) g.file = p; }
  }
  const sig = sigOf(sample, { scale: SCALE, stamps }), key = s.job || '_', file = join(src.cache, sig + '.mp4'), lk = key + ':' + step;
  files.set(sig, file);
  const url = x => `/api/sample/file/${x}.mp4`;
  const words = src.capF ? `/api/sample/overlay/overlay.html?v=${(stamp(src.capF) || [0, 0])[1]}-${LIVE.keyOf({ colors: { theme: look.theme }, fonts: look.fonts }).slice(-12)}` : null;
  const base = { t0: win.t0, dur: win.dur, parts: win.parts, overlay: words, words: flips.length > 0 };
  let status = statusOf(key, sig, file);
  if (status === 'ready') { last.set(lk, sig); return { status, url: url(sig), ...base }; }
  // tests and CI make no samples unless asked (as the Look samples do)
  const off = (process.env.CI && process.env.STUDIO_STEP_SAMPLE !== '1') || failed.has(sig);
  if (status === 'missing' && !off) { build(key, sig, sample, file); status = 'building'; }
  const old = last.get(lk), oldOk = old && files.get(old) && existsSync(files.get(old));
  return { status: status === 'building' && oldOk ? 'stale' : status, url: oldOk ? url(old) : null, ...base };
}

// the words layer: the real overlay page with the open video's own captions.js; the rest as the live preview serves it
function overlayFile({ ROOT, C }, s, name) {
  if (name === 'captions.js') { const f = s.job && join(ROOT, 'jobs', s.job, 'build', 'captions.js'); return f && existsSync(f) ? { type: 'text/javascript; charset=utf-8', body: readFileSync(f, 'utf8') } : null; }
  // where the B-roll sits in the sample's own picture (no mask, no 4:5 frame), so captions keep off your face and off cards
  if (name === 'lockover.js') { const src = sourceOf(ROOT, C, s); if (src && src.capF) return { type: 'text/javascript; charset=utf-8', body: 'window.LOCKOVER=' + JSON.stringify(OF.lockoverDoc({ ...src.cut, mask: null, frame: null })) + ';\n' }; }
  const look = lookOf(s); let fonts = look.fonts;
  // the look of the draft's words; a theme picked since the draft shows at once. A captions.js with a typo has no words to dress
  if (name === 'look.js') try { const src = sourceOf(ROOT, C, s), th = src && src.capF && join(src.dir, 'theme.js'); if (th) return { type: 'text/javascript; charset=utf-8', body: LIVE.lookJs(R.readCaptions(src.capF), { colors: { theme: look.theme } }, src.cut, !look.theme && existsSync(th) ? LK.themeOf(readFileSync(th, 'utf8')) : undefined) }; } catch {}
  if (!fonts) { try { fonts = R.readCaptions(join(ROOT, 'jobs', s.job, 'build', 'captions.js')).fonts; } catch {} }
  return LIVE.file(LIVE.keyOf({ colors: { theme: look.theme }, fonts: String(fonts || '').split(',')[0] }), name);
}

export async function route(ctx, p, M, u, req, res) {
  if (M !== 'GET' || !p.startsWith('/api/sample')) return false;
  const { C, json, serveFile } = ctx;
  if (p === '/api/sample') { if (!ownCall(req)) { json(res, 403, { error: NOT_OWN }); return true; } const at = u.searchParams.get('at'); json(res, 200, sampleOf(ctx, C.load(), String(u.searchParams.get('step') || 'start'), at != null && at !== '' && isFinite(+at) ? +at : null)); return true; }
  let m = p.match(/^\/api\/sample\/file\/([0-9a-f]{20})\.mp4$/);
  if (m) { const f = files.get(m[1]); if (f && existsSync(f)) serveFile(req, res, f); else json(res, 404, { error: 'not found' }); return true; }
  m = p.match(/^\/api\/sample\/overlay\/([a-z]+\.(?:html|js|css))$/);
  if (m) { const f = overlayFile(ctx, C.load(), m[1]);
    if (!f) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('no such file'); } else { res.writeHead(200, { 'content-type': f.type, 'cache-control': 'no-store' }); res.end(f.body); }
    return true; }
  return false;
}
