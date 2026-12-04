// Storyboard previews: frames of each card as the render will draw them (picture with its B-roll, words behind and in
// front of the person, graphics, and a mark that names the cut), so text, colors and layers can be judged before a render.
//   node kit/studio/board-preview.mjs jobs/<job>/build      writes build/storyboard/previews.json and the JPGs
// One fast assembler run for the pictures and one Chrome run for the words, whatever the number of cards.
import { createHash } from 'crypto';
import { execFileSync, spawn } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { dirname, isAbsolute, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { sampleCut } from './step-sample.mjs';
import { PY } from '../logo-fetch.mjs';
const require = createRequire(import.meta.url), R = require('../rules.cjs');
const KIT = dirname(dirname(fileURLToPath(import.meta.url))), ROOT = dirname(KIT), ME = fileURLToPath(import.meta.url);
const FXPY = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const r3 = x => +(+x).toFixed(3), read = f => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;

export const sigOf = build => createHash('sha1').update(['captions.js', 'cut.json', 'theme.js'].map(f => read(join(build, f))).join('\0') + '2').digest('hex').slice(0, 16);
export function saved(build) { try { const p = JSON.parse(read(join(build, 'storyboard', 'previews.json'))); return p.sig === sigOf(build) ? p : null; } catch { return null; } }

// every cut of a draft with the word it lands on: scene cuts, and B-roll coming in or going
export function cutsOf(cut, words) {
  const word = t => { const w = (words || []).reduce((a, x) => (!a || Math.abs(x.start - t) < Math.abs(a.start - t) ? x : a), null); return w && Math.abs(w.start - t) < 0.6 ? String(w.word).trim() : null; };
  const ends = x => (x.keepGap ? [] : [['broll out', +x.at + +x.dur, x.cutOut, (x.fx || {}).out]]);
  return [...R.timeline(cut).segs.slice(1).map(x => ({ kind: 'scene', at: r3(x.start), transition: x.s.transition || (cut.glitch === false ? 'cut' : (cut.hits || []).some(h => Math.abs(h[0] - x.start) < 0.06) ? 'glitch' : 'cut') })),
    ...(cut.inserts || []).filter(x => !x.skip && +x.dur > 0).flatMap(x => [['broll in', +x.at, x.cutIn, (x.fx || {}).in], ...ends(x)]).map(([kind, at, c, fx]) => ({ kind, at: r3(at), transition: (c && c.transition) || fx || 'cut' }))]
    .sort((a, b) => a.at - b.at).map(c => ({ ...c, word: word(c.at) }));
}

// the moments that show everything on a card, three at most: each title, graphic and B-roll shot once it has settled
export function momentsOf(card, flips, inserts) {
  const spans = [...flips.filter(f => f.mode !== 0).map(f => { const a = +f.start, b = +f.end > 90 ? a + 4 : +f.end, w = Array.isArray(f.words) && f.words.length ? f.words[f.words.length - 1][0] + 0.25 : a + (b - a) * 0.55; return [Math.min(w, b - 0.15), b - 0.1]; }),
    ...inserts.filter(x => !x.skip && +x.dur > 0).map(x => [+x.at + Math.min(0.4, x.dur * 0.4), +x.at + x.dur - Math.min(0.3, x.dur * 0.3)])]
    .map(([a, b]) => [Math.max(a, card.start + 0.04), Math.min(b, card.end - 0.04)]).filter(([a, b]) => b >= a).sort((a, b) => a[1] - b[1]);
  const out = []; for (const [a, b] of spans) if (!out.some(t => t >= a && t <= b)) out.push(b);
  return (out.length ? out.slice(0, 3) : [(card.start + card.end) / 2]).map(t => +t.toFixed(2));
}

// cards: [{ n, start, end, cuts }]
async function make(build, cards) {
  const cut = JSON.parse(read(join(build, 'cut.json'))), caps = R.readCaptions(join(build, 'captions.js')), sig = sigOf(build), dir = join(build, 'storyboard'), tmp = join(dir, 'tmp');
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(join(tmp, 'ovl'), { recursive: true });
  const abs = f => (typeof f === 'string' && f && !isAbsolute(f) && !/^[a-z]+:/i.test(f) && existsSync(resolve(build, f)) ? resolve(build, f) : f);
  const shots = cards.flatMap(c => momentsOf(c, caps.flips || [], cut.inserts || []).map((t, k) => ({ n: c.n, k, t, mark: k ? null : (c.cuts || []).slice(0, 2).map(x => `${x.transition} ${clock(x.at)}`).join('   ') || null })));
  // the picture: three frames a shot from the fast assembler, the middle one kept
  for (let i = 0; i < shots.length; i += 12) {
    const part = shots.slice(i, i + 12), wd = join(tmp, 'a' + i); mkdirSync(wd);
    const c = sampleCut(cut, part.map(s => ({ t0: Math.max(0, r3(s.t - 0.04)), dur: 0.125 })), build);
    for (const k of ['bed', 'sounds', 'glitch']) delete c[k]; Object.assign(c, { sfx: {}, sfxHits: [], hits: [] }); if (c.segs[0]) c.segs[0].fadeIn = 0;
    writeFileSync(join(wd, 'cut.json'), JSON.stringify(c)); if (existsSync(join(build, 'facezone.json'))) copyFileSync(join(build, 'facezone.json'), join(wd, 'facezone.json'));
    execFileSync(process.execPath, [join(KIT, 'assemble.cjs'), 'o.mp4'], { cwd: wd, stdio: 'pipe', env: { ...process.env, SAMPLE_SCALE: '540x960', SAMPLE_FAST: '1', SAMPLE_MUTE: '1', MASK_WARNED: '1' } });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', 'o.mp4', '-vf', "select='eq(mod(n,3),1)'", '-fps_mode', 'passthrough', 'p%03d.png'], { cwd: wd });
    part.forEach((s, j) => { s.picture = join(wd, `p${String(j + 1).padStart(3, '0')}.png`); });
  }
  // where the face is and the outline of the person, so words are placed as the render places them
  const py = existsSync(FXPY) ? FXPY : PY, env = { ...process.env, PYTHONUTF8: '1' }; let look = [];
  try { writeFileSync(join(tmp, 'look.json'), JSON.stringify(shots.map(s => s.picture))); look = JSON.parse(execFileSync(py, [join(KIT, 'outline.py'), 'look', join(tmp, 'look.json')], { env, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim().split('\n').pop()); } catch {}
  if (look.length) {
    const len = R.timeline(cut).total, near = t => look[shots.reduce((b, s, i) => (Math.abs(s.t - t) < Math.abs(shots[b].t - t) ? i : b), 0)];
    caps.faceTrack = { fps: 4, zones: Array.from({ length: Math.ceil(len * 4) + 1 }, (_, i) => near(i / 4).zone) };
    for (const f of caps.flips || []) if (f.mode === R.TITLE_MODE && R.needsOutline(f)) { const l = near((+f.start + Math.min(+f.end, +f.start + 4)) / 2).line; if (l) f.arc = l; else delete f.arc; }
  }
  if (!existsSync(FXPY)) caps.personMask = false;
  for (const f of caps.flips || []) for (const k of ['src', 'icon', 'logo']) if (f[k]) f[k] = abs(f[k]);
  if (caps.logo) caps.logo = abs(caps.logo);
  const od = join(tmp, 'ovl'); writeFileSync(join(od, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(od, 'cut.json'), JSON.stringify(cut));
  for (const f of ['theme.js', 'fonts.js', 'fxzones.js']) if (existsSync(join(build, f))) copyFileSync(join(build, f), join(od, f));
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), R.timeline(cut).total.toFixed(2), [...new Set(shots.map(s => s.t))].join(',')], { cwd: od, stdio: 'pipe', env: { ...process.env, STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '1' } });
  let shows = []; try { shows = JSON.parse(read(join(od, 'framecheck.json'))); } catch {}
  shots.forEach(s => { const f = `t${s.t.toFixed(2)}.png`; Object.assign(s, { front: join(od, 'stills-front', f), behind: join(od, 'stills-titles', f), out: join(dir, `pv-${sig}-${s.n}-${s.k}.jpg`) }); });
  writeFileSync(join(tmp, 'compose.json'), JSON.stringify({ font: join(KIT, 'fonts', 'ArchivoBlack-Regular.ttf'), shots }));
  let hid = []; { const o = execFileSync(py, [join(KIT, 'outline.py'), 'compose', join(tmp, 'compose.json')], { env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop(); try { hid = JSON.parse(o); } catch {} }
  for (const f of readdirSync(dir)) if (f.startsWith('pv-') && !f.includes(sig)) rmSync(join(dir, f), { force: true });
  writeFileSync(join(dir, 'previews.json'), JSON.stringify({ sig, shots: shots.map(({ n, k, t, out }, i) => ({ n, k, t, file: out, shows: { ...(shows.find(x => x.t === t) || {}), covered: hid[i] ?? null } })) }));
  rmSync(tmp, { recursive: true, force: true });
}

// ---------- Studio: one at a time, beside the server, never while a draft or render runs ----------
let child = null; const failed = new Map();
export const stop = () => { if (child) { const c = child; child = null; try { process.platform === 'win32' ? c.kill() : process.kill(-c.pid, 'SIGKILL'); } catch {} } };
// -> { status: ready | building | failed | waiting, shots, why }
export function ensure(build, cards, { busy = false } = {}) {
  const p = saved(build); if (p) return { status: 'ready', shots: p.shots };
  const sig = sigOf(build); if (failed.has(sig)) return { status: 'failed', shots: [], why: failed.get(sig) };
  if (busy || process.env.STUDIO_PREVIEWS === 'off') return { status: 'waiting', shots: [], why: busy ? 'a draft or render is running' : 'previews are off' };
  if (child && child.sig !== sig) stop();
  if (!child) {
    mkdirSync(join(build, 'storyboard'), { recursive: true }); const f = join(build, 'storyboard', 'cards.json'); writeFileSync(f, JSON.stringify(cards.map(({ n, start, end, cuts }) => ({ n, start, end, cuts }))));
    const c = spawn(process.execPath, [ME, build], { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' }); child = c; c.sig = sig; let err = '';
    c.stderr.on('data', d => { err = (err + d).slice(0, 4000); }); c.unref();
    c.on('close', code => { if (child !== c) return; child = null; if (code) { failed.set(sig, (err.split('\n').map(l => l.trim()).filter(l => l && !/^(at |Error: Command failed|throw |node:)/.test(l)).find(l => /error|not found|no such|cannot/i.test(l)) || 'the pictures could not be drawn').slice(0, 300)); console.warn('storyboard previews: ' + failed.get(sig)); } });
    c.on('error', e => { if (child === c) child = null; failed.set(sig, e.message); });
  }
  return { status: 'building', shots: [] };
}
if (process.argv[1] && resolve(process.argv[1]) === ME) { const b = resolve(process.argv[2]); await make(b, JSON.parse(read(join(b, 'storyboard', 'cards.json')))); }
