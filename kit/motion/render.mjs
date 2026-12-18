// Render a motion track (kit/motion/engine.cjs) to video with headless Chrome: one screenshot per frame, piped
// straight into ffmpeg (no frame files), then the scenes' sounds and an optional music bed mixed under it.
//   node kit/motion/render.mjs --track <name> [--words take-words.json] [--out file.mp4] [--from s --to s] [--fps 30]
//   node kit/motion/render.mjs --track <name> --stills 1.2,3.4,... [--out sheet.jpg]      (a contact sheet of moments)
//   node kit/motion/render.mjs --track <name> --compare <reference.mp4> [--out compare.mp4]  (side by side)
// Only the page's own fonts, icons and the track's frames/ load; every other request is refused.
import { spawn, spawnSync } from 'child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, renameSync } from 'fs';
import { join, dirname, sep, resolve as pres } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { findChrome } from '../chrome.mjs';

const require = createRequire(import.meta.url);
const E = require('./engine.cjs');
const KIT = dirname(dirname(fileURLToPath(import.meta.url)));

export const SOUNDS = {
  pop: 'sfx/pop/11-pop-sticker.mp3', bubble: 'sfx/pop/10-pop-bubble.mp3', hit: 'sfx/hit/02-cinematic-hit-b.mp3', stamp: 'sfx/hit/02-cinematic-hit-b.mp3', boom: 'sfx/boom.wav',
  tick: 'sfx/ui/13-ui-tick.mp3', click: 'sfx/ui/33-ui-mouse-click.mp3', type: 'sfx/ui/35-ui-keyboard-typing.mp3', ding: 'sfx/ui/14-ui-notification.mp3',
  whoosh: 'sfx/whoosh/05-whoosh-fast.mp3', swoosh: 'sfx/whoosh/07-whoosh-whip.mp3', cash: 'sfx/counter/20-cha-ching.mp3', glass: 'sfx/ui/12-ui-click-glass.mp3',
};
export function soundFile(name) {
  const n = String(name || '');
  if (SOUNDS[n]) return join(KIT, SOUNDS[n]);
  if (/^[a-z]+\/[A-Za-z0-9._-]+$/.test(n) && existsSync(join(KIT, 'sfx', n))) return join(KIT, 'sfx', n);
  return null;
}

// which file:// URLs the page may load: the page itself and files under the allowed folders. A URL is first matched by
// its name, with no disk access, so anything else (another folder, a file://host/ share) is refused untouched; then by
// where it really is, links and junctions followed, so a link in frames/ that points out is refused too. The name test
// ignores case on Windows only; the real paths are compared exactly, as the disk spells them, so a folder that differs
// only in case is not the allowed one. The folders themselves are the operator's and are trusted wherever they are
export function fileGuard(page, allowed, realpath = realpathSync.native) {
  const fold = s => (process.platform === 'win32' ? s.toLowerCase() : s), under = (p, dirs) => dirs.some(a => p.startsWith(a.endsWith(sep) ? a : a + sep));
  const real = f => { try { return realpath(f); } catch { return null; } };
  const named = allowed.map(a => fold(pres(a))), self = fold(pres(page)); let reals = null;
  return u => {
    let p; try { p = pres(fileURLToPath(u)); } catch { return false; }
    if (fold(p) !== self && !under(fold(p), named)) return false;
    reals ??= { self: real(page), roots: allowed.map(real).filter(Boolean) };   // looked up once, on the first URL that passes by name
    const x = real(p); return !!x && (x === reals.self || under(x, reals.roots));
  };
}

