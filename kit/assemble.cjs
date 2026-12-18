// AIgent talking-head ad assembler. Run from the job's build/ folder (it holds ovl/ and cut.json).
//   node <kit>/assemble.cjs <out.mp4>
// Any number of segments from any source: HeyGen cinematic takes, phone or camera footage, or clips made by
// clip.py. Every segment is scaled to cover 1080x1920 (crop position per segment) and conformed to 24 fps and
// 48 kHz stereo, so real footage can replace a HeyGen take one for one.
//
// cut.json
// {
//   "segs": [ {"file":"../clips/clip-003.mp4","in":0.0,"out":6.2,"pad":0,"cropX":0.5,"cropY":0.5,"norm":false,"fadeIn":0.25}, ... ],
//   "tail": 0.3,                        seconds after the last piece: its own picture as far as it has any ("more" on it), else its last frame
//   "hits": [[11.66,24],[12.66,14]],     output-time glitch/shake hits [time, strength]
//   "sfx": {"F":[11.66],"D":[12.66]},    output times. F = cinematic woosh on cuts, D = quick woosh on card moves
//   "bed": "vinyl-sunrise" (a kit/music library name) or "music.wav", "bedStart": 0, "bedVol": 0.16, "bedNoFade": true, "bedFadeOut": 1.4,
//   "overlay": "ovl/%04d.png",           optional; leave out for a clean cut
//   "titles": "ovlt/%04d.png",           optional kinetic-title layer (render.mjs writes it); drawn under the person when
//   "mask": "mask.mkv",                  a person mask is given (kit/mask.py), else in front of the picture
//   "maskModel": "fast",                 fast (default on a CPU: birefnet-lite keyframes + flow), best (default on the cloud GPU: birefnet-portrait every frame), or a model name
//   "person": "person.mkv",              optional BGRA person layer from mask.py --person (edge-decontaminated)
//   "panels": "ovlp/%04d.png",           optional screen cards behind the head (render.mjs writes it), with
//   "headMask": "maskhead.mkv",          the crown mask (kit/headmask.py) drawn over them
//   "punch": 0.10                        zoom punch: every cut toggles a 10% punch-in (true = 0.10, false/absent = off)
//   "beatSync": true                     snap punches, SFX, title entrances and fx hits to the bed's beat grid
//                                        (default on when a bed is set; --no-beat-sync / false to leave times alone)
//   "beatWindow": 0.12                   max snap distance in seconds; speech cuts never move
//   "frame": { "name": "feed45", "h": 1350, "y0": 285, "expr": "..." }   a 4:5 or 1:1 version (kit/export-frame.cjs, with
//                                        BASE): the picture and its masks slide up and down so the face-tracked window
//                                        (kit/facewindow.cjs, expr) always lands on rows y0..y0+h; full b-roll is fitted
//                                        to that frame and the split layouts halve it. The caller crops the frame out.
//   "finish": "grain"                    optional film look on the picture (before titles): grain, vignette, chroma,
//                                        scan-lines, warm, cool, teal, crushed, mono, bleach. A list or {grain:0.4}
//                                        also works. Per segment: "finish" on a seg. No LUT or light-leak files.
// }
// Per segment, also: "bigPunch": true (an extra 12% push over 0.3 s from this cut; use it on the cut after the hook
// and the cut into the payoff), "punchDelay": 0.08 (start the punch this many seconds into the segment, set by beat-sync),
// "zoom": 1.15 (fixed zoom for this segment, overrides the toggle), "push": 0.07 (a slow push-in over the segment, minus
// for a pull-out; the reference's camera move), "punchY": 0.4
// (zoom centre, 0 top .. 1 bottom), "punchX": 0.5 (zoom centre, 0 left .. 1 right; kit/reframe.cjs sets zoom, punchX and
// punchY to match a reference's face size and eye line), "lut": "grade-shot-01.cube" (a 3D LUT on this segment, the
// base grade matched to a reference by kit/grade-match.cjs; finishes still go on top), "transition": "crossfade" (named transition INTO this segment, see
// kit/transitions.json; default is the hard cut with the glitch seam) and "transitionDur": 0.3.
// sfx keys: whoosh, swipe, boom, click, typing (the locked set in kit/rules.cjs), plus the legacy F and D. Each entry is a
// time or [time, gain]. "sfxHits": [{ "id": "01-cinematic-hit-a", "t": 4.2 }] places a pack sound (kit/sfx/sfx.json) so
// its hit point lands on t. fx.cjs auto-picks these from the effect plan unless --sfx off. Fewer and deeper: never a
// sound on every cut, the key moment gets the loudest one. SFX and the bed both duck under the voice.
// "sfxMap": true maps pack sounds to the moves (kit/sfx-map.cjs: whoosh on transitions, swipe on cards, pop on text,
// typing under a typewriter title, click on a big punch); "sfxCap": {"minGap":0.25,"per10":6} is the density cap, on by
// default ("sfxCap": false turns it off).
// "norm": true runs loudnorm -16 LUFS on that segment (raw camera audio sits near -32 LUFS; HeyGen and clip.py output do not need it).
// Env overrides: NOSFX=1, NOBED=1, BEDVOL=<n>, BEDNOFADE=1. "bedStart" (or --bed-start on npm run reel) is where the track begins.
// Effects pass (kit/fx.cjs drives these): BASEONLY=1 writes just the graded cut with the voice (no overlay, hits,
// sfx or bed) for the effects to draw on. BASE=<file> then uses that file as the picture instead of the segments,
// with the audio still built from the segments. OVL_OFF="a-b,c-d" hides the caption overlay in those output windows.
const { execFileSync } = require('child_process'); require('./tools.cjs'); // Studio's own ffmpeg first on PATH (local/tools.json)
const fs = require('fs');
const path = require('path');
// the look comes from kit/look.cjs alone: LOOK for the whole reel, .look on each shot and B-roll clip. C is the edit
const { look: LOOK, cut: C } = require('./look.cjs').open('.'); require('./fx-mask.cjs').over(C); // after an effects pass: the cut-outs that followed it
const CV = require('./canvas.cjs'), [CW, CH] = CV.canvas(C), run = CV.runner(execFileSync); // the edit's frame (cut.json "canvas"), and a test's dry run
// an insert with no file to play is left out: a fast run whose files are missing (kit/fastrun.cjs marks it "skip")
if (C.inserts) C.inserts = C.inserts.filter(s => s && s.file && !s.skip);
const out = process.argv[2] || 'out.mp4';
// Studio's step samples (kit/studio/step-sample.mjs): SAMPLE_SCALE=360x640 makes a small picture, SAMPLE_FAST=1 encodes
// fast and skips the caption pass (the page draws the words). Unset, nothing here changes.
const SS = /^\d+x\d+$/.test(process.env.SAMPLE_SCALE || '') ? process.env.SAMPLE_SCALE.replace('x', ':') : null, SF = !!process.env.SAMPLE_FAST, MUTE = !!process.env.SAMPLE_MUTE;
if (SF) delete C.overlay;
// the finished video: smaller and quicker, or finer and slower (Studio's Effort switch, kit/studio/core.mjs)
const ENC = { quick: ['-crf', '21', '-preset', 'veryfast'], best: ['-crf', '14', '-preset', 'slow'] }[process.env.REEL_EFFORT] || ['-crf', '17', '-preset', 'medium'], TAGS = ['-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709'], TAG = ',setparams=color_primaries=bt709:color_trc=bt709'; // TAG: ffmpeg 8 takes the transfer and primaries from the frames, so an untagged picture (the effects pass's) dropped them (the range and matrix the encode converts to from TAGS; a label there would skip that conversion); one set of colour tags on every reel and Modal chunk, whatever its first frame had (chunks join with -c copy; shortcut: BT.709 assumed, a BT.601 take would need its own)
const KIT = __dirname;
const R = require('./rules.cjs');
const SFXPLAN = require('./sfx-plan.cjs');
const SFXMAP = require('./sfx-map.cjs'), VOL = require('./sound-volume.cjs'); // how loud each sound plays, as a share of its own level
const SR = require('./sound-rule.cjs');
const B = require('./beats.cjs');
const XFX = require('./xfx.cjs'), GLS = require('./gl-seams.cjs');
const IG = require('./insert-gaps.cjs');
// snap covering inserts onto the 24 fps grid and close 1-5 frame holes
if (C.inserts && C.inserts.length) C.inserts = IG.snapInserts(C.inserts);
const A = 'aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS', SWS = 'sws_flags=bicubic+accurate_rnd+full_chroma_int;'; // SWS: every YUV <-> RGB step in a graph rounds exactly (a caption layer with alpha turns the reel RGBA; lut3d and curves work in RGB): the default scaler lost about a luma level each round trip, 3.5 on take 2's reel with effects (row 6386e5e6)
// loudnorm leaves a hole of up to 0.1 s in the times about 3 s before its end; counting the samples closes it
const LN = ',asetpts=N/SR/TB';
// the trailing fps=24 matters: after setpts the link loses its frame rate and tpad then silently adds nothing
const V = 'fps=24,format=yuv420p,setsar=1,settb=AVTB,setpts=PTS-STARTPTS,fps=24';
// cut.json "vignette": false leaves the corners alone (the house vignette takes about 15 levels off the picture's average brightness)
// "grade": false leaves the picture's own colours alone (a reference sets them)
const G = !LOOK.grade ? 'null' : "unsharp=5:5:0.3:3:3:0,eq=contrast=1.03:saturation=0.93:gamma=0.99,curves=all='0/0.02 0.5/0.495 1/0.975',noise=c0s=5:c0f=t+u" + (LOOK.vignette ? ',vignette=PI/6' : '');
const Gfin = LOOK.finish ? ',' + B.finishChain(LOOK.finish) : '';
const segs = C.segs, tail = C.tail ?? 0.3, hits = LOOK.hits, PZ = LOOK.punch;
// a take framed on its subject (kit/recreate.cjs frameSubject) keeps the punch on top of its framing zoom where there is room
const zoomOf = (s, i) => { if (i && s.look.transition === 'match-cut' && s.zoom == null && segs[i - 1].zoom == null) return zoomOf(segs[i - 1], i - 1); /* the same framing on both sides */ const p = 1 + (PZ && i % 2 === 1 ? PZ : 0); return s.zoom != null ? +s.zoom * (s.punchRoom ? p : 1) : p; };
const TL = R.timeline(C);
// a title's exit is the transition at the cut it ends on (captions.js "exit" on a title, kit/rules.cjs titleExitSeams):
// it wins over the segment's own transition, and most of it plays before the cut, under the title as it leaves
const trans = segs.map((s, i) => {
  const x = s.look.cut, was = s.look.transition; if (!x) return null;
  if (x.exit) console.log(`cut at ${TL.segs[i].start.toFixed(2)} s: the title "${x.text}" leaves by ${x.exit}, which is the transition there${was ? ` (in place of ${was})` : ''}`);
  else if (x.m === undefined) { console.error(`unknown transition "${was}" on seg ${i} (see kit/transitions.json)`); process.exit(1); } else if (!x.gl && R.glLookup(was)) console.warn(`note: cut at ${TL.segs[i].start.toFixed(2)} s: "${was}" plays the stock fade: ${R.glLookup(was).why}`);
  return x.m ? x : null; });
