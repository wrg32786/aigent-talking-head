// The quick render: the whole video small and rough, minutes before the real one, to look at and to judge (kit/studio/judge.mjs).
// 540 x 960 with the light cutout, and the same cuts, B-roll, words, graphics and sound as the render. The effects the last
// pass adds are not in it. It changes nothing in the draft.
//   node kit/studio/quick-render.mjs --name <job>     -> jobs/<job>/build/quick/quick.mp4, with what the judge reads beside it
import { execFileSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, isAbsolute, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { sampleCut } from './step-sample.mjs';
import { asRendered } from './as-rendered.mjs';
import { sigOf } from './board-preview.mjs';
import { PY } from '../logo-fetch.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), B = require('../beats.cjs'), SPL = require('../split.cjs');
const ME = fileURLToPath(import.meta.url), KIT = dirname(dirname(ME)), ROOT = dirname(KIT), FXPY = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
export const SIZE = [540, 960], dirOf = job => join(ROOT, 'jobs', job, 'build', 'quick'), fileOf = job => join(dirOf(job), 'quick.mp4');
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: ['ignore', 'ignore', 'pipe'] }), node = (cwd, script, args, env = {}) => execFileSync(process.execPath, [join(KIT, script), ...args], { cwd, stdio: 'pipe', env: { ...process.env, MASK_WARNED: '1', ...env } });

// the quick render there is shows the draft as it is now
export const isFresh = job => { try { return existsSync(fileOf(job)) && readFileSync(join(dirOf(job), 'quick.sig'), 'utf8') === sigOf(join(ROOT, 'jobs', job, 'build')); } catch { return false; } };

// the picture is made a few shots at a time, so memory stays small however many there are; the groups meet only at plain cuts
export function groupsOf(cut, { seconds = 7, shots = 5 } = {}) {
  const S = R.timeline(cut).segs, out = []; let a = 0;
  for (let i = 1; i <= S.length; i++) if (i === S.length || ((S[i - 1].end - S[a].start >= seconds || i - a >= shots) && !R.xfadeMode(S[i].s.transition))) { out.push({ t0: S[a].start, dur: S[i - 1].end - S[a].start, frames: Math.round(S[i - 1].end * 24) - Math.round(S[a].start * 24), last: i === S.length }); a = i; }
  return out;
}
// where something is drawn under the person: titles, stickers, scenes and captions behind (the times of the cutout)
export function behindOf(caps, cut, len) {
  const T = R.resolveTitles(caps, cut).filter(t => t.layer === 'behind').concat((caps.flips || []).filter(f => (f.mode === 9 && f.layer === 'behind') || (f.mode === 0 && (R.captionLayer(caps) === 'behind' || f.place === 'face'))), R.scenesBehind(caps));
  return T.map(t => [Math.max(0, t.start - 0.1), Math.min(len, t.end + 0.1)]).sort((a, b) => a[0] - b[0]).reduce((m, w) => { const l = m[m.length - 1]; if (l && w[0] <= l[1] + 0.3) l[1] = Math.max(l[1], w[1]); else m.push(w); return m; }, []);
}