async function openPage(res, { assetsDir, framesDir, transparent } = {}) {
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none', '--disable-gpu'] });
  const page = await browser.newPage({ viewport: { width: res.w, height: res.h }, deviceScaleFactor: 1 });
  const allowed = [join(KIT, 'fonts'), join(KIT, 'icons'), ...(framesDir ? [framesDir] : [])];
  const html = E.page(res, { assetsDir, transparent, frameUrl: n => pathToFileURL(join(framesDir || '/nonexistent', n)).href });
  const tmp = join(framesDir ? dirname(framesDir) : KIT, `.motion-page-${process.pid}.html`);
  writeFileSync(tmp, html);
  const may = fileGuard(tmp, allowed);
  await page.route('**/*', r => { const u = r.request().url(); if (u.startsWith('data:') || (u.startsWith('file://') && may(u))) return r.continue(); return r.abort(); });
  const errs = []; page.on('pageerror', e => errs.push(e.message));
  await page.goto(pathToFileURL(tmp).href);
  await page.evaluate(() => window.MOTION_READY);
  return { browser, page, errs, cleanup: async () => { try { await browser.close(); } catch {} rmSync(tmp, { force: true }); } };
}

// the sounds and music under the panel, as one audio file (null when silent)
export function mixAudio(res, out, { from = 0, to = res.duration, music = res.music } = {}) {
  const ins = [], parts = [];
  const sfx = res.sfx.filter(x => x.at >= from - 0.01 && x.at < to);
  for (const x of sfx) { const f = soundFile(x.sound); if (!f) continue; ins.push('-i', f); const k = ins.length / 2 - 1, d = Math.round((x.at - from) * 1000); parts.push(`[${k}:a]${x.len ? `atrim=0:${+x.len},` : ''}volume=${(+x.gain || 1).toFixed(2)},adelay=${d}|${d}[a${k}]`); }
  if (music && music.bed) {
    let beds = {}; try { beds = JSON.parse(readFileSync(join(KIT, 'music', 'beds.json'), 'utf8')); } catch {}
    const b = beds[music.bed]; if (b) { ins.push('-i', join(KIT, 'music', b.file)); const k = ins.length / 2 - 1; parts.push(`[${k}:a]atrim=${(+music.from || 0) + from}:${(+music.from || 0) + to},asetpts=PTS-STARTPTS,volume=${(+music.gain || 0.22).toFixed(2)},afade=t=out:st=${Math.max(0, to - from - 1)}:d=1[a${k}]`); }
  }
  if (!parts.length) return null;
  const n = parts.length, labels = parts.map(p => p.match(/\[(a\d+)\]$/)[1]);
  const fc = parts.join(';') + `;${labels.map(l => `[${l}]`).join('')}amix=inputs=${n}:normalize=0:dropout_transition=0,apad=whole_dur=${(to - from).toFixed(3)},alimiter=limit=0.95[out]`;
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...ins, '-filter_complex', fc, '-map', '[out]', '-t', (to - from).toFixed(3), '-c:a', 'aac', '-b:a', '192k', out], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120000 });
  if (r.status !== 0) throw new Error('sound mix: ' + String(r.stderr).slice(-400));
  return out;
}

const trackOf = (t) => (typeof t === 'string' ? E.load(t) : t);
// a copy of the track with the person's own scene params on top ({ sceneId: { param: value } }); the saved track is not touched
export function withOverrides(track, over) {
  const t = JSON.parse(JSON.stringify(track));
  for (const s of t.scenes || []) { const o = over && over[s.id]; if (o && typeof o === 'object' && s.params) Object.assign(s.params, o); }
  return t;
}