// a blend reads the shot before past its out point (kit/handles.cjs); with no picture there the cut is hard. A title's exit keeps its own way
const HD = require('./handles.cjs'), HDL = process.env.BASE ? [] : segs.map((s, i) => { const tr = trans[i + 1], h = tr ? HD.frames(s, HD.lengthOf(path.resolve(s.file)), tr) : 0; if (h !== null || tr.exit) return h || 0;
  console.log(`cut at ${TL.segs[i + 1].start.toFixed(2)} s: hard cut. ${HD.shortage(s, HD.lengthOf(path.resolve(s.file)), tr).fix}`); trans[i + 1] = null; return 0; });
const segLen = s => (s.out - s.in) + (s.pad || 0);
const LEN = +(segs.reduce((a, s) => a + segLen(s), 0) + tail).toFixed(3);
const clipDims = f => { try { const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', f]).toString().trim().split('\n')[0].split('x').map(Number); return w > 0 && h > 0 ? { w, h } : null; } catch { return null; } };
const hasAudio = f => { try { return execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', f]).toString().trim() !== ''; } catch { return false; } };

const BASE = process.env.BASE, BASEONLY = !!process.env.BASEONLY;
// a 4:5 or 1:1 version: slide the picture (and every mask of it) so the window sits at FR.y0, black (or clear) outside
const FR = C.frame && +C.frame.h > 0 && +C.frame.h < CH && C.frame.expr ? { h: Math.round(+C.frame.h), y0: Math.round(+C.frame.y0 || 0), expr: String(C.frame.expr).replace(/'/g, ''), top: +((C.frame.safe || {}).top || 0) } : null;
if (FR && !BASE && !BASEONLY) { console.error('cut.json "frame" needs BASE=<the picture> (kit/export-frame.cjs sets it)'); process.exit(1); }
// on rented CPUs in time chunks when STUDIO_CLOUD asks for it (kit/cloud/render-chunks.mjs); else, and on any cloud error, here
if (require('./cloud/index.cjs').renderChunks(out)) { console.log('wrote', out, 'len', LEN); process.exit(0); }
const slide = clear => (FR && !BASEONLY ? `,crop=${CW}:${FR.h}:0:'${FR.expr}':exact=1,pad=${CW}:${CH}:0:${FR.y0}:color=${clear ? 'black@0' : 'black'}` : '');
const args = ['-v', 'error', '-y'];
const f = [];
let idx = 0;
// a file read from its start is opened once, however many places use it
const opened = {};
const inp = (...a) => { const file = a.length === 2 && a[1]; if (file in opened) return opened[file]; args.push(...a); if (file) opened[file] = idx; return idx++; };
// only the part of a clip that is used, from the whole second before it, so the frames picked are the same as from a read
// from the start. A file with no index (a camcorder .ts) gives no picture after a seek, so it is read from the start.
const part = (file, a, b) => {
  const seek = /\.(mov|mp4|m4v|mkv|webm|avi|ogv)$/i.test(file), s = seek ? Math.floor(a) : 0;
  return { open: seek ? ['-ss', String(s), '-t', (b - s + 0.5).toFixed(3), '-i', file] : ['-i', file], cut: `${+(a - s).toFixed(6)}:${+(b - s).toFixed(6)}` };
};
// The picture is made one piece at a time and joined in one lossless file. With all of them in one graph each piece kept its
// decoder and its frames to the end, so 21 pieces took 8.8 GB (2026-12-04).
const PD = out.replace(/(\.[^.\\/]+)?$/, '.pieces'), ALL = `${PD}/all.h264`, RAW = ['-r', '24', '-c:v', 'libx264', '-preset', 'ultrafast', '-qp', '0', '-pix_fmt', 'yuv420p', '-f', 'h264'];
const own = !BASE && !SF; // a step sample has few pieces and joins them in the one graph, which is quicker
if (own) { fs.mkdirSync(PD, { recursive: true }); process.on('exit', () => { try { fs.rmSync(PD, { recursive: true, force: true }); } catch {} }); }
const basePieces = own && BASEONLY && process.env.STUDIO_BASE_PIECES === '1' ? [] : null;
const all = own && !basePieces && fs.openSync(ALL, 'w'), seen = {}, outs = [];
// a clip from another camera takes the first one's colours, as it did when they shared a graph
const colours = f => (seen[f] ??= (() => { try { return execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=color_range,color_space', '-of', 'csv=p=0', f]).toString().trim().split('\n')[0]; } catch { return 'unknown'; } })());
const recolour = f => { const a = colours(segs[0].file), m = { bt709: 'bt709', smpte170m: 'smpte170m', bt470bg: 'bt470', bt2020nc: 'bt2020' }[a.split(',')[1]]; return colours(f) === a || !m || /unknown/.test(a + colours(f)) ? '' : `,scale=out_range=${a.split(',')[0]}:out_color_matrix=${m}`; };

let FZ = null; try { FZ = JSON.parse(fs.readFileSync('facezone.json', 'utf8')); } catch {} // your face per moment (build/facezone.json): the split layouts below, and where a zoom-punch cut zooms in
segs.forEach((s, i) => {
  // the end runs on the take's own picture (kit/take-end.cjs "more"); only what it does not have is the last frame held
  const last = i === segs.length - 1, runOn = last ? Math.min(+s.more || 0, tail) : 0, H = HDL[i] || 0, clip = part(s.file, s.in, s.out + runOn + H / 24), n = SF ? inp(...clip.open) : 0;
  const cx = s.cropX ?? 0.5, cy = s.cropY ?? 0.5;
  const fit = `scale=${CW}:${CH}:force_original_aspect_ratio=increase,crop=${CW}:${CH}:(iw-${CW})*${cx}:(ih-${CH})*${cy},setsar=1`;
  const tp = [];
  // whole frames on the output clock: rounded up one by one, 20 pieces ran 0.1 s late
  const at = Math.round(TL.segs[i].start * 24), from = Math.round((TL.segs[i].start + (s.pad || 0)) * 24), N = Math.max(1, Math.round((TL.segs[i].end + runOn) * 24) - from), hold = last ? Math.round(LEN * 24) - from - N : 0;
  if (from > at) tp.push(`start=${from - at}:start_mode=clone`);
  if (hold > 0) tp.push(`stop=${hold}:stop_mode=clone`);
  const { fadeIn, push, bigPunch } = s.look;
  // zoom punch: a fixed punch-in is a plain scale + crop; a big punch eases in 12% more over 0.3 s with zoompan.
  // punchDelay (from beat-sync) starts that move on a nearby beat, never before this segment (speech cuts stay put).
  const z = zoomOf(s, i), py = s.punchY ?? R.PUNCH.y, px = s.punchX ?? 0.5;
  const delayN = Math.max(0, Math.round((+s.look.punchDelay || 0) * 24));
  let zf = '';
  if (push && !bigPunch) {
    // a camera move from the reference (Reel.md shot "move"): the zoom eases from z to z*(1+push) over the segment
    // (a minus push starts closer and pulls out)
    const p = +push, za = p > 0 ? z : z * (1 - p), zb = p > 0 ? z * (1 + p) : z;
    zf = `,scale=${CW * 2}:${CH * 2},zoompan=z='${za.toFixed(4)}+${(zb - za).toFixed(4)}*min(on/${N},1)':x='(iw-iw/zoom)*${px}':y='(ih-ih/zoom)*${py}':d=1:s=${CW}x${CH}:fps=24,setsar=1`;
  } else if (bigPunch) {
    const z1 = z * (1 + R.PUNCH.big), n = Math.round(R.PUNCH.bigDur * 24);
    zf = `,scale=${CW * 2}:${CH * 2},zoompan=z='${z}+${(z1 - z).toFixed(4)}*(1-pow(1-min(max(on-${delayN},0)/${n},1),3))':x='(iw-iw/zoom)*${px}':y='(ih-ih/zoom)*${py}':d=1:s=${CW}x${CH}:fps=24,setsar=1`;
  } else if (z > 1.0001 && delayN > 0) {
    const nEase = 3;
    zf = `,scale=${CW * 2}:${CH * 2},zoompan=z='1+${(z - 1).toFixed(4)}*(1-pow(1-min(max(on-${delayN},0)/${nEase},1),3))':x='(iw-iw/zoom)*${px}':y='(ih-ih/zoom)*${py}':d=1:s=${CW}x${CH}:fps=24,setsar=1`;
  } else if (z > 1.0001) {
    const w = Math.round(CW * z / 2) * 2, h = Math.round(CH * z / 2) * 2;
    // a reframed shot (kit/reframe.cjs) zooms far closer than a punch: crop first, then scale, so the frame is never
    // blown up to several times 1080x1920 in memory. The same picture as scale then crop.
    const cw = Math.round(CW / z / 2) * 2, ch = Math.round(CH / z / 2) * 2;
    zf = s.reframed || z > 1.4 ? `,crop=${cw}:${ch}:(iw-ow)*${px}:(ih-oh)*${py},scale=${CW}:${CH}:flags=lanczos,setsar=1` : `,scale=${w}:${h},crop=${CW}:${CH}:(iw-ow)*${px}:(ih-oh)*${py},setsar=1`;
  }
  // hold the last frame so every segment's picture has all its frames (phone clips often end short of their audio)
  const exact = `,tpad=stop=${N + H}:stop_mode=clone,trim=end_frame=${N + H}`; // and the handle the next blend reads past the cut (H frames)
  const segFinish = s.look.finish ? `,${B.finishChain(s.look.finish)}` : '', cube = s.look.lut;
  // the matched base grade (kit/grade-match.cjs): a 3D LUT on this segment, under any finish
  const lut = cube && fs.existsSync(cube) ? `,${B.lutFilter(cube)}` : '';
  if (!BASE) {
    // a named transition: the shot before holds its last frame for the blend, so this one still starts on its own output time
    // (captions and sfx stay put). lead (a title's exit): that much of the blend plays before the cut, over this shot's first
    // frame held for as long.
    const tr = trans[i], next = trans[i + 1], early = t => (t ? Math.round(t.lead * 24) : 0), total = early(tr) + from - at + N + hold;
    const g = [`[${n}:v]trim=${clip.cut},${V}${exact},${fit}${lut}${zf}${segFinish}${fadeIn ? `,fade=t=in:st=0:d=${fadeIn}` : ''}${tp.length ? `,tpad=${tp.join(':')}` : ''}${SF ? '' : recolour(s.file)}[v${i}]`];
    let v = `v${i}`;
    if (tr) { g.push(`[${SF ? `e${i}` : '1:v'}]${V},tpad=stop=${Math.ceil(tr.d * 24)}:stop_mode=clone,settb=AVTB[p${i}]`, `[${v}]fps=24,format=yuv420p,tpad=start=${early(tr)}:start_mode=clone,settb=AVTB[q${i}]`); tr.seam = tr.gl ? GLS.seam({ tr, i, open: [...clip.open, '-r', '24', '-i', `${PD}/${i}.h264`], g, dir: PD, skip: SF ? 'a quick sample' : basePieces ? 'a cloud assembly' : '' }) : null; // a gl shader's frames, else the fade
      g.push(tr.seam ? `[2:v]fps=24,format=yuv420p,settb=AVTB[s${i}];[q${i}]trim=start_frame=${tr.seam.n},setpts=PTS-STARTPTS[r${i}];[s${i}][r${i}]concat=n=2:v=1:a=0[x${i}]` : `[p${i}][q${i}]xfade=${XFX.xfadeOpts(tr.m, { paper: tr.paper, at: XFX.punchAt(FZ, TL.segs[i].start, Math.min(TL.segs[i].end, TL.segs[i].start + 1), XFX.zoomOf(tr.m)), from: XFX.punchAt(FZ, Math.max(TL.segs[i - 1].start, TL.segs[i].start - 1), TL.segs[i].start, XFX.zoomOf(tr.m)) })}:duration=${tr.d}:offset=0[x${i}]`); v = `x${i}`; }
    // the end the next shot blends from: the frames that blend takes over before the cut, and its handle past the cut (else its last frame)
    if (next) { g.push(`[${v}]split[m${i}][t${i}]`, `[m${i}]trim=end_frame=${total - early(next)}[o${i}]`, `[t${i}]trim=start_frame=${total - (H ? early(next) : Math.max(1, early(next)))},setpts=PTS-STARTPTS,fps=24[e${i + 1}]`); v = `o${i}`; }
    if (SF) { f.push(...g); outs.push(`[${v}]`); }
    else { const args = ['-v', 'error', '-y', ...clip.open, ...(tr ? ['-r', '24', '-i', `${PD}/${i}.h264`] : []), ...(tr && tr.seam ? ['-i', tr.seam.file] : []), '-filter_complex', SWS + g.join(';'), '-map', `[${v}]`, ...RAW, 'pipe:1', ...(next ? ['-map', `[e${i + 1}]`, ...RAW, `${PD}/${i + 1}.h264`] : [])];
      if (basePieces) basePieces.push({ args, handle: !!tr }); else run('ffmpeg', args, { stdio: ['ignore', all, 'inherit'] }); }
  }
  if (MUTE) return; // a picture sample (kit/studio/board-preview.mjs) has no sound: thrown away in the same graph, it cost the picture frames
  const d = s.out - s.in;
  const delay = s.pad ? `,adelay=${Math.round(s.pad * 1000)}|${Math.round(s.pad * 1000)}` : '';
  const long = (segLen(s) + (last ? tail : 0)).toFixed(6);
  // a picture-only cut (the next piece goes on where this one stops): no fades, so the voice has no dip on it
  const on = (a, b) => a && b && a.file === b.file && !b.pad && !a.norm && !b.norm && Math.abs(b.in - a.out) < 0.0005, aIn = on(segs[i - 1], s) ? '' : ',afade=t=in:d=0.03', more = on(s, segs[i + 1]), aOut = more ? '' : `,afade=t=out:st=${Math.max(0, d - 0.05).toFixed(3)}:d=0.05`;
  // sound that ends early is filled up to its piece, so what follows stays in sync; never where the voice runs on
  if (hasAudio(s.file)) { // resampled before it is cut, so a 44.1 kHz voice has no tick at the joins
    // read once from its start, so the voice runs on over its pieces; a step sample seeks (fast on a long take)
    f.push(`[${SF ? n : inp('-i', s.file)}:a]aresample=48000,atrim=${SF ? part(s.file, s.in, s.out).cut : `${s.in}:${s.out}`},${A}${s.norm ? ',loudnorm=I=-16:TP=-1.5:LRA=11,' + A + LN : ''}${aIn}${aOut}${delay}${more ? '' : `,apad=whole_dur=${long}`}[a${i}]`);
  } else {
    f.push(`anullsrc=r=48000:cl=stereo,atrim=0:${long},${A}[a${i}]`);
  }
});
// the sound is joined on its own: joined with the picture, each piece was padded to its last frame, a gap in the voice
if (!MUTE) f.push(`${segs.map((_, i) => `[a${i}]`).join('')}concat=n=${segs.length}:v=0:a=1[ca]`);
if (BASE) {
  const b = inp('-i', BASE);
  f.push(`[${b}:v]${V},scale=${CW}:${CH},setsar=1${slide()},tpad=stop_duration=1:stop_mode=clone[g]`);
} else if (SF) f.push(`${outs.join('')}concat=n=${outs.length}:v=1:a=0,${G}${Gfin}[g]`);
else {
  if (basePieces) require('./cloud/base-pieces.cjs').joinPieces(PD, basePieces); else fs.closeSync(all);
  f.push(`[${inp('-r', '24', '-reinit_filter', '0', '-i', ALL)}:v]${V},${G}${Gfin}[g]`);
}
let vcur = 'g';
if (BASEONLY) {
  f.push(`[g]fps=24,trim=0:${LEN}${TAG}[vo]`, `[ca]atrim=0:${LEN},aresample=48000[ao]`);
  args.push('-filter_complex', SWS + f.join(';'), '-map', '[vo]', '-map', '[ao]', '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '256k', out);
  run('ffmpeg', args, { stdio: 'inherit' });
  console.log('wrote base', out, 'len', LEN);
  process.exit(0);
}
// split and framed b-roll (kit/split.cjs) draw the top of your head over the panel: your picture cut out by the person
// mask, so it needs the graded picture once more before the titles go on
const SPL = require('./split.cjs'), BP = require('./broll-places.cjs'); // stacked-bands and flicker (kit/broll-places.cjs)
const FRUN = require('./fastrun.cjs');
const splitIns = (C.inserts || []).filter(s => SPL.SPLIT.includes(s.place));
const pmSpec = splitIns.length ? R.maskSpec(C) : {};
const pmPerson = pmSpec.person && fs.existsSync(pmSpec.person) ? pmSpec.person : null, pmMask = pmSpec.file && fs.existsSync(pmSpec.file) ? pmSpec.file : null;
const splitMask = !process.env.SPLIT_NO_MASK && !!(pmPerson || pmMask);
let G0 = 'g';
if (splitIns.length && splitMask && !pmPerson) { f.push('[g]split[gsp][gq]'); G0 = 'gsp'; vcur = G0; }
// kinetic titles sit between the picture and the person: picture -> titles -> person cut out by the mask -> captions
const ovlOff = (process.env.OVL_OFF || '').split(',').filter(Boolean).map(w => w.split('-').map(Number)).filter(([a, b]) => b > a);
const offEn = ovlOff.length ? `:enable='not(${ovlOff.map(([a, b]) => `between(t,${a},${b})`).join('+')})'` : '';
// screen cards and b-roll panels behind the head (ovlp/, the panel layer in kit/overlay.html): the panels go over the
// picture and the titles, then the top of the presenter's head (hair and crown, kit/headmask.py) over the
// panels, so where the head reaches into a panel the panel is behind it; the body stays under the panel
const panelsOn = !!(C.panels && fs.existsSync(path.dirname(path.resolve(C.panels))));
const headFile = panelsOn && C.headMask && fs.existsSync(C.headMask) ? C.headMask : null;
if (panelsOn && !headFile && !process.env.MASK_WARNED) console.warn(`note: no head mask${C.headMask ? ' (' + C.headMask + ' not found)' : ''}; screen cards go in front of the presenter (kit/headmask.py)`);
let pic = G0;
if (headFile) { f.push(`[${G0}]split[g0][gh]`); pic = 'g0'; }
// a title layer named in cut.json but never written (render.mjs found no titles behind you after the draft, for
// example once every title was taken off a card, and removed ovlt/): there is nothing to draw behind the person
{ const td = path.dirname(path.resolve(C.titles || '.')); if (C.titles && !(fs.existsSync(td) && fs.readdirSync(td).some(f => f.endsWith('.png')))) { console.warn(`note: no title layer frames (${C.titles}); nothing goes behind the presenter`); delete C.titles; } }
if (C.titles) {
  const t = inp('-framerate', '24', '-i', C.titles), tl = CV.layer(f, t, 'tl', [CW, CH]);
  const spec = require('./rules.cjs').maskSpec(C);
  const personFile = spec.person && fs.existsSync(spec.person) ? spec.person : null;
  const maskFile = spec.file && fs.existsSync(spec.file) ? spec.file : null;
  if (personFile) {
    const p = inp('-i', personFile);
    f.push(`[${pic}][${tl}]overlay=format=auto:eof_action=pass${offEn}[gt]`,
      `[${p}:v]format=bgra,scale=${CW}:${CH},setsar=1,fps=24,setpts=PTS-STARTPTS${slide(true)}[pr]`,
      `[gt][pr]overlay=format=auto:eof_action=pass[gm]`);
    vcur = 'gm';
  } else if (maskFile) {
    const m = inp('-i', maskFile);
    f.push(`[${pic}]split[gb][gp]`, `[gb][${tl}]overlay=format=auto:eof_action=pass${offEn}[gt]`, `[${m}:v]format=gray,scale=${CW}:${CH},setsar=1,fps=24,setpts=PTS-STARTPTS${slide()}[mk]`,
      `[gp][mk]alphamerge[person]`, `[gt][person]overlay=format=auto:eof_action=pass[gm]`);
    vcur = 'gm';
  } else {
    if ((spec.file || C.mask) && !process.env.MASK_WARNED) console.warn(`note: mask ${spec.file || C.mask} not found; titles go in front of the picture (run kit/mask.py)`);
    f.push(`[${pic}][${tl}]overlay=format=auto:eof_action=pass${offEn}[gm]`); vcur = 'gm';
  }
}
if (vcur === G0) vcur = pic;
if (panelsOn) {
  const pp = inp('-framerate', '24', '-i', C.panels), pl = CV.layer(f, pp, 'pl', [CW, CH]);
  f.push(`[${vcur}][${pl}]overlay=format=auto:eof_action=pass${offEn}[gpn]`); vcur = 'gpn';
  if (headFile) {
    const hm = inp('-i', headFile);
    f.push(`[${hm}:v]format=gray,scale=${CW}:${CH},setsar=1,fps=24,setpts=PTS-STARTPTS${slide()}[hmk]`, `[gh][hmk]alphamerge[head]`, `[${vcur}][head]overlay=format=auto:eof_action=pass[gph]`);
    vcur = 'gph';
  }
}
const rgCrop = (s, place) => { const r = place === 'full' && Array.isArray(s.region) && s.region.length === 4 ? s.region.map(Number) : null; return r && r[2] > r[0] && r[3] > r[1] ? `crop=iw*${(r[2] - r[0]).toFixed(4)}:ih*${(r[3] - r[1]).toFixed(4)}:iw*${r[0].toFixed(4)}:ih*${r[1].toFixed(4)},` : ''; }; // "region": [x0, y0, x1, y1] on a full video insert (fill_slot region), the part of the clip it shows as shares; the frame fills from inside it
// b-roll inserts: "inserts": [{"file": "../broll/typing.mov", "at": 12.3, "dur": 1.5, "in": 0, "bw": true}] in cut.json.
// Adjacent covering inserts (full, top, frame) are snapped to 24 fps and meet on the same frame so the talking head
// cannot flash through a 1-3 frame hole (kit/insert-gaps.cjs). keepGap: true leaves a planned gap.
// The insert's picture replaces yours for its span while the voice runs on (its own audio is dropped). It covers the
// picture and any titles, and the captions draw on top of it. "in" is where to start in the clip; "bw" makes it black
// and white. Captions in the oneword look move up into the insert's open space ("y", default 640) and can take a
// "tint" to match its light.
// "place" (Studio's b-roll lane, kit/studio/broll-run.mjs): "full" (the default, as above), "top" (split: the insert fills the top half and you
// fill the bottom half, your head over the panel's lower edge, see below; "fit": "cover" or "whole", a wide clip is shown whole over its own blur), "frame" (framed cards, below) or "pip" (a 16:9 box "pipW" wide,
// default 460, with a thin white edge, top right; "pipX" and "pipY" move it). A still picture ("image": true, or a
// .jpg, .png or .webp file) holds for the span with a slow push in.
// "fit": "whole" shows the clip whole, sharp over its own blurred copy; "fill" crops it to fill. Left out, a clip in the
// framed panel is whole when filling would crop more than a fifth of it away, and fills otherwise; the split panel has
// its own rule (kit/split.cjs fitOf: whole for a clip 16:10 or wider).
// "run": ["a.png", "b.mp4", ...] is a fast run (kit/fastrun.cjs): kit/reel.cjs makes one clip of them, cut on the
// bed's beats or half beats ("step": "beat" | "half" | seconds), and it plays here as one insert.
// "place": "frame" (Framed, kit/split.cjs): the b-roll in a rounded card up top and you smaller in a card below, your head
// over its top edge, on a soft backdrop. "top" now moves you so the top of your head reaches a little into the panel
// and draws it over the panel with the person mask (the panel sits behind your head); without the mask, the head
// stays just under the seam. Both follow your face per moment (build/facezone.json), "faceY" when there is none.
// "frameStyle": "box" on a framed insert is the head-over-box look: your picture in a square box with a blue outline and
// eight handles, and the cut-out person over it, so the head, hair and a raised hand spill over its top edge (kit/split.cjs).
const bands = [];
if (splitIns.length && splitMask) {
  if (pmPerson) { const pi = inp('-i', pmPerson); f.push(`[${pi}:v]format=bgra,scale=${CW}:${CH},setsar=1,fps=24,setpts=PTS-STARTPTS${slide(true)}[pq0]`); }
  else { const mi = inp('-i', pmMask); f.push(`[${mi}:v]format=gray,scale=${CW}:${CH},setsar=1,fps=24,setpts=PTS-STARTPTS${slide()}[mq]`, '[gq][mq]alphamerge[pq0]'); }
  if (splitIns.length === 1) bands.push('pq0'); else { const ls = splitIns.map((_, j) => `pq${j + 1}`); f.push(`[pq0]split=${ls.length}${ls.map(l => `[${l}]`).join('')}`); bands.push(...ls); }
} else if (splitIns.length && !process.env.MASK_WARNED) console.warn('note: no person mask for the split b-roll; your head stays under the panel instead of over it (kit/mask.py)');
const chromeFile = g => {
  const ex = SPL.chromeGeq(g), file = `frame-chrome-${require('crypto').createHash('sha1').update(ex).digest('hex').slice(0, 10)}.png`;
  if (!fs.existsSync(file)) run('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=black:s=${CW}x${CH},format=rgba`, '-vf', ex, '-frames:v', '1', file]);
  return file;
};
(C.inserts || []).forEach((s, k) => {
  const a0 = +s.at, d = +s.dur, i0 = +(s.in || 0), place = SPL.PLACES.includes(s.place) ? s.place : 'full';
  const still = s.image === true || /\.(jpe?g|png|webp)$/i.test(String(s.file));
  const g = SPL.layout({ ...s, place }, SPL.faceOver(FZ, a0, d), { mask: splitMask || !!process.env.SPLIT_AS_MASKED, frame: FR }); // AS_MASKED: a preview puts you where the render will, with no cutout to lay over the panel
  const pw = Math.round((+s.pipW || 460) / 2) * 2, ph = Math.round(pw * 9 / 32) * 2;
  // full b-roll fills the frame it is shown in: the whole reel, or the 4:5 or 1:1 window
  const [W, H] = g ? [g.panel.w, g.panel.h] : place === 'pip' ? [pw, ph] : [CW, FR ? FR.h : CH];
  const clip = part(s.file, i0, Math.min(i0 + d, +s.playTo || Infinity)), n = still ? inp('-loop', '1', '-framerate', '24', '-t', (d + 0.5).toFixed(3), '-i', s.file) : inp(...clip.open);
  const fit = still ? `scale=${Math.round(W * 1.1 / 2) * 2}:${Math.round(H * 1.1 / 2) * 2}:force_original_aspect_ratio=increase,crop=${Math.round(W * 1.1 / 2) * 2}:${Math.round(H * 1.1 / 2) * 2},zoompan=z='1+0.08*on/${Math.max(1, Math.round(d * 24))}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=24`
    : `${rgCrop(s, place)}crop='min(iw,ih*${W}/${H})':'min(ih,iw*${H}/${W})',scale=${W}:${H}`;
  const exact = IG.padFilter(d, s.hold === true);
  const head = still ? `[${n}:v]${V}` : `[${n}:v]trim=${clip.cut},${V},${exact}`;
  let src = `${head},${fit}`;
  // a wide clip in the split panel is shown whole (kit/split.cjs fitOf): sharp and flush on the seam, over a blurred,
  // slightly darker copy of itself that fills the rest of the panel. A still gets its slow push in from the seam.
  const dims = place === 'top' && g ? clipDims(s.file) : null;
  // "fit": "cover" (or "fill") crops to fill, "whole" shows it all; a fast run (kit/fastrun.cjs) is whole by default
  const topFit = place === 'top' && g ? SPL.fitOf({ ...s, fit: s.fit === 'fill' ? 'cover' : s.fit || (s.run ? 'whole' : undefined) }, dims) : null;
  if (topFit === 'whole') {
    const b = SPL.wholeBox(W, H, dims), e2 = v => Math.round(v / 2) * 2;
    const fg = still ? `scale=${e2(b.w * 1.1)}:${e2(b.h * 1.1)},zoompan=z='1+0.08*on/${Math.max(1, Math.round(d * 24))}':x='iw/2-(iw/zoom/2)':y='ih-ih/zoom':d=1:s=${b.w}x${b.h}:fps=24` : `scale=${b.w}:${b.h}`;
    f.push(`${head},split[wa${k}][wb${k}]`, `[wa${k}]scale=${e2(W / 4)}:${e2(H / 4)}:force_original_aspect_ratio=increase,crop=${e2(W / 4)}:${e2(H / 4)},boxblur=8:2,scale=${W}:${H},eq=brightness=-0.08:saturation=0.9[wg${k}]`, `[wb${k}]${fg}[wf${k}]`);
    src = `[wg${k}][wf${k}]overlay=${b.x}:${b.y}:shortest=1`;
  // "fit": "whole" (kit/fastrun.cjs): the clip is shown whole, sharp over its own blurred copy, instead of cropped to
  // fill. It is the default in the framed panel when filling would crop more than a fifth of the picture away;
  // "fit": "fill" keeps the crop. A fast run is whole. The split panel (place top) is drawn above, by kit/split.cjs fitOf.
  } else if (place !== 'top' && FRUN.fitFor({ ...s, place }, s.fit || place !== 'frame' ? null : FRUN.sizeOf(s.file), W, H) === 'whole') {
    // a still keeps its slow push in: it is made a little small and grows to fill its room, never cropped
    const [w2, h2] = still ? [Math.round(W * 1.1 / 2) * 2, Math.round(H * 1.1 / 2) * 2] : [W, H];
    f.push(`[${n}:v]${still ? '' : `trim=${clip.cut},`}${V}${still ? '' : ',' + exact},setsar=1[wi${k}]`, ...FRUN.wholeFit(`wi${k}`, `wo${k}`, w2, h2, `i${k}`, { inset: still ? 1 / 1.08 : 1 }));
    src = still ? `[wo${k}]zoompan=z='1+0.08*on/${Math.max(1, Math.round(d * 24))}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=24` : `[wo${k}]null`;
  }
  const on = place === 'flicker' ? BP.flickerOn(a0, IG.enableWindow(a0, d)) : IG.enableWindow(a0, d), win = `trim=start=${a0}:end=${(a0 + d + 0.05).toFixed(3)}`;
  // blank frames up to its start, never drawn: an overlay waits for a frame from both sides, so without them every frame of the
  // reel before a split or framed b-roll was held in memory, 6 GB for one at 10 s
  const lead = `setpts=PTS-STARTPTS,fps=24,tpad=start=${Math.round(a0 * 24)}`;
  // "fx" (a reference B-roll slot's treatment, kit/broll-slots.cjs): motion push | pull | drift with zoom, shake, a
  // glitch on the way in, colour bw | muted | vivid | warm | cool, and in / out: fade, flash, zoom, glitch, slide-*
  // or cut. All of it is drawn on the insert's own picture, on its own clock (0 at its first frame).
  // "cutIn" and "cutOut": { transition, seconds } (kit/word-edits.cjs), any name in kit/transitions.json, on full-frame B-roll
  const { fx, bw, cutIn, cutOut } = s.look, X = { ...(fx && typeof fx === 'object' ? fx : {}) }, EDGE = [['in', cutIn], ['out', cutOut]].filter(([, c]) => c).map(([side, c]) => {
    X[side] = side === 'in' && c.transition === 'glitch' ? 'glitch' : 'cut'; const m = R.xfadeMode(c.transition); if (m === undefined) { console.error(`unknown transition "${c.transition}" on B-roll at ${a0}s`); process.exit(1); }
    return { side, m, td: Math.max(2, Math.round(Math.min(+c.seconds || 0.3, d / 2) * 24)) / 24 }; }).filter(e => e.m && place === 'full' && !FR), fxl = [], N = Math.max(1, Math.round(d * 24));
  if (!still && (['push', 'pull', 'drift'].includes(X.motion) || X.in === 'zoom')) {
    const z = Math.max(1.03, Math.min(1.4, X.motion === 'pull' ? 2 - (+X.zoom || 0.93) : X.motion === 'push' ? +X.zoom || 1.07 : 1.06)), g0 = (z - 1).toFixed(4);
    const ze = X.motion === 'push' ? `1+${g0}*on/${N}` : X.motion === 'pull' ? `${z.toFixed(4)}-${g0}*on/${N}` : X.motion === 'drift' ? `${z.toFixed(4)}` : '1';
    const zin = X.in === 'zoom' ? `+0.22*max(0\,1-on/8)` : '';
    const xe = X.motion === 'drift' ? `(iw-iw/zoom)*on/${N}` : 'iw/2-(iw/zoom/2)';
    fxl.push(`zoompan=z='${ze}${zin}':x='${xe}':y='ih/2-(ih/zoom/2)':d=1:s=${W}x${H}:fps=24`);
  }
  if (X.shake) fxl.push(`scale=${W + 24}:${H + 24},crop=${W}:${H}:'12+7*sin(n*12.9898)':'12+7*cos(n*78.233)'`);
  const tone = { bw: 'hue=s=0', muted: 'eq=saturation=0.55', vivid: 'eq=saturation=1.45:contrast=1.06', warm: 'colorbalance=rs=0.08:gs=0.02:bs=-0.08', cool: 'colorbalance=rs=-0.07:bs=0.09' }[X.colour];
  if (tone) fxl.push(tone);
  if ((X.glitch || X.in === 'glitch') && (LOOK.glitch || (cutIn || {}).transition === 'glitch')) fxl.push(`rgbashift=rh=14:bh=-14:gv=4:enable='lt(t,0.25)'`, `noise=alls=28:allf=t:enable='lt(t,0.2)'`);
  if (X.in === 'flash') fxl.push(`fade=t=in:st=0:d=0.18:color=white`);
  if (X.out === 'flash') fxl.push(`fade=t=out:st=${Math.max(0, d - 0.18).toFixed(3)}:d=0.18:color=white`);
  const alphaIn = X.in === 'fade' || X.in === 'pop', alphaOut = X.out === 'fade' || X.out === 'pop';
  if (alphaIn || alphaOut) fxl.push('format=yuva420p', ...(alphaIn ? [`fade=t=in:st=0:d=${X.in === 'pop' ? 0.12 : 0.3}:alpha=1`] : []), ...(alphaOut ? [`fade=t=out:st=${Math.max(0, d - 0.3).toFixed(3)}:d=0.3:alpha=1`] : []));
  // slides move the whole insert: its place on your picture is worked out per frame (t on the reel's clock)
  const sl = (v, axis) => { const span = axis === 'x' ? CW : (FR ? FR.h : CH), tin = `max(0\,1-(t-${a0})/0.3)`, tout = `max(0\,(t-${(a0 + d - 0.3).toFixed(3)})/0.3)`, sq = e => `${e}*${e}`;
    const m = { x: { 'slide-left': 1, 'slide-right': -1 }, y: { 'slide-up': 1, 'slide-down': -1 } }[axis], i = m[X.in] || 0, o = m[X.out] || 0;
    return `${v}${i ? `${i > 0 ? '+' : '-'}${span}*${sq(tin)}` : ''}${o ? `${o > 0 ? '-' : '+'}${span}*${sq(tout)}` : ''}`; };
  const slides = /^slide-/.test(X.in || '') || /^slide-/.test(X.out || '');
  f.push(`${src},setsar=1${bw ? ',hue=s=0' : ''}${fxl.length ? ',' + fxl.join(',') : ''}${place === 'pip' ? ',pad=iw+8:ih+8:4:4:white' : ''},${EDGE.length ? `setpts=PTS-STARTPTS[iq${k}]` : `${lead}[ins${k}]`}`);
  if (EDGE.length) { f.push(`[iq${k}]split=${EDGE.length + 1}[is${k}]${EDGE.map(e => `[ie${e.side}${k}]`).join('')}`, `[is${k}]${lead}[ins${k}]`, `[${vcur}]split=${EDGE.length + 1}[ue${k}]${EDGE.map(e => `[u${e.side}${k}]`).join('')}`); vcur = `ue${k}`; }
  // the top of your head over the panel (or the card's top edge): rows y0..y1 of your picture, moved like it
  const band = (cur, scale) => {
    if (!g.band || !bands.length) return cur;
    const lbl = bands.shift(), sy0 = Math.max(0, Math.round((g.band.y0 - g.dy) / g.s)), sy1 = Math.min(CH, Math.round((g.band.y1 - g.dy) / g.s));
    if (sy1 - sy0 < 8) { f.push(`[${lbl}]nullsink`); return cur; }
    const hgt = Math.round((sy1 - sy0) * g.s / 2) * 2, oy = Math.round(sy0 * g.s + g.dy);
    f.push(`[${lbl}]${win},crop=${CW}:${sy1 - sy0}:0:${sy0}${scale ? `,scale=${g.sw}:${hgt}` : ''},${lead}[hb${k}]`, `[${cur}][hb${k}]overlay=${g.dx}:${oy}:format=auto:eof_action=pass:${on}[hv${k}]`);
    return `hv${k}`;
  };
  if (g && place === 'top') {
    const seam = g.seam, y = seam - g.dy, sh = `color=c=black:s=${CW}x${SPL.SHADOW_H}:r=24:d=${(d + 0.1).toFixed(3)},format=rgba,${SPL.shadowGeq()},setpts=PTS+${a0}/TB[shd${k}]`;
    const wide = g.s !== 1 ? SPL.speakerFilters(g, `vs${k}b`, `spw${k}`, win).concat(`[spw${k}]${lead}[spk${k}]`) : [`[vs${k}b]crop=${CW}:${g.panel.h}:0:${y}[spk${k}]`];
    f.push(`[${vcur}]split[vs${k}a][vs${k}b]`, ...wide, `[vs${k}a][spk${k}]overlay=0:${seam}:eof_action=pass:${on}[vt${k}]`, `[vt${k}][ins${k}]overlay=0:${g.panel.y}:eof_action=pass:${on}[vp${k}]`, sh, `[vp${k}][shd${k}]overlay=0:${seam}:format=auto:eof_action=pass:${on}[vq${k}]`);
    vcur = band(`vq${k}`, g.s !== 1);
  } else if (g && place === 'frame') {
    const ch = inp('-loop', '1', '-framerate', '24', '-t', (d + 0.1).toFixed(3), '-i', chromeFile(g));
    f.push(`[${vcur}]split[vs${k}a][vs${k}b]`, `[vs${k}b]${win},scale=${g.sw}:${g.sh},${lead}[spk${k}]`, `[vs${k}a][spk${k}]overlay=${g.dx}:${g.dy}:eof_action=pass:${on}[vt${k}]`,
      `[vt${k}][ins${k}]overlay=${g.panel.x}:${g.panel.y}:eof_action=pass:${on}[vp${k}]`, `[${ch}:v]format=rgba,setpts=PTS+${a0}/TB${g.box ? `,split[chr${k}][chs${k}]` : `[chr${k}]`}`, `[vp${k}][chr${k}]overlay=0:0:format=auto:eof_action=pass:${on}[vq${k}]`);
    vcur = band(`vq${k}`, true);
    // head over box: the backdrop beside the box (and its side outline and handles) goes back over the person, so only
    // what rises over the top edge spills. A close take's shoulders run off its own frame, and past the box sides that
    // showed as a hard vertical cut.
    if (g.box) {
      const c = g.card, e = Math.round((g.handle || 22) / 2) + 3, /* rx even: overlay rounds an odd x down in yuv */ top = c.y, hgt = (FR ? FR.y0 + FR.h : CH) - top, rx = c.x + c.w - e;
      f.push(`[chs${k}]crop=${CW}:${hgt}:0:${top},split[csl${k}][csr${k}]`, `[csl${k}]crop=${c.x + e}:${hgt}:0:0[cl${k}]`, `[csr${k}]crop=${CW - rx}:${hgt}:${rx}:0[cr${k}]`,
        `[${vcur}][cl${k}]overlay=0:${top}:format=auto:eof_action=pass:${on}[bl${k}]`, `[bl${k}][cr${k}]overlay=${rx}:${top}:format=auto:eof_action=pass:${on}[br${k}]`);
      vcur = `br${k}`;
    }
  } else if (place === 'pip') {
    const x = s.pipX != null ? Math.round(+s.pipX) : CW - pw - 8 - 44, y = FR ? Math.round(FR.y0 + (s.pipY != null ? +s.pipY * FR.h / CH : FR.top + 30)) : s.pipY != null ? Math.round(+s.pipY) : 170;
    f.push(`[${vcur}][ins${k}]overlay=${x}:${y}:eof_action=pass:${on}[vi${k}]`); vcur = `vi${k}`;
  } else if (place === 'stacked-bands') { const r = BP.drawBands({ k, vcur, ins: `ins${k}`, g: BP.bands(s, FZ, FR), on, color: s.look.frameColor }); f.push(...r.lines); vcur = r.out;
  } else { f.push(`[${vcur}][ins${k}]overlay=${slides ? `x='${sl('0', 'x')}':y='${sl(String(FR ? FR.y0 : 0), 'y')}':eval=frame` : `0:${FR ? FR.y0 : 0}`}:eof_action=pass:${on}[vi${k}]`); vcur = `vi${k}`; }
  // the transition is made from the picture under the B-roll and the B-roll, and laid over both for as long as it runs
  for (const e of EDGE) {
    const C0 = 'format=yuv420p,setsar=1,fps=24,settb=AVTB', t0 = e.side === 'in' ? a0 : a0 + d - e.td, o = XFX.xfadeOpts(e.m, e.side === 'out' ? { at: XFX.punchAt(FZ, a0 + d, a0 + d + 1, XFX.zoomOf(e.m)) } : { from: XFX.punchAt(FZ, a0 - 1, a0, XFX.zoomOf(e.m)) }), l = `${e.side}${k}`;
    if (e.side === 'in') f.push(`[u${l}]${C0}[xa${l}]`, `[ie${l}]${C0}[xb${l}]`, `[xa${l}][xb${l}]xfade=${o}:duration=${e.td.toFixed(4)}:offset=${a0.toFixed(4)}[xo${l}]`);
    else f.push(`[u${l}]trim=start=${(t0 - 0.01).toFixed(4)},setpts=PTS-STARTPTS,${C0}[xa${l}]`, `[ie${l}]${C0}[xb${l}]`, `[xb${l}][xa${l}]xfade=${o}:duration=${e.td.toFixed(4)}:offset=${(d - e.td).toFixed(4)},setpts=PTS+${a0}/TB[xo${l}]`);
    f.push(`[${vcur}][xo${l}]overlay=0:0:eof_action=pass:enable='between(t,${(t0 - 0.01).toFixed(4)},${(t0 + e.td - 0.03).toFixed(4)})'[xv${l}]`); vcur = `xv${l}`;
  }
});
for (const l of bands) f.push(`[${l}]nullsink`);
// The caption layer and the glitch shake go on in a second pass when there are captions. In one graph, the caption
// frames together with the person mask and the b-roll inserts ran ffmpeg at a tenth of real time or less (2026-11-11,
// oneword look); split in two, both passes run faster than real time.
const ovlOn = (process.env.OVL_OFF || '').split(',').filter(Boolean).map(w => w.split('-').map(Number)).filter(([a, b]) => b > a);
const ovlEn = ovlOn.length ? `:enable='not(${ovlOn.map(([a, b]) => `between(t,${a},${b})`).join('+')})'` : '';
function shake(g, src) {
  if (!hits.length) return src;
  const env = hz => hits.map(([h, a]) => `${a}*gte(t,${h})*exp(-8*(t-${h}))*sin(2*PI*${hz}*(t-${h}))`).join('+');
  // a shake with glitch off only moves the picture: the colour split and the noise are the glitch
  const win = LOOK.bars.map(([h]) => `between(t,${(h - .04).toFixed(2)},${(h + .17).toFixed(2)})`).join('+');
  g.push(`[${src}]split[sa][sb]`, `[sa][sb]overlay=x='${env(17)}':y='${env(23)}':eval=frame[sh]`, win ? `[sh]rgbashift=rh=-16:bh=16:rv=4:bv=-4:enable='${win}',noise=c0s=46:c0f=t+u:enable='${win}'[hv]` : '[sh]null[hv]');
  return 'hv';
}
if (!C.overlay) vcur = shake(f, vcur);
f.push(`[${vcur}]fps=24,trim=0:${LEN}${SS ? `,scale=${SS}` : ''}${TAG}[vo]`);

// Sound: the locked set in kit/rules.cjs, plus pack hits from cut.json sfxHits (or sfx-hits.json).
// Each sound's hit point (measured peak, or the cutoff for a riser) lands on the time given.
// A job can add its own sound files in cut.json: "sounds": {"name": {"file": "../sfx/x.wav", "peak": 0.2, "vol": 0.4}} (file relative to build/).
const lbl = [], SFX = { ...R.SFX, ...Object.fromEntries(Object.entries(C.sounds || {}).map(([k, s]) => [k, { peak: 0, vol: 0.4, ...s, file: path.resolve(s.file) }])) };
if (!process.env.NOSFX) {
  // the density cap (kit/sfx-map.cjs): at least minGap s between sounds, at most per10 in any 10 s, the bigger move
  // and the sound you placed winning; cut.json "sfxCap": false turns it off
  // an effect's cue in cut.json was left there by an effects pass before (kit/fx.cjs hands them over in their own file now): no other copy has it
  const packHits = Array.isArray(C.sfxHits) ? C.sfxHits.filter(h => !h.fx)
    : (fs.existsSync('sfx-hits.json') ? (JSON.parse(fs.readFileSync('sfx-hits.json', 'utf8')).hits || []) : []);
  // the effects pass's own cues (kit/fx.cjs), from their own file: in the effects copy beside the reel's own sounds, never written into cut.json
  if (process.env.FX_HITS) packHits.push(...(JSON.parse(fs.readFileSync(process.env.FX_HITS, 'utf8')).hits || []).map(h => ({ ...h, fx: h.fx || true })));
  const ev = [];
  for (const k of Object.keys(C.sfx || {})) {
    if (!SFX[k]) { console.error(`unknown sfx "${k}"; use one of ${Object.keys(SFX).join(', ')}`); process.exit(1); }
    R.sfxHits(C.sfx[k]).forEach(h => ev.push({ t: h.t, kind: SFXMAP.kindOf(k), manual: true, mine: true, k, h })); // a draft writes only whooshes and booms here, so a click is yours
  }
  packHits.forEach(h => { if (!SFXPLAN.lookup(h.id)) { console.error(`unknown sfx id "${h.id}" (kit/sfx/sfx.json)`); process.exit(1); } ev.push({ t: +h.t, kind: SFXMAP.kindOf(h.id), manual: !h.auto, mine: SFXMAP.isMine(h), p: h }); });
  // the person's sound ask, for every source alike (kit/sound-rule.cjs): no sounds takes out every cue, the effects pass's too (lap5f)
  const RULE = SR.rule(C), ruled = ev.filter(e => !SR.allows(RULE, e)); if (ruled.length) { ev.splice(0, ev.length, ...ev.filter(e => !ruled.includes(e))); console.log(`sound rule (${SR.SAY[RULE]}): ${ruled.length} sounds left out: ${ruled.map(e => `${e.k || e.p.id}@${(+e.t).toFixed(2)}`).join(', ')}`); }
  const left = SFXMAP.noClicks(ev, C), clicks = ev.filter(e => !left.includes(e)), at = e => `${e.k || e.p.id}@${(+e.t).toFixed(2)}`;
  if (clicks.length) console.log(`sounds on cuts only: ${clicks.length} clicks and pops left out, the ones you placed stay: ${clicks.map(at).join(', ')}`);
  const capped = SFXMAP.capHits(left, C.sfxCap), dropped = capped.filter(e => !e.keep);
  if (dropped.length) console.log(`sfx cap: ${dropped.length} of ${left.length} sounds left out (too close together or too many in 10 s): ${dropped.map(at).join(', ')}`);
  const keptEv = capped.filter(e => e.keep); if (ruled.length) console.log(keptEv.length ? `Still in the mix: ${keptEv.map(at).join(', ')}` : 'No added sound is in the mix'); // with only what was left out, an agent told the person their two whooshes were missing
  SR.record(out, RULE, keptEv, [[ruled, 'the sound ask'], [clicks, 'sounds on cuts only'], [dropped, 'too close together or too many']]); // what went into the mix, beside the video
  for (const k of Object.keys(C.sfx || {})) {
    const S = SFX[k], ts = keptEv.filter(e => e.k === k).map(e => e.h); if (!ts.length) continue;
    const n = inp('-i', path.resolve(KIT, S.file));
    f.push(`[${n}:a]${A},asplit=${ts.length}` + ts.map((_, j) => `[${k}s${j}]`).join(''));
    ts.forEach((h, j) => { const ms = Math.max(0, Math.round((h.t - S.peak) * 1000)); f.push(`[${k}s${j}]volume=${VOL.level(h.g ?? S.vol, C, { id: k })},adelay=${ms}|${ms}[${k}d${j}]`); lbl.push(`[${k}d${j}]`); });
  }
  keptEv.filter(e => e.p).map(e => e.p).forEach((h, j) => {
    const S = SFXPLAN.lookup(h.id);
    const n = inp('-i', path.join(KIT, 'sfx', S.file));
    const hit = h.hit != null ? +h.hit : S.hit, gain = VOL.level(h.gain != null ? +h.gain : S.gain, C, h);
    let st = h.t - hit, cut = 0; if (st < 0) { cut = -st; st = 0; }
    const ms = Math.round(st * 1000);
    f.push(`[${n}:a]atrim=start=${cut.toFixed(3)},asetpts=PTS-STARTPTS,${A},volume=${gain},adelay=${ms}|${ms}[pk${j}]`);
    lbl.push(`[pk${j}]`);
  });
}
else SR.record(out, SR.rule(C), []); // no added sounds in this mix
// fewer and deeper: say so when a cut sound sits on every seam
const seamSet = TL.seams.map(x => x.toFixed(2));
if (seamSet.length >= 3) for (const k of R.CUT_SOUNDS) { const on = R.sfxHits((C.sfx || {})[k]).map(h => h.t.toFixed(2)); if (seamSet.every(x => on.includes(x))) console.warn(`note: sfx.${k} is on every cut. Rule: fewer and deeper; keep it for the big cuts.`); }
const mix = ['[ca]'];
if (lbl.length) f.push(`${lbl.join('')}amix=inputs=${lbl.length}:normalize=0,volume=0.8[sfxraw]`);
const bed = !process.env.NOBED && C.bed;
if (bed) {
  const bf = R.bedFile(bed); if (!fs.existsSync(bf)) { console.error(`bed "${bed}": no such file ${bf}` + (R.isBed(bed) ? ' (beds.json lists it; restore kit/music)' : ' (not a library bed either: npm run music)')); process.exit(1); }
  const n = inp('-i', bf);
  const tr = B.bedTrim(C.bedStart, LEN), vol = +(process.env.BEDVOL || C.bedVol || 0.22), nofade = process.env.BEDNOFADE || C.bedNoFade, fo = +(C.bedFadeOut ?? 1.4); // a start below 0 comes in that late (kit/beats.cjs bedTrim)
  f.push(`[${n}:a]atrim=${tr.from}:${tr.to.toFixed(2)},${A},volume=${vol}${nofade ? '' : ',afade=t=in:d=0.3'}${tr.lead ? `,adelay=${Math.round(tr.lead * 1000)}:all=1` : ''},afade=t=out:st=${(LEN - fo).toFixed(2)}:d=${fo}[bed]`);
}
// Duck SFX and the bed under the voice. Without bed ducking, hi-hats masked "school" into "pool".
if (lbl.length || bed) {
  const keys = ['[cak]'];
  if (lbl.length) keys.push('[keyS]');
  if (bed) keys.push('[keyB]');
  f.push(`[ca]asplit=${keys.length}${keys.join('')}`);
  mix[0] = '[cak]';
  if (lbl.length) { f.push('[sfxraw][keyS]sidechaincompress=threshold=0.04:ratio=3:attack=5:release=180:makeup=1[sfx]'); mix.push('[sfx]'); }
  if (bed) {
    // "bedDuckRatio": lower = the music dips less under the voice. "bedDuckLead": seconds the dip starts BEFORE each word
    // (the key is the voice moved earlier), so a soft first consonant isn't masked while the compressor is still reacting.
    const lead = +(C.bedDuckLead || 0);
    if (lead > 0) f.push(`[keyB]atrim=start=${lead},asetpts=PTS-STARTPTS[keyBl]`);
    f.push(`[bed][keyB${lead > 0 ? 'l' : ''}]sidechaincompress=threshold=0.03:ratio=${+(C.bedDuckRatio || 6)}:attack=15:release=${lead > 0 ? 250 + Math.round(lead * 1000) : 250}:makeup=1[bedd]`); mix.push('[bedd]');
  }
}
if (!MUTE) f.push(`${mix.join('')}amix=inputs=${mix.length}:normalize=0:duration=first,atrim=0:${LEN},loudnorm=I=-14:TP=-1:LRA=11,aresample=48000${LN}[ao]`);
const pre = C.overlay ? out.replace(/(\.[^.\\/]+)?$/, '.pre.mp4') : null;
args.push('-filter_complex', SWS + f.join(';'), '-map', '[vo]', ...(MUTE ? [] : ['-map', '[ao]']), '-fps_mode', 'cfr', '-r', '24', '-c:v', 'libx264', ...(SF ? ['-crf', '30', '-preset', 'veryfast'] : pre ? ['-crf', '12', '-preset', 'veryfast'] : ENC), '-pix_fmt', 'yuv420p', ...TAGS, '-c:a', 'aac', '-b:a', '192k', ...(pre ? [] : ['-movflags', '+faststart']), pre || out);
run('ffmpeg', args, { stdio: 'inherit' });
if (pre) {
  const g = [], ol = CV.layer(g, 1, 'ol', [CW, CH]); g.push(`[0:v][${ol}]overlay=format=auto:eof_action=pass${ovlEn}[o]`); const v = shake(g, 'o');
  g.push(`[${v}]fps=24,trim=0:${LEN}${TAG}[vo]`);
  run('ffmpeg', ['-v', 'error', '-y', '-i', pre, '-framerate', '24', '-i', C.overlay, '-filter_complex', SWS + g.join(';'), '-map', '[vo]', ...(MUTE ? [] : ['-map', '0:a']), '-fps_mode', 'cfr', '-r', '24', '-c:v', 'libx264', ...ENC, '-pix_fmt', 'yuv420p', ...TAGS, '-c:a', 'copy', '-movflags', '+faststart', out], { stdio: 'inherit' });
  fs.rmSync(pre, { force: true });
}
console.log('wrote', out, 'len', LEN);
