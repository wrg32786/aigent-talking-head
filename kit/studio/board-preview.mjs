// Storyboard previews: frames of each card as the render will draw them (picture with its B-roll, effects, black and white and colors,
// words behind and in front of the person, graphics, scenes, and a picture in the middle of every drawn transition, with the cut's name on
// it), so all of it can be judged before a render. The picture and the place of every word come from the quick preview
// (kit/studio/quick-render.mjs stage), which places words the way the render does. The text check of the whole draft comes with them.
//   node kit/studio/board-preview.mjs jobs/<job>/build      writes build/storyboard/previews.json and the JPGs
import { check as checkEye } from './eye-check.mjs';
import { createHash } from 'crypto';
import { execFileSync, spawn } from 'child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'fs';
import { basename, dirname, join, resolve } from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
import {drawMotion} from './storyboard-motion.mjs';
import Handles from '../handles.cjs';
import { aheadFile, laneFile } from './as-rendered.mjs';
import {moves as cameraMoves, writeStrips} from './camera-review.mjs';
import { stage } from './quick-render.mjs';
import { PY } from '../logo-fetch.mjs';
import * as WC from './wide-cut.mjs';
const require = createRequire(import.meta.url), R = require('../rules.cjs'), PFI = require('../plan-fidelity/index.cjs'), LK = require('../look.cjs');
const Head = require('../head-front.cjs');
const KIT = dirname(dirname(fileURLToPath(import.meta.url))), ROOT = dirname(KIT), ME = fileURLToPath(import.meta.url);
const FXPY = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const r3 = x => +(+x).toFixed(3), read = f => { try { return readFileSync(f, 'utf8'); } catch { return ''; } };
const clock = t => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const parse = text => { try { return JSON.parse(text); } catch { return null; } };
// the job's list of effect names (effects/fx_runner.py name_list), as text; [] with no file, so a job without one keeps its old signature
export const namesOf = build => { const f = join(build, '..', 'name-list.json'); return existsSync(f) ? [read(f)] : []; };

export function sigOf(build, version = '10') {
  const inputs = ['captions.js','cut.json','theme.js'].map(f => join(build,f)).concat(laneFile(build),aheadFile(build)).map(read);
  const cut = parse(inputs[1]), lane = parse(inputs[3]);
  const files = [cut?.segs, cut?.inserts, lane?.inserts].filter(Array.isArray).flat()
    .map(entry => entry?.file).filter(file => typeof file === 'string' && file.length);
  const media = [...new Set(files)];
  const stamps = media.map(file => {
    let st;
    try { st = statSync(resolve(build,file), {throwIfNoEntry:false}); } catch { /* Unreadable media has no stamp. */ }
    return [file,st?.size,st?.mtimeMs,st?.ctimeMs];
  });
  const wide = WC.stamp(dirname(build)); // a cut in HyperFrames: its parts and their renders (only then, so other boards keep their signature)
  return createHash('sha1').update(JSON.stringify([version,inputs,stamps,read(join(build,'..','spoken-fx.json')),...namesOf(build),...(wide ? [wide] : [])])).digest('hex').slice(0,16);
}
function hasPicture(shot) {
  try {
    const st = shot?.file && statSync(shot.file, {throwIfNoEntry:false});
    return st?.isFile() && st.size > 0;
  } catch { return false; }
}
// Text findings belong to the matching manifest even while its picture files are unavailable.
export function previewState(build, version) {
  const sig = sigOf(build, version);
  const manifest = parse(read(join(build, 'storyboard', 'previews.json')));
  const current = manifest?.sig === sig && Array.isArray(manifest.shots);
  if (!current || !manifest.shots.length || !manifest.shots.every(hasPicture)) return {sig,current,pictures:null};
  if (Array.isArray(manifest.motion)) {
    const motion = manifest.motion.filter(hasPicture);
    if (motion.length < manifest.motion.length) return {sig,current,pictures:{...manifest,motion,motionWarning:'Some motion previews are unavailable.'}};
  }
  return {sig,current,pictures:manifest};
}
export const saved = (build, version) => previewState(build, version).pictures;