export async function render(trackOrName, { words, out, from = 0, to = null, fps = null, audio = true, onProgress, duration = null } = {}) {
  const track = trackOf(trackOrName);
  if (!track) throw new Error('no such track');
  const res = E.resolve(track, words, { duration });
  const dir = E.trackDir(track.name); mkdirSync(dir, { recursive: true });
  const F = fps || res.fps, end = to == null ? res.duration : Math.min(res.duration, to), n = Math.max(1, Math.round((end - from) * F));
  out = out || join(dir, 'panel.mp4');
  const silent = out.replace(/\.mp4$/, '') + '.video.mp4';
  const pageOpts = { assetsDir: join(dir, 'assets'), framesDir: join(dir, 'frames') };
  let { page, errs, cleanup } = await openPage(res, pageOpts), reopened = 0;
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(F), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '17', '-pix_fmt', 'yuv420p', '-r', String(F), silent], { stdio: ['pipe', 'ignore', 'pipe'] });
  let ferr = ''; ff.stderr.on('data', d => { ferr += d; });
  const closed = new Promise((ok, no) => ff.on('close', c => c === 0 ? ok() : no(new Error('ffmpeg: ' + ferr.slice(-400)))));
  const t0 = Date.now();
  try {
    for (let i = 0; i < n; i++) {
      const t = from + i / F;
      let buf;
      try { await page.evaluate(t => window.seek(t), t); buf = await page.screenshot({ type: 'png', omitBackground: false, timeout: 20000 }); }
      catch (e) {
        // a tab that hangs or crashes (low memory) is reopened and the frame drawn again, up to 3 times
        if (++reopened > 3) throw e;
        await cleanup(); ({ page, errs, cleanup } = await openPage(res, pageOpts));
        await page.evaluate(t => window.seek(t), t); buf = await page.screenshot({ type: 'png', omitBackground: false, timeout: 30000 });
      }
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if (onProgress && i % 30 === 0) onProgress(i, n);
    }
  } finally { ff.stdin.end(); await cleanup(); }
  await closed;
  if (reopened) errs.push(`the page was reopened ${reopened} time${reopened === 1 ? '' : 's'} (low memory?)`);
  let file = silent;
  if (audio) {
    const a = mixAudio(res, out.replace(/\.mp4$/, '') + '.m4a', { from, to: end });
    if (a) { const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', silent, '-i', a, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'copy', '-shortest', out]); if (r.status !== 0) throw new Error('mux: ' + String(r.stderr).slice(-300)); file = out; rmSync(silent, { force: true }); }
    else { renameSync(silent, out); file = out; }
  } else { renameSync(silent, out); file = out; }   // not mv: Windows has none, and the panel was reported but not there
  const ins = E.inserts(res, file);
  writeFileSync(join(dir, 'inserts.json'), JSON.stringify(ins, null, 1));
  return { file, frames: n, fps: F, seconds: +((Date.now() - t0) / 1000).toFixed(1), msPerFrame: Math.round((Date.now() - t0) / n), warnings: [...res.warnings, ...errs.map(e => 'page: ' + e)], inserts: ins, sfx: res.sfx.length };
}

// every frame at a rate (default 5 per second) as 540-wide pngs in a folder: f0001.png ... (for measuring, see anim-build/meas)
export async function dumpFrames(trackOrName, outDir, { words, fps = 5, width = 540 } = {}) {
  const track = trackOf(trackOrName);
  const res = E.resolve(track, words), dir = E.trackDir(track.name); mkdirSync(outDir, { recursive: true });
  const { page, cleanup } = await openPage(res, { assetsDir: join(dir, 'assets'), framesDir: join(dir, 'frames') });
  const n = Math.ceil(res.duration * fps);
  try {
    for (let i = 0; i < n; i++) { await page.evaluate(t => window.seek(t), i / fps); await page.screenshot({ path: join(outDir, `raw${String(i + 1).padStart(4, '0')}.png`) }); }
    const fit = await page.evaluate(() => window.__FIT);
    writeFileSync(join(outDir, 'fit.json'), JSON.stringify(fit, null, 1));
  } finally { await cleanup(); }
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(outDir, 'raw%04d.png'), '-vf', `scale=${width}:-1`, join(outDir, 'f%04d.png')]);
  if (r.status !== 0) throw new Error('dump: ' + String(r.stderr).slice(-300));
  for (let i = 1; i <= n; i++) rmSync(join(outDir, `raw${String(i).padStart(4, '0')}.png`), { force: true });
  return { dir: outDir, frames: n };
}

