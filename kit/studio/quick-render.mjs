// The quick preview: the whole video small and rough, minutes before the real one, to look at, frame by frame, and to judge
// (kit/studio/judge.mjs). 540 x 960 with the light cutout, and the same cuts, B-roll, effects, words, graphics and sound as the render.
// It changes nothing in the draft. stage() is the first half of it: the picture, and every word at the place the render will give it
// (kit/placing.cjs). The storyboard's pictures are made from that too.
// Every piece is kept by what it is made of (build/quick/keep), so a change makes only its own part again.
//   node kit/studio/quick-render.mjs --name <job>     -> jobs/<job>/build/quick/quick.mp4, with what the judge reads beside it
import { createHash } from 'crypto';
import { execFileSync } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, isAbsolute, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import { sampleCut } from './step-sample.mjs';
import { ahead, asRendered } from './as-rendered.mjs';
import { namesOf, sigOf } from './board-preview.mjs';
import { quickComposite } from '../cloud/quick.mjs';
import { PY } from '../logo-fetch.mjs';

const require = createRequire(import.meta.url), R = require('../rules.cjs'), PL = require('../placing.cjs'), SPL = require('../split.cjs'), LK = require('../look.cjs'), HF = require('../head-front.cjs'), FM = require('../fx-mask.cjs'), CAMP = require('../camera-plan/index.cjs'), CV = require('../canvas.cjs');
const ME = fileURLToPath(import.meta.url), KIT = dirname(dirname(ME)), ROOT = dirname(KIT), { FXPY } = PL;
// the small picture is half the edit's frame (kit/canvas.cjs): 540x960, or 960x540 on a Wide job
export const SIZE = [540, 960], sizeOf = cut => CV.canvas(cut).map(n => n / 2), buildOf = job => join(ROOT, 'jobs', job, 'build'), dirOf = job => join(buildOf(job), 'quick'), fileOf = job => join(dirOf(job), 'quick.mp4');
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: ['ignore', 'ignore', 'pipe'] }), node = (cwd, script, args, env = {}) => execFileSync(process.execPath, [join(KIT, script), ...args], { cwd, stdio: 'pipe', env: { ...process.env, MASK_WARNED: '1', ...env } });
const key = (...x) => createHash('sha1').update(JSON.stringify(x)).digest('hex').slice(0, 20), made = f => { try { const s = statSync(f); return [f, s.size, Math.round(s.mtimeMs)]; } catch { return f; } };

// the quick preview there is shows the draft as it is now
export const isFresh = job => { try { return existsSync(fileOf(job)) && readFileSync(join(dirOf(job), 'quick.sig'), 'utf8') === sigOf(buildOf(job)); } catch { return false; } };

// the picture is made a few shots at a time, so memory stays small however many there are; the groups meet only at plain cuts. caps: the cuts as the render
// draws them (kit/look.cjs cutsOf), so a title's exit that moves the picture at a cut is drawn in one piece too (lap5d: the preview never drew it)
export function groupsOf(cut, { seconds = 7, shots = 5, caps = null } = {}) {
  const S = R.timeline(cut).segs, out = [], mv = caps ? LK.cutsOf(cut, caps) : null; let a = 0;
  for (let i = 1; i <= S.length; i++) if (i === S.length || ((S[i - 1].end - S[a].start >= seconds || i - a >= shots) && !(mv ? mv[i] && mv[i].m : R.xfadeMode(S[i].s.transition)))) { out.push({ t0: S[a].start, dur: S[i - 1].end - S[a].start, frames: Math.round(S[i - 1].end * 24) - Math.round(S[a].start * 24), last: i === S.length }); a = i; }
  return out;
}
// where something is drawn under the person: titles, stickers, scenes and captions behind (the times of the cutout)
export function behindOf(caps, cut, len) {
  const T = R.resolveTitles(caps, cut).filter(t => t.layer === 'behind').concat((caps.flips || []).filter(f => (f.mode === 9 && f.layer === 'behind') || (f.mode === 0 && (R.captionLayer(caps) === 'behind' || f.place === 'face'))), R.scenesBehind(caps));
  return T.map(t => [Math.max(0, t.start - 0.1), Math.min(len, t.end + 0.1)]).sort((a, b) => a[0] - b[0]).reduce((m, w) => { const l = m[m.length - 1]; if (l && w[0] <= l[1] + 0.3) l[1] = Math.max(l[1], w[1]); else m.push(w); return m; }, []);
}