// every cut of a draft with the word it lands on: scene cuts, and B-roll coming in or going. caps: a cut that a title's exit owns is named as the render draws it
// (planned: what the cut itself says, lead and dur: the move plays that much before the cut, for so long; lap5d: a shrink-to-card was called a cut)
export function cutsOf(cut, words, caps = null, sourceLength) {
  const word = t => { const w = (words || []).reduce((a, x) => (!a || Math.abs(x.start - t) < Math.abs(a.start - t) ? x : a), null); return w && Math.abs(w.start - t) < 0.6 ? String(w.word).trim() : null; };
  const ends = x => (x.keepGap ? [] : [['broll out', +x.at + +x.dur, x.cutOut, (x.fx || {}).out]]), mv = caps ? LK.cutsOf(cut, caps) : [], own = (x, t) => (mv[x.i] && mv[x.i].exit ? { transition: mv[x.i].exit, planned: t, lead: mv[x.i].lead, dur: mv[x.i].d, title: mv[x.i].text } : { transition: t, dur: t === 'cut' ? 0 : (mv[x.i]?.d || x.s.transitionDur || 0), lead: mv[x.i]?.lead || 0 });
  const handleOf = i => {
    if (!sourceLength || !mv[i]?.m || mv[i].exit) return {};
    const prev = cut.segs[i-1], handle = Handles.shortage(prev,sourceLength(prev.file),mv[i]);
    return handle ? {handle} : {};
  };
  return [...R.timeline(cut).segs.slice(1).map(x => ({ ...handleOf(x.i), kind: 'scene', at: r3(x.start), explicitCut: R.plainCuts(cut) || x.s.transition === 'cut', ...(x.s.recut && !x.s.wordCut && !x.s.wordWas && !('heldTransition' in x.s) ? { fromLook: cut.styleLook || 'the reference' } : {}), ...own(x, x.s.transition || (cut.glitch === false ? 'cut' : (cut.hits || []).some(h => Math.abs(h[0] - x.start) < 0.06) ? 'glitch' : 'cut')) })),
    ...(cut.inserts || []).filter(x => !x.skip && +x.dur > 0).flatMap(x => [['broll in', +x.at, x.cutIn, (x.fx || {}).in], ...ends(x)]).map(([kind, at, c, fx]) => ({ kind, at: r3(at), transition: (c && c.transition) || fx || 'cut', ...(c?.seconds ? {dur:c.seconds} : {}) }))]
    .sort((a, b) => a.at - b.at).map(c => ({ ...c, word: word(c.at) }));
}

// the moments that show everything on a card, six at most: each title, graphic and B-roll shot once it has settled
export function momentsOf(card, flips, inserts) {
  // the last 0.3 s or so of a title or graphic is its way out (kit/overlay.html): half gone, it cannot be judged. One up for less than that has no picture
  const spans = [...flips.filter(f => f.mode !== 0 && f.end - f.start > 0.3).map(f => { const a = +f.start, b = +f.end > 90 ? a + 4 : +f.end, w = Array.isArray(f.words) && f.words.length ? f.words[f.words.length - 1][0] + 0.25 : a + (b - a) * 0.55, all = Math.min(w, b - 0.15); return [all, Math.max(all, b - 0.3)]; }),
    ...flips.filter(f => f.mode === 0 && f.end > card.start && f.start < card.end).map(f => {
      const a = Math.max(card.start,f.start), b = Math.min(card.end,f.end);
      return [(a+b)/2,(a+b)/2];
    }),
    ...inserts.filter(x => !x.skip && +x.dur > 0).map(x => [+x.at + Math.min(0.4, x.dur * 0.4), +x.at + x.dur - Math.min(0.3, x.dur * 0.3)])]
    .map(([a, b]) => [Math.max(a, card.start + 0.04), Math.min(b, card.end - 0.04)]).filter(([a, b]) => b >= a).sort((a, b) => a[1] - b[1]);
  const out = []; for (const [a, b] of spans) if (!out.some(t => t > a - 0.1 && t < b + 0.1)) out.push(b); // a tenth of a second away is the same picture
  // six at most, and then one more for each planned element none of them shows (lap3c: a page panel and a word cluster fell between the stills)
  const six = out.slice(0, 6), more = PFI.stillTimes(flips.filter(f => f.start < card.end && f.end > card.start), inserts.filter(x => +x.at < card.end && +x.at + +x.dur > card.start), six).filter(t => t > card.start && t < card.end);
  return (out.length ? [...six, ...more].sort((a, b) => a - b) : [(card.start + card.end) / 2]).map(t => +t.toFixed(2));
}