// where each scene's settled content sits, and the layout rule's move for it (no frames drawn)
export async function boxes(trackOrName, { words } = {}) {
  const track = trackOf(trackOrName);
  const res = E.resolve(track, words), dir = E.trackDir(track.name);
  const { page, cleanup } = await openPage(res, { assetsDir: join(dir, 'assets'), framesDir: join(dir, 'frames') });
  try { return { w: res.w, h: res.h, scenes: await page.evaluate(() => window.__FIT) }; } finally { await cleanup(); }
}

// full-size pngs at moments: dir/s000.png, s001.png, ... (compare_scene measures them)
export async function frames(trackOrName, times, out, { words } = {}) {
  const track = trackOf(trackOrName);
  const res = E.resolve(track, words), dir = E.trackDir(track.name); mkdirSync(out, { recursive: true });
  const { page, errs, cleanup } = await openPage(res, { assetsDir: join(dir, 'assets'), framesDir: join(dir, 'frames') });
  const files = times.map((_, i) => join(out, `s${String(i).padStart(3, '0')}.png`));
  try { for (let i = 0; i < times.length; i++) { await page.evaluate(t => window.seek(t), +times[i]); await page.screenshot({ path: files[i] }); } } finally { await cleanup(); }
  return { files, res, errs };
}
// stills at moments, tiled into one sheet with each moment stamped (for the agent to look at: Read the jpg). A wide track's
// moments are 960 wide, two to a row (960x540 at 16:9, text still readable on a 1920 sheet); a tall one 480, four to a row
export async function stills(trackOrName, times, { words, out, cols, width } = {}) {
  const track = trackOf(trackOrName);
  const dir = E.trackDir(track.name); out = out || join(dir, 'preview.jpg');
  const tmp = join(dir, `.stills-${process.pid}`), { res, errs } = await frames(track, times, tmp, { words });
  const font = ffFont(join(KIT, 'fonts', 'JetBrainsMono-VF.ttf'));
  const wide = res.w > res.h; cols = cols || (wide ? 2 : 4); width = width || (wide ? 960 : 480);
  const rows = Math.ceil(times.length / cols), h = Math.round(width * res.h / res.w);
  const inputs = times.flatMap((_, i) => ['-i', join(tmp, `s${String(i).padStart(3, '0')}.png`)]);
  const fc = times.map((t, i) => `[${i}:v]scale=${width}:${h},drawtext=fontfile=${font}:text='${(+t).toFixed(2)}s':x=10:y=10:fontsize=26:fontcolor=yellow:box=1:boxcolor=black@0.6[v${i}]`).join(';') +
    `;${times.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${times.length}:layout=${times.map((_, i) => `${(i % cols) * width}_${Math.floor(i / cols) * h}`).join('|')}:fill=black[o]`;
  const r = times.length === 1 ? spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc.replace(/;\[v0\]xstack.*$/, '').replace('[v0]', '[o]'), '-map', '[o]', '-q:v', '3', out])
    : spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', fc, '-map', '[o]', '-q:v', '3', out]);
  rmSync(tmp, { recursive: true, force: true });
  if (r.status !== 0) throw new Error('sheet: ' + (r.stderr && String(r.stderr).trim().slice(-300) || (r.error && r.error.message) || 'ffmpeg failed'));
  return { file: out, times, rows, warnings: [...res.warnings, ...errs] };
}