export function make(job, log = () => {}) {
  const build = join(ROOT, 'jobs', job, 'build'), dir = dirOf(job), out = fileOf(job), t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(0);
  if (!existsSync(join(build, 'cut.json'))) throw new Error('make a draft first');
  const sig = sigOf(build), sf = join(dir, 'quick.sig'); if (isFresh(job)) { log('quick render: nothing changed since the last one'); return out; }
  rmSync(sf, { force: true }); for (const d of ['parts', 'ovl', 'ovlt', 'ovlp', 'gfx']) rmSync(join(dir, d), { recursive: true, force: true }); mkdirSync(join(dir, 'parts'), { recursive: true });
  let { cut, caps } = asRendered(build); const abs = f => (typeof f === 'string' && f && !isAbsolute(f) && !/^[a-z]+:/i.test(f) && existsSync(resolve(build, f)) ? resolve(build, f) : f);
  // what the render does to the draft before it draws: the cuts and titles move onto the beat, and the closing words are held
  if (B.wantBeatSync(cut) && cut.bed) try { const grid = B.analyseBed(cut, build, { python: PY }); if (grid) { const x = B.applySync(cut, caps, grid); cut = x.cut; caps = x.captions || caps; } } catch { /* no beat grid: as it is */ }
  R.placeBehind(caps, cut); R.holdCta(caps, cut); if (cut.glitch === false) delete cut.dropHits;
  const len = R.timeline(cut).total, S = cut.segs, small = new Map();
  for (const s of S) { const f = abs(s.file); if (!small.has(f)) { const p = join(dir, 'px', `${Math.round(statSync(f).mtimeMs)}-${basename(f).replace(/\.\w+$/, '')}.mp4`); if (!existsSync(p)) { mkdirSync(dirname(p), { recursive: true }); ff('-i', f, '-vf', `scale=${SIZE[0]}:-2`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-c:a', 'copy', p); } small.set(f, p); } }
  const px = { ...cut, segs: S.map(s => ({ ...s, file: small.get(abs(s.file)) })) }, G = groupsOf(cut), env = { SAMPLE_SCALE: SIZE.join('x'), SAMPLE_FAST: '1', SPLIT_NO_MASK: '1' }, pre = join(dir, 'parts');
  // the picture
  G.forEach((g, i) => { const d = join(pre, 'p' + i); mkdirSync(d); const c = sampleCut(px, [g], build); if (g.last) c.tail = cut.tail; if (i) c.segs[0].fadeIn = 0; delete c.bed; Object.assign(c, { sfx: {}, sfxHits: [] }); writeFileSync(join(d, 'cut.json'), JSON.stringify(c)); node(d, 'assemble.cjs', ['o.mp4'], { ...env, SAMPLE_MUTE: '1' }); });
  log(`quick render: picture done in ${sec()} s`);
  // the sound: the same mix as the render, over an empty picture
  const snd = join(pre, 'sound'); mkdirSync(snd); ff('-f', 'lavfi', '-i', `color=black:s=64x114:r=24:d=${len.toFixed(3)}`, '-pix_fmt', 'yuv420p', join(snd, 'black.mp4'));
  { const c = { ...px, hits: [], inserts: [] }; for (const k of ['overlay', 'titles', 'panels', 'mask', 'person', 'headMask', 'frame', 'dropHits']) delete c[k]; if (c.bed && !R.isBed(c.bed)) c.bed = abs(c.bed); if (c.sounds) c.sounds = Object.fromEntries(Object.entries(c.sounds).map(([k, s]) => [k, { ...s, file: abs(s.file) }])); writeFileSync(join(snd, 'cut.json'), JSON.stringify(c)); node(snd, 'assemble.cjs', ['o.mp4'], { ...env, SAMPLE_SCALE: '64x114', BASE: 'black.mp4' }); }
  const total = Math.round(len * 24), N = G.map(g => g.frames); N[N.length - 1] = total - N.slice(0, -1).reduce((a, b) => a + b, 0); // every group has its exact frames, so the picture stays with the sound
  ff(...G.flatMap((g, i) => ['-i', join(pre, 'p' + i, 'o.mp4')]), '-filter_complex', G.map((g, i) => `[${i}:v]fps=24,tpad=stop=12:stop_mode=clone,trim=end_frame=${N[i]},setpts=PTS-STARTPTS[v${i}]`).join(';') + ';' + G.map((g, i) => `[v${i}]`).join('') + `concat=n=${G.length}:v=1:a=0[v]`, '-map', '[v]', '-r', '24', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', join(dir, 'base.mp4'));
  // the words: placed against the face and the outline of the person, drawn, and read word by word (shown.json)
  const py = existsSync(FXPY) ? FXPY : PY, penv = { ...process.env, PYTHONUTF8: '1' }, run = (p, a) => execFileSync(p, a, { cwd: dir, env: penv, stdio: ['ignore', 'pipe', 'pipe'] }).toString(), win = existsSync(FXPY) ? behindOf(caps, cut, len) : [];
  try { run(py, [join(KIT, 'facezone.py'), 'base.mp4', 'facezone.json']); const fz = JSON.parse(readFileSync(join(dir, 'facezone.json'), 'utf8')), z = SPL.coverZones(fz.zones, fz.fps, cut.inserts); for (const s of (cut.inserts || []).filter(x => !x.skip && SPL.SPLIT.includes(x.place) && +x.dur > 0)) { const g = SPL.layout(s, SPL.faceOver(fz, +s.at, +s.dur), { mask: false }); for (let i = Math.max(0, Math.floor(+s.at * fz.fps)); i < Math.min(z.length, Math.ceil((+s.at + +s.dur) * fz.fps)); i++) z[i] = SPL.mapZone(z[i], g); } caps.faceTrack = { fps: fz.fps, zones: z }; } catch { log('note: no face was found, so words are not kept off it in the quick render'); }
  const arcs = (caps.flips || []).filter(f => f.mode === R.TITLE_MODE && R.needsOutline(f)); if (arcs.length) try { const got = JSON.parse(run(py, [join(KIT, 'outline.py'), 'path', 'base.mp4', ...arcs.map(f => `${f.start}-${f.end > 90 ? f.start + 4 : f.end}`)]).trim().split('\n').pop()); arcs.forEach((f, i) => { if (got[i]) f.arc = got[i]; else delete f.arc; }); } catch { /* bent over the face zone instead */ }
  if (win.length) delete caps.personMask; else caps.personMask = false;
  for (const f of caps.flips || []) for (const k of ['src', 'icon', 'logo']) if (f[k]) f[k] = abs(f[k]); if (caps.logo) caps.logo = abs(caps.logo);
  const cut2 = { ...cut, segs: S.map(s => ({ ...s, file: abs(s.file) })), inserts: (cut.inserts || []).map(s => ({ ...s, file: abs(s.file) })) };
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); writeFileSync(join(dir, 'cut.json'), JSON.stringify(cut2)); for (const f of ['theme.js', 'fonts.js', 'fxzones.js']) if (existsSync(join(build, f))) copyFileSync(join(build, f), join(dir, f));
  node(dir, 'render.mjs', [len.toFixed(2)], { FPS: '12', SHOWN_FPS: '24' }); /* drawn at half the frames, read at all of them */ log(`quick render: words done in ${sec()} s`);
  // the light cutout, only where something sits behind the person
  let mask = null; if (win.length && existsSync(join(dir, 'ovlt'))) try { run(FXPY, [join(KIT, 'outline.py'), 'mask', 'base.mp4', 'mask.mkv', ...win.map(w => w.map(x => x.toFixed(2)).join('-'))]); mask = join(dir, 'mask.mkv'); } catch { log('note: the light cutout did not run, so words behind the person are drawn in front'); }
  const [w, h] = SIZE, sc = `scale=${w}:${h}`, layer = existsSync(join(dir, 'ovlt')), a = ['-i', join(dir, 'base.mp4'), '-framerate', '12', '-i', join(dir, 'ovl', '%04d.png'), ...(layer ? ['-framerate', '12', '-i', join(dir, 'ovlt', '%04d.png')] : []), ...(layer && mask ? ['-i', mask] : []), '-i', join(snd, 'o.mp4')], si = 2 + layer + (layer && mask ? 1 : 0);
  // full frame B-roll covers the words behind the person, as in the render
  const full = (cut.inserts || []).filter(x => !x.skip && +x.dur > 0 && (!x.place || x.place === 'full')).map(x => `between(t,${(+x.at).toFixed(3)},${(+x.at + +x.dur - 0.01).toFixed(3)})`), on = full.length ? `:enable='not(${full.join('+')})'` : '';
  const under = layer ? `[2:v]${sc}[t];` + (mask ? `[0:v]split[b][p];[b][t]overlay=eof_action=pass${on}[bt];[3:v]format=gray,${sc},fps=24[m];[p][m]alphamerge[pp];[bt][pp]overlay=eof_action=pass[g];` : `[0:v][t]overlay=eof_action=pass${on}[g];`) : '[0:v]null[g];';
  ff(...a, '-filter_complex', `${under}[1:v]${sc}[o];[g][o]overlay=eof_action=pass,format=yuv420p[v]`, '-map', '[v]', '-map', `${si}:a`, '-r', '24', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out + '.part.mp4');
  renameSync(out + '.part.mp4', out); writeFileSync(sf, sig); for (const d of ['parts', 'ovl', 'ovlt', 'ovlp', 'gfx', 'base.mp4', 'mask.mkv', 'maskcache']) rmSync(join(dir, d), { recursive: true, force: true });
  log(`quick render: ${len.toFixed(1)} s of video in ${sec()} s`); return out;
}
if (process.argv[1] && resolve(process.argv[1]) === ME) { const i = process.argv.indexOf('--name'); try { console.log('wrote ' + make(process.argv[i + 1], x => console.log(x)).slice(ROOT.length + 1) + ' len quick'); } catch (e) { console.error(String(e.stderr || e.message).trim().split('\n').slice(-6).join('\n')); process.exit(1); } }