// the middle of every transition that draws something: { n, at, t, tx }
const PLAIN = new Set(['cut', 'match-cut', 'glitch']);
export const movesOf = (cut, cards) => cards.flatMap(c => (c.cuts || []).filter(x => !PLAIN.has(x.transition)).map(x => { const s = R.timeline(cut).segs.find(g => Math.abs(g.start - x.at) < 0.06), d = x.dur || (x.kind === 'scene' ? +((s && s.s.transitionDur) || (R.xfadeMode(x.transition) || {}).seconds || 0.3) : 0.35); return { n: c.n, at: x.at, t: r3(x.at + (x.kind === 'broll out' ? -d / 2 : d / 2) - (x.lead || 0)), tx: x.transition }; })).slice(0, 24);

// ffmpeg's select for a list of frames. ffmpeg refuses a plain sum of 101 terms (its parser goes 100 deep), so the sum is in groups of 50: good to 2,500 frames
export const selectOf = frames => { const groups = []; for (let i = 0; i < frames.length; i += 50) groups.push(`(${frames.slice(i, i + 50).map(n => `eq(n,${n})`).join('+')})`); return `select='${groups.join('+')}'`; };

// a video cut in HyperFrames (kit/studio/wide-cut.mjs), every part rendered: each card's pictures are frames of the newest render of
// the part playing then, half the cut's frame (960x540 at 16:9), so the board shows the cut as rendered and not a 9:16 draft.
// A second past a part's end, or in a gap, takes the nearest part's frame. -> false when a part has no render yet: the draft's pictures then
export function makeWide(build, cards, cut = WC.read(dirname(build))) {
  if (!cut || cut.parts.some(p => !p.render)) return false;
  const sig = sigOf(build), dir = join(build, 'storyboard'), last = cut.parts.at(-1), w = Math.round(cut.w / 2 / 2) * 2, h = Math.round(cut.h / 2 / 2) * 2; mkdirSync(dir, { recursive: true });
  // a seek past a render's last frame draws nothing, so every one stays a quarter second inside its part
  const at = t => { const p = WC.partAt(cut, t) || (t >= last.end ? { part: last, t: Infinity } : { part: cut.parts.find(x => x.at > t), t: 0 }); return { ...p, t: +Math.max(0, Math.min(p.t, p.part.end - p.part.at - 0.25)).toFixed(3) }; };
  const shots = cards.flatMap(c => [...new Set([c.start + Math.min(0.3, (c.end - c.start) / 4), (c.start + c.end) / 2].map(r3))].map((t, k) => ({ n: c.n, k, t, out: join(dir, `pv-${sig}-${c.n}-${k}.jpg`) })));
  for (const s of shots) { const p = at(s.t); s.part = p.part.composition; execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(p.t), '-i', p.part.render, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-q:v', '3', s.out]); }
  const notes = cut.parts.filter(p => p.stale).map(p => `${p.composition} changed after its last render: its pictures here are that render.`);
  for (const f of readdirSync(dir)) if ((f.startsWith('pv-') && !f.includes(sig)) || ['shown.json', 'layout.json', 'textflags.json', 'facezone.json'].includes(f)) rmSync(join(dir, f), { force: true }); // the draft's text checks are of another picture
  writeFileSync(join(dir, 'previews.json'), JSON.stringify({ sig, wide: { frame: [cut.w, cut.h], parts: cut.parts.map(({ composition, at, end, stale }) => ({ composition, at, end, stale })) }, motion: [], ...(notes.length ? { notes } : {}), shots: shots.map(({ n, k, t, out, part }) => ({ n, k, t, file: out, part })) }));
  return true;
}

// cards: [{ n, start, end, cuts, effects }]
async function make(build, cards) {
  if (makeWide(build, cards)) return;
  const sig = sigOf(build), dir = join(build, 'storyboard'), tmp = join(dir, 'tmp'); rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp, { recursive: true });
  const P = stage(build), { caps, real: cut } = P, said = (c, t) => (c.effects || []).filter(e => e.placed === 'spoken' && t >= e.at - 0.1 && t < e.at + e.seconds + 0.1).map(e => `+ ${e.label || e.id}`); // an effect that goes on the finished reel
  const strips = cameraMoves(cut, LK.open(P.dir).look, P.cameraEffects);
  const probes = [...new Set(strips.flatMap(s => s.times))].map((t, i) => {
    const n = cards.find(c => c.start <= t && t < c.end)?.n ?? cards.at(-1)?.n;
    return {n, k:'m'+i, t};
  });
  const shots = [...cards.flatMap(c => momentsOf(c, caps.flips || [], cut.inserts || []).map((t, k) => ({ n: c.n, k, t, mark: [...(k ? [] : (c.cuts || []).slice(0, 2).map(x => `${x.transition} ${clock(x.at)}`)), ...said(c, t)].join('   ') || null }))),
    ...movesOf(cut, cards).map((m, i) => ({ ...m, k: 'x' + i, mark: `${m.tx} ${clock(m.at)}` })), ...probes];
  // the picture at each of them
  const last = Math.round(P.len * 24) - 1, frame = t => Math.max(0, Math.min(last, Math.round(t * 24))), want = [...new Set(shots.map(s => frame(s.t)))].sort((a, b) => a - b);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', P.picture, '-vf', selectOf(want), '-fps_mode', 'passthrough', join(tmp, 'p%03d.png')]);
  for (const s of shots) s.picture = join(tmp, `p${String(want.indexOf(frame(s.t)) + 1).padStart(3, '0')}.png`);
  // and the words on it
  const od = P.dir, py = existsSync(FXPY) ? FXPY : PY, env = { ...process.env, PYTHONUTF8: '1' }; for (const d of ['stills-front', 'stills-titles', 'stills-panels']) rmSync(join(od, d), { recursive: true, force: true });
  execFileSync(process.execPath, [join(KIT, 'render.mjs'), P.len.toFixed(2), [...new Set(shots.map(s => s.t))].join(',')], { cwd: od, stdio: 'pipe', env: { ...process.env, STILLS_LAYERS: '1', TEXTCHECK: '0', FACECHECK: '0', FRAMECHECK: '1', STORYBOARD_TITLE_INK: '1' } });
  let shows = []; try { shows = JSON.parse(read(join(od, 'framecheck.json'))); } catch {}
  for (const f of ['shown.json', 'layout.json', 'textflags.json', 'facezone.json']) if (existsSync(join(od, f))) copyFileSync(join(od, f), join(dir, f)); // what is where, for a click on a picture (kit/studio/point-at.mjs), and the text check
  shots.forEach(s => { const f = `t${s.t.toFixed(2)}.png`; Object.assign(s, { front: join(od, 'stills-front', f), behind: join(od, 'stills-titles', f), panels: join(od, 'stills-panels', f), out: join(dir, `pv-${sig}-${s.n}-${s.k}.jpg`) }); });
  if (shots.some(s => !existsSync(s.front))) throw new Error('The storyboard text layer was not captured.');
  for (const s of shots) {
    const titles = shows.find(f => f.t === s.t)?.titleInk;
    const track = caps.faceTrack, zone = track?.zones[Math.round(s.t*track.fps)];
    if (titles?.length) {
      s.titleInk = titles;
      if (zone) Object.assign(s,{headBox:Head.head(zone),zone});
    }
  }
  for (const frame of shows) delete frame.titleInk;
  writeFileSync(join(tmp, 'compose.json'), JSON.stringify({ font: join(KIT, 'fonts', 'ArchivoBlack-Regular.ttf'), shots, ...(P.size[0] === 540 ? {} : { size: P.size }) }));
  let hid = []; { const o = execFileSync(py, [join(KIT, 'outline.py'), 'compose', join(tmp, 'compose.json')], { env, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim().split('\n').pop(); try { hid = JSON.parse(o); } catch {} }
  let motion = [], motionWarning;
  try { motion = await drawMotion(cards,P,dir,sig); }
  catch { motionWarning = 'Motion previews are unavailable for this board. Check the selected processing backend and redraw.'; }
  const cameraStrips = writeStrips(strips, new Map(probes.map(s => [s.t,s.out])), {python:py, sheets:join(KIT,'sheets.py'), dir, sig});
  for (const f of readdirSync(dir)) if (f.startsWith('pv-') && !f.includes(sig)) rmSync(join(dir, f), { force: true });
  writeFileSync(join(dir, 'previews.json'), JSON.stringify({ sig, motion, motionWarning, picture:basename(P.picture), cameraStrips, ...(P.notes.length ? { notes: P.notes } : {}), shots: shots.map(({ n, k, t, out, tx }, i) => ({ n, k, t, file: out, ...(tx ? { transition: tx } : {}), shows: { ...(shows.find(x => x.t === t) || {}), covered: typeof hid[i] === 'number' ? hid[i] : hid[i]?.covered ?? null,...(hid[i]?.titles ? {titleOverlaps:hid[i].titles} : {}) } })) }));
  try { checkEye(dirname(build)); } catch (err) { console.warn('Eye check skipped:', err.message); }
  rmSync(tmp, { recursive: true, force: true }); for (const d of ['stills-front', 'stills-titles', 'stills-panels']) rmSync(join(od, d), { recursive: true, force: true });
}

// why a run failed, from what it printed: the exception, else the first thing the program that failed said. Never the line of code Node prints above an error
export function whyOf(err, fallback = 'the pictures could not be drawn') {
  const lines = err.split('\n');
  const cause = lines.slice(lines.findIndex(l => /^Error: Command failed/.test(l)) + 1);
  const reason = lines.find(l => /^[\w.]*(error|exception)(: (?!command failed)|$)/i.test(l))
    || cause.find(l => !/^([\s[(}]|$|node[:.]|file:|note:|warning|error: command failed)/i.test(l))
    || cause.find(l => /^\[.+?\].*(?:error|failed|invalid|unavailable|cannot)/i.test(l));
  if (reason) return reason.replace(/^Error: /, '').slice(0, 300);
  const command = lines.filter(l => /^Error: Command failed: /.test(l)).at(-1) || '';
  const tool = command.match(/\b(ffmpeg|assemble\.cjs|render\.mjs|outline\.py)\b/)?.[1];
  const signal = lines.join('\n').match(/^\s*signal: '(SIG[A-Z]+)'/m)?.[1];
  if (signal) return `${tool || 'A storyboard subprocess'} stopped with ${signal}.`;
  return tool ? `${tool} failed while drawing the storyboard.` : fallback;
}

// ---------- Studio: one at a time, beside the server, never while a draft or render runs ----------
let child = null; const failed = new Map();
export const failedWhy = build => failed.get(sigOf(build)) || null;
export const stop = () => { if (child) { const c = child; child = null; try { process.platform === 'win32' ? c.kill() : process.kill(-c.pid, 'SIGKILL'); } catch {} } };
// -> { status: ready | building | failed | waiting, shots, why }
export function ensure(build, cards, { busy = false, onReady } = {}) {
  const p = saved(build); if (p && cards.every(c => p.shots.some(s => s.n === c.n))) return { status: 'ready', shots: p.shots, notes: p.notes };
  const sig = sigOf(build); if (failed.has(sig)) return { status: 'failed', shots: [], why: failed.get(sig) };
  if (busy || process.env.STUDIO_PREVIEWS === 'off') return { status: 'waiting', shots: [], why: busy ? 'a draft or render is running' : 'previews are off' };
  if (child && child.sig !== sig) stop();
  if (!child) {
    mkdirSync(join(build, 'storyboard'), { recursive: true }); const f = join(build, 'storyboard', 'cards.json'); writeFileSync(f, JSON.stringify(cards.map(({ n, start, end, cuts, effects }) => ({ n, start, end, cuts, effects }))));
    const c = spawn(process.execPath, [ME, build], { stdio: ['ignore', 'ignore', 'pipe'], detached: process.platform !== 'win32' }); child = c; c.sig = sig; let err = '';
    c.stderr.on('data', d => { err = (err + d).slice(-40000); }); c.unref();
    c.on('close', (code, signal) => { if (child !== c) return; child = null; if (code || signal) { failed.set(sig, whyOf(err, signal ? `The storyboard worker stopped with ${signal}.` : `The storyboard worker exited with code ${code}.`)); console.warn('storyboard previews: ' + failed.get(sig)); } else {
      try { if (sig === sigOf(build)) onReady?.(); }
      catch (e) { console.warn('Publishing storyboard previews: '+e.message); }
    } });
    c.on('error', e => { if (child === c) child = null; failed.set(sig, e.message); });
  }
  return { status: 'building', shots: [] };
}
if (process.argv[1] && resolve(process.argv[1]) === ME) { const b = resolve(process.argv[2]); await make(b, JSON.parse(read(join(b, 'storyboard', 'cards.json')))); }
