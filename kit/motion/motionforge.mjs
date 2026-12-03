// MotionForge scenes for motion tracks (https://github.com/codedbytahir/motionforge, MIT; it bundles Mediabunny,
// MPL-2.0, which Studio does not use). A MotionForge scene is a React component (JSX) driven by useCurrentFrame();
// Studio bundles it with esbuild, draws it frame by frame in headless Chrome (MotionForge's own exporter does not
// capture HTML, so Studio's screenshots do), and writes a PNG sequence with a clear background into the track's
// frames/<name>/, shown in a scene as a layer like a Blender render: layers: [{ kind: "frames", name, x, y, w, h, at }].
// MotionForge, React and esbuild are not Studio dependencies: npm run motion:mf-setup installs them into
// kit/motion/mf-runtime/ (gitignored) the first time; until then mfStatus() says how.
import { spawnSync, execFileSync } from 'child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync, readdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { createRequire } from 'module';
import { findChrome } from '../chrome.mjs';
const E = createRequire(import.meta.url)('./engine.cjs');
const HERE = dirname(fileURLToPath(import.meta.url)), RT = join(HERE, 'mf-runtime');
export const MF_VERSION = '1.5.0';
const PKGS = [`motionforge@${MF_VERSION}`, 'react@19', 'react-dom@19', 'esbuild@0.28', 'three', '@react-three/fiber', '@react-three/drei', 'framer-motion'];

export function mfStatus() {
  const ok = existsSync(join(RT, 'node_modules', 'motionforge', 'package.json')) && existsSync(join(RT, 'node_modules', 'esbuild'));
  return { installed: ok, dir: RT, fix: ok ? null : 'npm run motion:mf-setup (installs MotionForge, React and esbuild into kit/motion/mf-runtime, about 230 MB)' };
}
export function mfSetup() {
  mkdirSync(RT, { recursive: true });
  if (!existsSync(join(RT, 'package.json'))) writeFileSync(join(RT, 'package.json'), JSON.stringify({ name: 'studio-mf-runtime', private: true, type: 'module' }, null, 1));
  const r = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['i', '--no-audit', '--no-fund', ...PKGS], { cwd: RT, encoding: 'utf8', shell: process.platform === 'win32' });
  if (r.status !== 0) throw new Error('npm: ' + String(r.stderr).slice(-500));
  return mfStatus();
}
// what a MotionForge scene source may not do: reach the network or the disk (it runs in a page with requests refused,
// and imports are limited to motionforge and react)
export function checkSource(src) {
  const errs = [], s = String(src || '');
  if (!/export\s+default/.test(s)) errs.push('export default the scene component');
  for (const m of s.matchAll(/import\s+[^'"]*from\s+['"]([^'"]+)['"]/g)) if (!/^(motionforge|react)$/.test(m[1])) errs.push(`import only from motionforge or react (not ${m[1]})`);
  if (/\b(fetch|XMLHttpRequest|WebSocket|eval|Function\s*\(|importScripts|localStorage|document\.cookie)\b/.test(s)) errs.push('no fetch, sockets, eval or storage');
  if (s.length > 30000) errs.push('30 KB at most');
  return errs;
}
export async function renderMf(track, name, src, { seconds = 2, fps = null, w = 1080, h = 960 } = {}) {
  const st = mfStatus(); if (!st.installed) throw Object.assign(new Error('MotionForge is not installed: ' + st.fix), { code: 501 });
  const errs = checkSource(src); if (errs.length) throw new Error('scene: ' + errs.join('; '));
  if (!E.okId(name)) throw new Error('name: lower case letters, digits and dashes');
  const t = typeof track === 'string' ? E.load(track) : track; if (!t) throw new Error('no such track');
  const F = fps || t.fps || 30, N = Math.max(1, Math.round(Math.min(10, +seconds) * F));
  const out = join(E.trackDir(t.name), 'frames', name); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const work = join(RT, '.build-' + process.pid); mkdirSync(work, { recursive: true });
  writeFileSync(join(work, 'scene.jsx'), src);
  writeFileSync(join(work, 'entry.jsx'), `import React from 'react';import { createRoot } from 'react-dom/client';import { flushSync } from 'react-dom';import { FrameProvider } from 'motionforge';import Scene from './scene.jsx';
const root = createRoot(document.getElementById('root'));
window.seekFrame = f => { flushSync(() => root.render(<FrameProvider key={f} fps={${F}} durationInFrames={${N}} width={${w}} height={${h}} initialFrame={f}><Scene /></FrameProvider>)); };
window.seekFrame(0); window.MF_READY = true;`);
  const esb = join(RT, 'node_modules', '.bin', process.platform === 'win32' ? 'esbuild.cmd' : 'esbuild');
  const fontsCss = [['Inter Tight', 'InterTight-VF.ttf'], ['Anton', 'Anton-Regular.ttf'], ['Oswald', 'Oswald-VF.ttf']].map(([f, file]) => `@font-face{font-family:'${f}';src:url('${pathToFileURL(join(E.KIT, 'fonts', file)).href}')}`).join('');
  try {
    execFileSync(esb, [join(work, 'entry.jsx'), '--bundle', '--format=iife', '--minify', '--loader:.jsx=jsx', '--jsx=automatic', `--define:process.env.NODE_ENV="production"`, `--outfile=${join(work, 'app.js')}`], { cwd: RT, stdio: ['ignore', 'ignore', 'pipe'] });
  } catch (e) { rmSync(work, { recursive: true, force: true }); throw new Error('bundle: ' + String(e.stderr || e.message).slice(-600)); }
  writeFileSync(join(work, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><style>${fontsCss}html,body{margin:0;width:${w}px;height:${h}px;overflow:hidden;background:transparent}#root{position:relative;width:${w}px;height:${h}px}</style></head><body><div id="root"></div><script src="app.js"></script></body></html>`);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  const t0 = Date.now(); const pageErrs = [];
  try {
    const page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('pageerror', e => pageErrs.push(e.message));
    await page.route('**/*', r => { const u = r.request().url(); if (u.startsWith('data:')) return r.continue(); if (u.startsWith('file://')) { const p = decodeURIComponent(new URL(u).pathname); if (p.startsWith(work + '/') || p.startsWith(join(E.KIT, 'fonts') + '/')) return r.continue(); } return r.abort(); });
    await page.goto(pathToFileURL(join(work, 'index.html')).href);
    await page.waitForFunction('window.MF_READY === true', null, { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    for (let f = 0; f < N; f++) { await page.evaluate(f => window.seekFrame(f), f); await page.screenshot({ path: join(out, String(f + 1).padStart(4, '0') + '.png'), omitBackground: true }); }
  } finally { await browser.close(); rmSync(work, { recursive: true, force: true }); }
  if (pageErrs.length) throw new Error('scene errors: ' + pageErrs.slice(0, 3).join('; '));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ by: 'motionforge', version: MF_VERSION, count: N, fps: F, w, h }, null, 1));
  return { name, dir: out, count: N, fps: F, w, h, seconds: +((Date.now() - t0) / 1000).toFixed(1), layer: { kind: 'frames', name, count: N, fps: F, x: 0, y: 0, w, h, at: 0 } };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1] && process.argv[2] === 'setup') {
  try { console.log(JSON.stringify(mfSetup())); } catch (e) { console.error(e.message); process.exit(1); }
}