// the picture, with B-roll and effects, and every word where the render puts it: { dir, picture, cut, caps, len, behind }. Beside it, what kit/render.mjs reads
// a piece with a split: with the light cutout your head stands over the panel as in the render; without it the head goes under the panel, not where the cutout
// would put it (item 2 of fx26 run 2b: placed as if cut out, with no cutout, the panel came down across the top of the head)
export const splitEnv = (env, split, cutout) => (cutout ? (({ SPLIT_NO_MASK, ...e }) => e)(env) : split ? (({ SPLIT_AS_MASKED, ...e }) => e)(env) : env);
export function stage(build, log = () => {}) {
  const dir = join(build, 'quick'), home = join(dir, 'keep'), tmp = join(dir, 'parts'), t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(0), used = new Set();
  if (!existsSync(join(build, 'cut.json'))) throw new Error('make a draft first');
  rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true }); mkdirSync(home, { recursive: true });
  const abs = f => (typeof f === 'string' && f && !isAbsolute(f) && !/^[a-z]+:/i.test(f) && existsSync(resolve(build, f)) ? resolve(build, f) : f);
  let { cut, caps } = asRendered(build); ({ cut, caps } = PL.timed(cut, caps, build, PY)); caps = caps || { flips: [] }; const size = sizeOf(cut), sz = size[0] === SIZE[0] ? [] : [size]; // sz: in a file's key only off the vertical size, so a vertical job's files stay as they were
  // a file made once for what it is made of
  const once = (k, ext, fn) => { const f = join(home, k + ext); used.add(basename(f)); if (!existsSync(f)) { const t = join(home, 't-' + k + ext); fn(t); renameSync(t, f); } return f; };
  const len = R.timeline(cut).total, S = cut.segs, small = new Map(), sig = PL.pictureSig(cut, build, caps), G = groupsOf(cut, { seconds: 4, shots: 3, caps }), total = Math.round(len * 24);
  for (const s of S) { const f = abs(s.file); if (!small.has(f)) small.set(f, once('px-' + key(made(f), ...sz), '.mp4', t => ff('-i', f, '-vf', `scale=${size[0]}:-2`, '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '20', '-c:a', 'copy', t))); }
  const px = { ...cut, segs: S.map(s => ({ ...s, file: small.get(abs(s.file)) })) }, N = G.map(g => g.frames); N[N.length - 1] = total - N.slice(0, -1).reduce((a, b) => a + b, 0); // every group has its exact frames, so the picture stays with the sound
  const env = { SAMPLE_SCALE: size.join('x'), SAMPLE_FAST: '1', SAMPLE_MUTE: '1', SPLIT_NO_MASK: '1', ...(PL.ready() ? { SPLIT_AS_MASKED: '1' } : {}) };
  // the titles that leave on a cut are the transition there (kit/look.cjs), so the titles are part of a piece
  // a piece is drawn with the titles whose exit leaves on a cut in it, on its own clock: assemble.cjs makes the same move as the render there
  const exits = JSON.stringify(LK.cutsOf(cut, caps).map(x => (x && x.exit ? [x.exit, x.text] : null))), titlesOf = g => ({ titleExit: caps.titleExit, flips: (caps.flips || []).filter(f => f.mode === 7 && +f.end >= g.t0 - 0.25 && +f.end <= g.t0 + g.dur + 0.25).map(({ words, ...f }) => ({ ...f, start: +f.start - g.t0, end: +f.end - g.t0 })) });
  const piece = (g, i, full, fz) => { const c = sampleCut(px, [g], build); if (g.last) c.tail = cut.tail; if (i) c.segs[0].fadeIn = 0; delete c.bed; Object.assign(c, { sfx: {}, sfxHits: [], ...(full ? {} : { inserts: [], hits: [] }) });
    const face = full && fz && c.inserts.some(x => SPL.SPLIT.includes(x.place)) ? { fps: fz.fps, zones: fz.zones.slice(Math.round(g.t0 * fz.fps), Math.ceil((g.t0 + g.dur) * fz.fps) + 1) } : null;
    // HEAD IN FRONT on a split screen (kit/head-front.cjs): with the light cutout of those moments your head stands over the panel here too, as in the render. Without it the head was cut off at the seam
    const spans = full && PL.ready() ? c.inserts.filter(x => !x.skip && SPL.SPLIT.includes(x.place) && +x.dur > 0).map(x => [Math.max(0, +x.at - 0.1), +x.at + +x.dur + 0.1]) : []; let mk = null;
    if (spans.length) try { const you = piece(g, i, false); mk = once('mk-' + key(basename(you), spans), '.mkv', t => execFileSync(FXPY, [join(KIT, 'outline.py'), 'mask', you, t, ...spans.map(w => w.map(x => x.toFixed(2)).join('-'))], { env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })); } catch { log('note: the light cutout did not run, so on the split screen your head stays under the panel'); }
    const en = splitEnv(env, spans.length > 0, !!mk); if (mk) c.mask = mk;
    return once('pc-' + key(PL.PIECE.map(k => c[k] ?? null), c.inserts.map(x => made(x.file)), face, en, exits, mk && basename(mk)), '.mp4', t => { const d = join(tmp, (full ? 'b' : 'h') + i); rmSync(d, { recursive: true, force: true }); mkdirSync(d); /* a try that stopped left its folder: the second one said "EEXIST" and the real reason was lost */ writeFileSync(join(d, 'cut.json'), JSON.stringify(c)); writeFileSync(join(d, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(titlesOf(g)) + ';\n'); if (face) writeFileSync(join(d, 'facezone.json'), JSON.stringify(face)); node(d, 'assemble.cjs', ['o.mp4'], en); renameSync(join(d, 'o.mp4'), t); }); };
  const join2 = (list, name) => once(name + '-' + key(list.map(f => basename(f)), N), '.mp4', t => ff(...list.flatMap(f => ['-i', f]), '-filter_complex', list.map((_, i) => `[${i}:v]fps=24,tpad=stop=12:stop_mode=clone,trim=end_frame=${N[i]},setpts=PTS-STARTPTS[v${i}]`).join(';') + ';' + list.map((_, i) => `[v${i}]`).join('') + `concat=n=${list.length}:v=1:a=0[v]`, '-map', '[v]', '-r', '24', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', t));
  // you alone, for your face and your outline: kept for the render, which then puts the words in the same places
  let head = null; const alone = () => { head = head || join2(G.map((g, i) => piece(g, i, false)), 'head'); if (!existsSync(join(dir, 'head.mp4'))) copyFileSync(head, join(dir, 'head.mp4')); };
  rmSync(join(dir, 'head.mp4'), { force: true }); let fz = null; try { fz = PL.face(build, sig, dir, 'head.mp4', alone, PY); } catch { log('note: no face was found, so words are not kept off it'); }
  // B-roll boxes find their spots before the picture is made: one with none fills the frame
  const notes = PL.insets(caps, cut, fz); px.inserts = cut.inserts;
  const picture0 = join2(G.map((g, i) => piece(g, i, (cut.inserts || []).some(x => !x.skip && +x.at < g.t0 + g.dur && +x.at + +x.dur > g.t0) || (cut.hits || []).concat(cut.dropHits || []).some(h => h[0] >= g.t0 && h[0] < g.t0 + g.dur), fz)), 'all'); log(`the picture, small: ${sec()} s`);
  // the effects of the render's last pass, in the look of the reel. They are asked for this size: left alone they come back 1080 wide, and the
  // last step, which lays the cutout and the words over a picture of that size, stops on a picture of another size
  // no camera move under a page on the split (zoomed, the panel showed only its byline) nor on a line with its big word above the head (lap5c, kit/camera-plan)
  const fx = LK.effectsIn(LK.open(build).look.paint, CAMP.effectsFor(build, ahead(build).effects, cut.inserts).effects.map(({ captions, sfx, ...e }) => e)); let picture = picture0, moves = null;
  if (fx.effects.length && PL.ready()) try { let said = null; picture = once('fx-' + key(basename(picture0), fx, size, 'moves', ...namesOf(build)), '.mp4', t => { const p = join(tmp, 'fx.json'); writeFileSync(p, JSON.stringify(fx)); said = execFileSync(FXPY, [join(ROOT, 'effects', 'fx_runner.py'), '--plan', p, '--names', join(dirname(build), 'name-list.json'), '--moves', join(tmp, 'moves.json'), '--width', String(size[0]), picture0, t], { cwd: tmp, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 << 20, env: { ...process.env, PYTHONUTF8: '1', FX_MATTE: '' } }); }); /* the runner's notes, a word left out among them, kept beside the clip: a later run (the storyboard's, then a quick render) that reuses it says them too */ const nf = picture.replace(/\.mp4$/, '.notes.txt'); used.add(basename(nf)); moves = picture.replace(/\.mp4$/, '.moves.json'); used.add(basename(moves)); if (said != null && existsSync(join(tmp, 'moves.json'))) copyFileSync(join(tmp, 'moves.json'), moves); if (said != null) writeFileSync(nf, said.split(/\r?\n/).filter(l => /^note: /.test(l)).join('\n')); for (const l of existsSync(nf) ? readFileSync(nf, 'utf8').split('\n').filter(Boolean) : []) { log(l); notes.push(l.replace(/^note: /, '')); } } catch (e) { log('note: the effects could not be drawn here: ' + String(e.stderr || e.message).trim().split('\n').pop()); }
  // the words
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); const cut2 = { ...cut, segs: S.map(s => ({ ...s, file: abs(s.file) })), inserts: (cut.inserts || []).map(s => ({ ...s, file: abs(s.file) })) }; writeFileSync(join(dir, 'cut.json'), JSON.stringify(cut2));
  if (fz) { PL.faceInto(caps, cut, fz); caps.faceTrack = FM.face(caps.faceTrack, moves) || caps.faceTrack; } PL.behind(caps, cut); // the words go where the head is after the effects, as in the render (kit/fx-mask.cjs)
  PL.lines(caps, build, sig, dir, 'head.mp4', alone, PY, log);
  const behind = PL.ready() ? behindOf(caps, cut, len) : []; if (PL.ready()) delete caps.personMask; else caps.personMask = false;
  for (const f of caps.flips || []) for (const k of ['src', 'icon', 'logo']) if (f[k]) f[k] = abs(f[k]); if (caps.logo) caps.logo = abs(caps.logo);
  writeFileSync(join(dir, 'captions.js'), 'window.CAPTIONS=' + JSON.stringify(caps) + ';\n'); for (const f of ['theme.js', 'fonts.js']) if (existsSync(join(build, f))) copyFileSync(join(build, f), join(dir, f));
  writeFileSync(join(dir, 'fxzones.js'), 'window.FXZONES=' + JSON.stringify(PL.fxZones(ahead(build).effects)) + ';\n');
  for (const f of readdirSync(home)) if (!used.has(f)) rmSync(join(home, f), { force: true }); rmSync(tmp, { recursive: true, force: true }); rmSync(join(dir, 'head.mp4'), { force: true });
  return { dir, picture, size, cameraEffects: picture !== picture0 ? fx.effects : [], cut: px, real: cut2, caps, len, behind, env, notes };
}

// the finished quick render takes its place. On Windows the Studio page's video keeps the last one open, which blocks a
// rename over it (EPERM) but not a rename of it: the old one is moved aside first, and asides from earlier runs are
// removed once nothing holds them. If the finished one is held too, the old one goes back and stays playable, the
// finished one stays as the part, and the first refusal is the error. The board only ever shows quick.mp4 from this folder
export function publish(part, out) {
  const dir = dirname(out), name = basename(out, '.mp4'), old = new RegExp(`^${name}\\.old-\\d+\\.mp4$`);
  for (const f of readdirSync(dir)) if (old.test(f)) try { rmSync(join(dir, f)); } catch {}
  try { renameSync(part, out); } catch (e) {
    if (!['EPERM', 'EBUSY', 'EACCES'].includes(e.code) || !existsSync(out)) throw e;
    const aside = join(dir, `${name}.old-${Date.now()}.mp4`); renameSync(out, aside);
    try { renameSync(part, out); } catch { renameSync(aside, out); throw e; }
  }
}

export function make(job, log = () => {}) {
  const build = buildOf(job), dir = dirOf(job), out = fileOf(job), t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(0), sig = existsSync(join(build, 'cut.json')) ? sigOf(build) : null, sf = join(dir, 'quick.sig');
  if (isFresh(job)) { log('quick preview: nothing changed since the last one'); return out; } rmSync(sf, { force: true });
  const { picture, cut: px, real: cut, len, behind, env } = stage(build, log), abs = f => (typeof f === 'string' && f && !isAbsolute(f) && existsSync(resolve(build, f)) ? resolve(build, f) : f);
  // the sound: the same mix as the render, over an empty picture
  const snd = join(dir, 'parts', 'sound'); mkdirSync(snd, { recursive: true }); ff('-f', 'lavfi', '-i', `color=black:s=64x114:r=24:d=${len.toFixed(3)}`, '-pix_fmt', 'yuv420p', join(snd, 'black.mp4'));
  { const c = { ...px, hits: [], inserts: [] }; for (const k of ['overlay', 'titles', 'panels', 'mask', 'person', 'headMask', 'frame', 'dropHits']) delete c[k]; if (c.bed && !R.isBed(c.bed)) c.bed = abs(c.bed); if (c.sounds) c.sounds = Object.fromEntries(Object.entries(c.sounds).map(([k, s]) => [k, { ...s, file: abs(s.file) }])); writeFileSync(join(snd, 'cut.json'), JSON.stringify(c)); node(snd, 'assemble.cjs', ['o.mp4'], { ...env, SAMPLE_MUTE: '', SAMPLE_SCALE: '64x114', BASE: 'black.mp4' }); }
  for (const d of ['ovl', 'ovlt', 'ovlp']) rmSync(join(dir, d), { recursive: true, force: true });
  node(dir, 'render.mjs', [len.toFixed(2)], { FPS: '12', SHOWN_FPS: '24' }); /* drawn at half the frames, read at all of them */ log(`quick preview: words done in ${sec()} s`);
  // the light cutout, only where something sits behind the person: what the draft has there, and the titles the page put there because they lie on the head (kit/head-front.cjs)
  let lay = null; try { lay = JSON.parse(readFileSync(join(dir, 'layout.json'), 'utf8')); } catch { /* no report: only what the draft has */ } const under = PL.ready() ? HF.windows(lay, len, behind) : behind;
  let mask = null; if (under.length && existsSync(join(dir, 'ovlt'))) try { execFileSync(FXPY, [join(KIT, 'outline.py'), 'mask', picture, 'mask.mkv', ...under.map(w => w.map(x => x.toFixed(2)).join('-'))], { cwd: dir, env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); mask = join(dir, 'mask.mkv'); } catch { log('note: the light cutout did not run, so words behind the person are drawn in front'); }
  const [w, h] = sizeOf(cut), sc = `scale=${w}:${h}`, fit = w * 16 === h * 9 ? sc : `format=rgba,scale=-2:${h},pad=${w}:${h}:(ow-iw)/2:0:color=black@0`, layer = existsSync(join(dir, 'ovlt')), cards = existsSync(join(dir, 'ovlp')), a = ['-i', picture, '-framerate', '12', '-i', join(dir, 'ovl', '%04d.png'), ...(layer ? ['-framerate', '12', '-i', join(dir, 'ovlt', '%04d.png')] : []), ...(layer && mask ? ['-i', mask] : []), ...(cards ? ['-framerate', '12', '-i', join(dir, 'ovlp', '%04d.png')] : []), '-i', join(snd, 'o.mp4')], si = 2 + layer + (layer && mask ? 1 : 0) + cards;
  // full frame B-roll covers the words behind the person, as in the render. The words have half the frames, so their last one stays up (repeat)
  const full = (cut.inserts || []).filter(x => !x.skip && +x.dur > 0 && (!x.place || x.place === 'full')).map(x => `between(t,${(+x.at).toFixed(3)},${(+x.at + +x.dur - 0.01).toFixed(3)})`), on = full.length ? `:enable='not(${full.join('+')})'` : '';
  const below = layer ? `[2:v]${fit}[t];` + (mask ? `[0:v]split[b][p];[b][t]overlay=eof_action=repeat${on}[bt];[3:v]format=gray,${sc},fps=24[m];[p][m]alphamerge[pp];[bt][pp]overlay=eof_action=pass[g];` : `[0:v][t]overlay=eof_action=repeat${on}[g];`) : '[0:v]null[g];';
  const over = cards ? `[${si - 1}:v]${fit}[c];[g][c]overlay=eof_action=repeat[gc];` : ''; // screen cards, over the picture and under the words
  if (!quickComposite({ len, dir, picture, mask, sound: join(snd, 'o.mp4'), out: out + '.part.mp4', size: [w, h], full: (cut.inserts || []).filter(x => !x.skip && +x.dur > 0 && (!x.place || x.place === 'full')).map(x => [+(+x.at).toFixed(3), +(+x.at + +x.dur - .01).toFixed(3)]) })) ff(...a, '-filter_complex', `${below}${over}[1:v]${fit}[o];[${cards ? 'gc' : 'g'}][o]overlay=eof_action=repeat,format=yuv420p[v]`, '-map', '[v]', '-map', `${si}:a`, '-r', '24', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out + '.part.mp4');
  publish(out + '.part.mp4', out); writeFileSync(sf, sig); for (const d of ['parts', 'ovl', 'ovlt', 'ovlp', 'mask.mkv', 'maskcache']) rmSync(join(dir, d), { recursive: true, force: true });
  log(`quick preview: ${len.toFixed(1)} s of video in ${sec()} s`); return out;
}
// every frame from a to b of the quick preview, 48 a sheet, at most 4 sheets at a time
export function watch(job, a = 0, b = Infinity) {
  const dir = dirOf(job), shown = JSON.parse(readFileSync(join(dir, 'shown.json'), 'utf8')), flags = JSON.parse(readFileSync(join(dir, 'textflags.json'), 'utf8')).flags, f0 = Math.max(0, Math.round(a * 24)), f1 = Math.min(shown.frames - 1, Math.round(b * 24) - 1), out = join(dir, 'watch'), sheets = [];
  if (!(f1 > f0)) throw new Error(`nothing there: the draft is ${(shown.frames / 24).toFixed(1)} s long`); rmSync(out, { recursive: true, force: true }); mkdirSync(out);
  for (let f = f0; f <= f1 && sheets.length < 4; f += 48) { const z = Math.min(f1, f + 47), file = join(out, `frames-${String(f).padStart(5, '0')}-${z}.jpg`); execFileSync(PY, [join(KIT, 'frames_log.py'), 'sheet', fileOf(job), file, '--frames', `${f}-${z}`], { env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }); sheets.push({ file, from: +(f / 24).toFixed(2), to: +((z + 1) / 24).toFixed(2) }); }
  const last = sheets[sheets.length - 1].to;
  return { sheets, text: flags.filter(x => x.at < last && x.end > f0 / 24), next: `Read every sheet, frame by frame.${last < (f1 + 1) / 24 - 0.03 ? ` Then go on with from: ${last}.` : ''} Fix what is wrong, draft again and watch that card again.` };
}
if (process.argv[1] && resolve(process.argv[1]) === ME) { const i = process.argv.indexOf('--name'); try { console.log('wrote ' + make(process.argv[i + 1], x => console.log(x)).slice(ROOT.length + 1) + ' len quick'); } catch (e) { console.error(String(e.stderr || e.message).trim().split('\n').slice(-12).join('\n')); process.exit(1); } } // the first lines of what ffmpeg says have the reason