// side by side: the reference on the left; on the right the panel over the reference's own bottom half (so only the
// graphics differ), each labelled; the reference's sound
// the full-frame beats (a scene with full: true, so no insert there): the panel is not on the reel, so the right side
// shows the reference's own full frame there too, not the panel's backdrop over the face
// a font path as a drawtext option, escaped for both of ffmpeg's parsers (the option's \ ' : then the graph's \ ' [ ] , ;),
// so C:\x, a space or O'Brien in the path stays the path. Backslashes become slashes on Windows only: elsewhere one is part of a name
export const ffFont = p => String(process.platform === 'win32' ? String(p).replace(/\\/g, '/') : p).replace(/[\\':]/g, '\\$&').replace(/[\\'[\],;]/g, '\\$&');
export function gapsOf(inserts, duration) {
  const sp = (inserts || []).map(x => [+x.at, +x.at + +x.dur]).sort((a, b) => a[0] - b[0]), g = []; let at = 0;
  for (const [a, b] of sp) { if (a - at > 0.05) g.push([at, a]); at = Math.max(at, b); }
  if (duration != null && duration - at > 0.05 && sp.length) g.push([at, duration]);
  return g.map(([a, b]) => [+a.toFixed(3), +b.toFixed(3)]);
}
export function compare(panel, reference, out, { split = 0.5, w = 540, gaps = null } = {}) {
  const font = ffFont(join(KIT, 'fonts', 'InterTight-VF.ttf')), H = Math.round(w * 16 / 9), top = Math.round(H * split);
  if (!gaps) { try { const ins = JSON.parse(readFileSync(join(dirname(panel), 'inserts.json'), 'utf8')); gaps = gapsOf(ins, null); } catch { gaps = []; } }
  const lab = t => `drawtext=fontfile=${font}:text='${t}':x=(w-tw)/2:y=h-46:fontsize=28:fontcolor=white:box=1:boxcolor=black@0.55:boxborderw=8`;
  const en = gaps.length ? gaps.map(([a, b]) => `between(t,${a},${b})`).join('+') : '0';
  const fc = `[0:v]scale=${w}:${H},setsar=1,split=3[r1][r2][r3];[r1]${lab('REFERENCE')}[L];[r2]crop=${w}:${H - top}:0:${top}[bot];[1:v]scale=${w}:${top},setsar=1[tp];[tp][bot]vstack[R0];[R0][r3]overlay=0:0:enable='${en}'[R1];[R1]${lab('STUDIO')}[R];[L][R]hstack,format=yuv420p[o]`;
  const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', reference, '-i', panel, '-filter_complex', fc, '-map', '[o]', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-shortest', out]);
  if (r.status !== 0) throw new Error('compare: ' + String(r.stderr).slice(-400));
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const a = process.argv.slice(2), opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
  const name = opt('track'); const words = opt('words') ? JSON.parse(readFileSync(opt('words'), 'utf8')) : undefined;
  try {
    let r;
    if (opt('stills')) r = await stills(name, opt('stills').split(',').map(Number), { words, out: opt('out') ? pres(opt('out')) : undefined });
    else if (a.includes('--boxes')) r = await boxes(name, { words });
    else if (opt('dump')) { r = await dumpFrames(name, pres(opt('dump')), { fps: +opt('fps') || 5, words: opt('words') ? JSON.parse(readFileSync(opt('words'), 'utf8')) : undefined }); }
    else if (opt('compare')) { const panel = opt('panel') || join(E.trackDir(name), 'panel.mp4'); r = { file: compare(panel, opt('compare'), pres(opt('out') || join(E.trackDir(name), 'compare.mp4'))) }; }
    else if (opt('overrides')) { const t = E.load(name); if (!t) throw new Error('no such track'); r = await render(withOverrides(t, JSON.parse(readFileSync(opt('overrides'), 'utf8'))), { words, out: opt('out') ? pres(opt('out')) : undefined, from: +(opt('from') || 0), to: opt('to') != null ? +opt('to') : null, fps: opt('fps') ? +opt('fps') : null, audio: !a.includes('--no-audio'), duration: opt('duration') ? +opt('duration') : null, onProgress: (i, n) => process.stderr.write(`\rframe ${i}/${n}`) }); }
    else r = await render(name, { words, out: opt('out') ? pres(opt('out')) : undefined, from: +(opt('from') || 0), to: opt('to') != null ? +opt('to') : null, fps: opt('fps') ? +opt('fps') : null, audio: !a.includes('--no-audio'), duration: opt('duration') ? +opt('duration') : null, onProgress: (i, n) => process.stderr.write(`\rframe ${i}/${n}`) });
    console.log(JSON.stringify(r));
  } catch (e) { console.error(e.message); process.exit(1); }
}
