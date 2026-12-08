// Tear down a reference reel into a Reel.md you can remake with your own clip and brand.
//
//   npm run teardown -- <reel.mp4> [--out teardown/<name>] [--engine rea|lite] [--install] [--no-asr] [--no-ocr] [--vlm [--max-vlm-shots n]] [--reuse]
//   npm run teardown -- --url https://www.instagram.com/reel/<code>/   (optional, needs: pip install instaloader)
//   --reuse keeps an earlier rea-video breakdown and transcript in the out folder and only redoes the mapping
//   a reel this version of the reader read before, in any job, is not read again: its reading is copied in (kit/read-cache.cjs); --fresh reads it again
//   then: npm run reel -- --recipe teardown/<name>/Reel.md --clip inbox/my-clip.mp4
//
// Engine: rea-video (https://github.com/JuneYaooo/rea-video, Apache-2.0) does the breakdown: shots, captions and styled
// text with timing, colour and entrance, music BPM and beats, sound effects, grade and camera. It writes a VIDEO.md
// package. kit/videomd2reel.cjs then maps that onto the talking-head menu. --install pip-installs rea-video into the
// Python that runs the kit (PYTHON, or python3). Without rea-video, the built-in fallback (kit/teardown.py: ffmpeg
// scene cuts, pixel stats, rapidocr and faster-whisper when installed) gives a rougher recipe, fully offline.
// Extras rea-video does not measure (front/behind per title with the person mask, vignette, a labelled contact sheet)
// come from kit/teardown.py extras either way.
//
// Local files you provide. The one exception is the optional --url helper: a single Instagram post you name, fetched
// anonymously with instaloader (MIT) when it is installed, into teardown-in/ (gitignored). No login, no profiles, no bulk.
// Only use it on content you have the rights to, and follow Instagram's terms.
// Writes teardown/<name>/: Reel.md, teardown.md (what was detected and how sure), contact.jpg, videomd/ (rea-video's
// package and report.html) or fallback.json.
import { execFile, execFileSync, spawnSync, spawn } from 'child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync, statSync, rmSync } from 'fs';
import { basename, dirname, join, resolve, relative, delimiter } from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'node:util';
import { createRequire } from 'module';
const require = createRequire(import.meta.url), RL = require('./rea-launch.cjs');
const V = require('./videomd2reel.cjs');
const { loadExtras } = require('./teardown/extras.cjs');
const RM = require('./reelmd.cjs');
const R = require('./rules.cjs');

const KIT = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(KIT);
const argv = process.argv.slice(2);
const flag = k => argv.includes('--' + k);
const opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const VALUED = new Set(['out', 'engine', 'name', 'model', 'url', 'max-vlm-shots']);
const pos = argv.filter((a, i) => !a.startsWith('--') && !(i && VALUED.has(argv[i - 1].replace(/^--/, ''))));
const die = m => { console.error(m); process.exit(1); };
// the kit's Python: PYTHON, else the kit's .venv, else the system one
let PY = process.env.PYTHON || [join(ROOT, '.venv', 'Scripts', 'python.exe'), join(ROOT, '.venv', 'bin', 'python')].find(f => existsSync(f)) || (process.platform === 'win32' ? 'py' : 'python3');
const REA_PKG = 'rea-video[ocr] @ git+https://github.com/JuneYaooo/rea-video';

const pyHas = mod => spawnSync(PY, ['-c', `import ${mod}`], { stdio: 'ignore' }).status === 0;
const IG_POST = /^https?:\/\/(?:www\.|m\.)?instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:reels?|p|tv)\/([A-Za-z0-9_-]{5,})\/?(?:[?#].*)?$/;
const URL_HELP = 'teardown reads local files. The only URL it takes is a single Instagram post with --url (optional, needs instaloader). Anything else: download it yourself where you have the rights, then pass the file path.';

// Optional: fetch one named Instagram post anonymously with instaloader, then tear it down like a local file.
function fetchInstagram(url) {
  const m = IG_POST.exec(url);
  if (!m) die(`--url takes a single Instagram post or reel link (instagram.com/reel/<code>/ or /p/<code>/). Got: ${url}\nProfiles, hashtags, stories and other sites are not supported. ` + URL_HELP);
  if (!pyHas('instaloader')) die(`--url needs instaloader, an optional extra (MIT): ${PY} -m pip install instaloader\nOr download the video yourself where you have the rights and pass the file path.`);
  const dir = join(ROOT, 'teardown-in');
  console.log(`fetching Instagram post ${m[1]} anonymously (instaloader, no login) into ${relative(ROOT, dir)}/`);
  console.log('make sure you have the rights to this content and follow Instagram\'s terms.');
  const r = spawnSync(PY, [join(KIT, 'ig_fetch.py'), m[1], dir], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
  const file = (r.stdout || '').trim().split(/\r?\n/).pop();
  if (r.status !== 0 || !file || !existsSync(file)) die('Instagram download failed (see above). Nothing was logged in to.');
  return file;
}

const urlArg = opt('url');
if (flag('url') && !urlArg) die('usage: npm run teardown -- --url https://www.instagram.com/reel/<code>/');
if (pos[0] && /^[a-z]+:\/\//i.test(pos[0])) die((IG_POST.test(pos[0]) ? `Pass Instagram links with --url: npm run teardown -- --url ${pos[0]}\n` : '') + URL_HELP);
const input = urlArg ? fetchInstagram(urlArg) : pos[0];
if (!input) die('usage: npm run teardown -- <reel.mp4> [--out dir] [--engine rea|lite] [--install]  |  --url <instagram post url>');
const video = resolve(input);
if (!existsSync(video)) die('Not found: ' + video);
const name = (opt('name') || basename(video).replace(/\.[^.]+$/, '')).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'reference';
const out = resolve(opt('out', join(ROOT, 'teardown', name)));
mkdirSync(out, { recursive: true });
const RCACHE = require('./read-cache.cjs'), HOW = [opt('engine') ? 'engine ' + opt('engine') : '', ...['no-ocr', 'no-asr', 'vlm', 'no-scenes'].filter(flag)].filter(Boolean).join(' '); // what was asked for is part of the key
if (!flag('fresh') && !flag('reuse') && RCACHE.restore(video, out, HOW)) { console.log(`teardown: reused the reading of this reel (the same file, read by this version of the kit), with its frame log, font match and frame by frame read\n\nTeardown: ${join(out, 'Reel.md')}`); process.exit(0); }
if (!process.env.PYTHONUTF8) process.env.PYTHONUTF8 = '1'; // every Python step reads, writes and prints utf-8, whatever the Windows code page
const run = (cmd, args, o = {}) => { console.log('>', basename(cmd), args.map(a => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ')); execFileSync(cmd, args, { stdio: 'inherit', ...o }); };

// "stage <id>" lines say where the breakdown is. Studio reads them (kit/studio/stages.mjs) for its status line.
const STAGE = { cuts: 'finding cuts', captions: 'reading captions', camera: 'reading camera moves', transcribe: 'transcribing', sound: 'reading music and sounds', graphics: 'reading graphics', recipe: 'building the recipe' };
const stage = id => console.log(`stage ${id}: ${STAGE[id]}`);
// rea-video prints nothing while it works, so we watch what it writes: the sound picture and the first stills land
// once the cuts are found, then the text pass, then one sheet per shot as it reads the camera.
import backend from './cloud/backend.cjs';
import { attempt } from './cloud/stages.mjs';
import { cloudTeardown, referenceExtras, remoteReader } from './cloud/teardown.mjs';
async function runRea(cmd, args, pkg) {
  stage('cuts');
  if (await cloudTeardown(args, pkg, stage)) return;
  console.log('>', basename(cmd), args.map(a => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' '));
  const t0 = Date.now() - 1000, shots = join(pkg, 'shots');
  const fresh = f => { try { return statSync(f).mtimeMs >= t0; } catch { return false; } };
  const names = () => { try { return readdirSync(shots).filter(n => fresh(join(shots, n))); } catch { return []; } };
  let at = 0;
  const look = () => {
    const n = names();
    if (at < 2 && (fresh(join(pkg, 'packaging')) || n.some(x => /^shot_\d+\.jpg$/.test(x)))) { at = 2; stage('camera'); }
    else if (at < 1 && (fresh(join(pkg, 'audio.png')) || n.some(x => /_first\.jpg$/.test(x)))) { at = 1; stage('captions'); }
  };
  const timer = setInterval(look, 700);
  try {
    const run = ([c, a]) => new Promise((ok, no) => { const p = spawn(c, a, { stdio: 'inherit' }); p.on('error', no); p.on('close', x => (x === 0 ? ok() : no(new Error(`${basename(cmd)} exited with ${x}`)))); });
    // on Windows the kit's Python starts the module (the unsigned launcher is blocked), and a refused launcher anywhere falls back to it (kit/rea-launch.cjs)
    try { await run(RL.launcher(process.platform, cmd, PY, args)); } catch (e) { const f = RL.fallback(e, PY, args); if (!f) throw e; console.warn(`note: ${basename(cmd)} could not start (${e.code}); running it through Python`); await run(f); }
  } finally { clearInterval(timer); }
}

function findRea() {
  if (process.env.REA_VIDEO && existsSync(process.env.REA_VIDEO)) return process.env.REA_VIDEO;
  const bin = process.platform === 'win32' ? 'rea-video.exe' : 'rea-video';
  const pyDir = PY.includes('/') || PY.includes('\\') ? dirname(PY) : null;
  for (const d of [pyDir, ...(process.env.PATH || '').split(delimiter)].filter(Boolean)) { const f = join(d, bin); if (existsSync(f)) return f; }
  return null;
}
function installRea() {
  console.log(`installing rea-video into ${PY} (Apache-2.0; first breakdown downloads ~216 MB of audio models)`);
  run(PY, ['-m', 'pip', 'install', REA_PKG]);
  // rapidocr-onnxruntime pulls opencv-python, which fights opencv-python-headless for cv2 (rea-video's setup note)
  spawnSync(PY, ['-m', 'pip', 'uninstall', '-y', 'opencv-python'], { stdio: 'inherit' });
  run(PY, ['-m', 'pip', 'install', '--force-reinstall', '--no-deps', 'opencv-python-headless>=4.8,<5']);
}

let engine = opt('engine', 'rea');
const frameFile = join(out, 'frames.json');
const framesReady = (flag('reuse') && existsSync(frameFile)) ||
  attempt('frames', video, frameFile, {});
const cloudReference = backend.pick('teardown').name === 'modal';
const speechFile = join(out, '.whisper-' + process.pid + '.json');
const speechReady = cloudReference && !(flag('reuse') && existsSync(join(out, 'speech.json'))) && !flag('no-asr') && engine === 'rea' &&
  attempt('speech', video, speechFile, { model: opt('model', 'base.en') });
const referenceFps = Number(opt('reference-fps'));
const rawTextFile = join(out, 'screen-text.raw.json');
if (!flag('reuse')) rmSync(rawTextFile, { force: true });
const textReady = cloudReference && !flag('reuse') && referenceFps > 0 && referenceFps <= 12 &&
  attempt('reference_text', video, rawTextFile, { fps: referenceFps });
// --install also sets up the kit's Python tools when they are missing (kit/setup.mjs, what the Setup check installs).
// An install that fails never stops the breakdown. Studio shows the "stage install" and "install failed" lines in its chat.
let rea = engine === 'rea' ? findRea() : null;
const needPy = flag('install') && !pyHas('cv2'), needRea = flag('install') && engine === 'rea' && !rea && !remoteReader();
if (needPy || needRea) {
  console.log(`stage install: Installing what we need to read a reference, the first time only: ${[needPy && 'the Python packages in requirements.txt', needRea && 'rea-video from GitHub and about 216 MB of models'].filter(Boolean).join(', and ')}. This can take a few minutes.`);
  let bad = null;
  if (needPy) {
    spawnSync(process.execPath, [join(KIT, 'setup.mjs'), '--only', 'python'], { stdio: 'inherit' });
    const venv = [join(ROOT, '.venv', 'Scripts', 'python.exe'), join(ROOT, '.venv', 'bin', 'python')].find(f => existsSync(f));
    if (venv && !process.env.PYTHON) PY = venv;
    if (!pyHas('cv2')) bad = 'The Python packages';
  }
  if (needRea && !bad) {
    try { installRea(); } catch (e) { console.warn('note: ' + String(e.message).split('\n')[0]); bad = 'rea-video'; }
    if (!(rea = findRea())) bad = 'rea-video';
    if (!pyHas('cv2')) bad = 'OpenCV'; // its last step puts OpenCV back
  }
  if (bad) console.log(`install failed: ${bad} did not install, so parts of this reference may not be read. We will not try again by ourselves. The Setup check can install it.`);
}
if (engine === 'rea' && !rea && remoteReader()) rea = 'rea-video';
if (engine === 'rea' && !rea) {
  console.warn(`note: rea-video not found. For the full breakdown: npm run teardown -- ${input} --install\n      (or pip install "${REA_PKG}"). Using the built-in fallback for now.`);
  engine = 'lite';
}

let b;
if (engine === 'rea') {
  const pkg = join(out, 'videomd');
  // rea-video can be there and still not run (its Python module gone, a crash part way). The breakdown must not stop
  // for that: the built-in reader takes over, and one plain line says so.
  try {
  if (flag('reuse') && existsSync(join(pkg, 'breakdown.json'))) console.log('reusing ' + join(pkg, 'breakdown.json') + ' (--reuse)');
  else {
    const base = ['decompose', video, '-o', pkg, '--lang', 'en', ...(flag('no-ocr') ? ['--no-ocr'] : []), ...(flag('no-asr') ? ['--no-asr'] : [])];
    // --vlm: a vision model describes each shot (the effects and transitions measurements miss). When that call fails
    // (no key, a bad key, the service is down) the breakdown runs again without it, so a teardown never fails for it
    if (flag('vlm')) { try { await runRea(rea, [...base, '--vlm', ...(opt('max-vlm-shots') ? ['--max-vlm-shots', String(opt('max-vlm-shots'))] : [])], pkg); } catch (e) { console.warn('note: the descriptions (--vlm) failed; reading the reference without them'); await runRea(rea, [...base, '--no-vlm'], pkg); } }
    else await runRea(rea, base, pkg);
  }
  b = V.loadBreakdown(pkg);
  } catch (e) {
    console.warn(`note: rea-video did not run (${String(e.message).split('\n')[0]}), so the built-in reader is reading this reference. It is rougher. The Setup check can install rea-video again.`);
    engine = 'lite';
    rmSync(join(pkg, 'breakdown.json'), { force: true }); // a part-written or unreadable one would make Studio say rea-video read it
  }
}
if (engine !== 'rea') {
  const f = join(out, 'fallback.json');
  run(PY, [join(KIT, 'teardown.py'), 'analyze', video, '--out', f, ...(flag('no-ocr') ? ['--no-ocr'] : []), ...(flag('no-asr') ? ['--no-asr'] : []), '--model', opt('model', 'base.en')]);
  b = V.loadBreakdown(f);
}

// speech: rea-video's optional ASR is SenseVoice; when it is off, use faster-whisper (already a kit dependency)
if (!(b.speech && b.speech.ok && (b.speech.lines || []).length) && !flag('no-asr') && engine === 'rea' && (speechReady || pyHas('faster_whisper'))) {
  const f = join(out, 'speech.json');
  stage('transcribe');
  if (flag('reuse') && existsSync(f)) { const sp = JSON.parse(readFileSync(f, 'utf8')); if (sp.ok) b.speech = sp; }
  else {
  const gpuRead = await speechReady;
  if (gpuRead) renameSync(speechFile, f);
  const r = gpuRead ? { status: 0 } : spawnSync(PY, ['-c', `import sys,json;sys.path.insert(0,${JSON.stringify(KIT)});import teardown as T;json.dump(T.speech_words(${JSON.stringify(video)},${JSON.stringify(opt('model', 'base.en'))}) or {},open(${JSON.stringify(f)},'w'))`], { stdio: 'inherit' });
  if (!r.status && existsSync(f)) { const sp = JSON.parse(readFileSync(f, 'utf8')); if (sp.ok) b.speech = sp; }
  }
}

const spans = (b.shots || []).map(s => ({ start: +s.start, end: +s.end }));
const screenFile = join(out, 'screen.json');
const screenReady = (flag('reuse') && existsSync(screenFile)) ||
  (!flag('no-ocr') && backend.pick('screen').name === 'modal' &&
    attempt('screen', video, screenFile, { shots: spans }));

// tempo of each library bed, once, so the recipe can suggest the closest one
const cacheF = join(ROOT, 'teardown', '.bed-bpm.json');
let bpms = {}; try { bpms = JSON.parse(readFileSync(cacheF, 'utf8')); } catch {}
const audio = b.audio || {};
stage('sound');
if ((audio.tempo_bpm || (audio.music || {}).tempo_bpm) && pyHas('librosa')) {
  for (const bed of Object.keys(R.BEDS || {})) {
    if (bpms[bed]) continue;
    const f = R.bedFile(bed);
    if (!f || !existsSync(f)) continue;
    const g = join(out, '.bed-grid.json');
    const r = spawnSync(PY, [join(KIT, 'beats.py'), f, '--duration', '60', '--out', g], { stdio: 'ignore' });
    if (!r.status && existsSync(g)) bpms[bed] = JSON.parse(readFileSync(g, 'utf8')).tempo_bpm;
  }
  mkdirSync(dirname(cacheF), { recursive: true });
  writeFileSync(cacheF, JSON.stringify(bpms, null, 1));
}

// extras: front/behind per title, vignette and noise per shot, labelled contact sheet
const titles = V.pickTitles(b);
writeFileSync(join(out, 'titles.json'), JSON.stringify(titles, null, 1));
const fxPy = join(ROOT, 'effects', '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const exPy = existsSync(fxPy) ? fxPy : PY; // the effects venv has MediaPipe for the person mask
const bf = engine === 'rea' ? join(out, 'videomd', 'breakdown.json') : join(out, 'fallback.json');
let extras = {};
stage('graphics');
const measured = await referenceExtras(video, out, JSON.parse(readFileSync(bf)), titles) || await promisify(execFile)(exPy, [join(KIT, 'teardown.py'), 'extras', video, '--breakdown', bf,
  '--titles', join(out, 'titles.json'), '--out', join(out, 'extras.json'), '--sheet', join(out, 'contact.jpg')])
  .then(() => true, () => false);
const got = measured && loadExtras(join(out, 'extras.json'));
if (got) extras = got;
else console.warn('note: extras failed (no layer hints, vignette or contact sheet)');

// what is on screen in every shot (kit/scene_look.py): exact text lines and where the boxes sit, how split shots frame the
// speaker, and the running captions. screen.json; a remake copies from it, and compare_scene measures the same way
{ const sf = join(out, 'screen.json'), shotsF = join(out, '.shots.json');
  if (!(await screenReady)) {
    writeFileSync(shotsF, JSON.stringify(spans));
    if (spawnSync(PY, [join(KIT, 'scene_look.py'), 'shots', video, '--shots', shotsF, '--out', sf, ...(flag('no-ocr') ? ['--no-ocr'] : [])], { stdio: 'inherit' }).status) console.warn('note: the text and boxes of each shot were not read (the rest of the breakdown is kept)');
    rmSync(shotsF, { force: true });
  }
  try { extras.screen = JSON.parse(readFileSync(sf, 'utf8')); } catch {} }

// every frame, as numbers: cuts, words coming and going, moves, where the person is (kit/frames_log.py). The agent reads the
// frames against it, and a draft waits until it has seen them all (kit/studio/ref-effects.mjs)
if (!(await framesReady) && spawnSync(PY, [join(KIT, 'frames_log.py'), 'read', video, '--out', join(out, 'frames.json')], { stdio: 'inherit' }).status) { rmSync(join(out, 'frames.json'), { force: true }); console.warn('note: the frame by frame log was not made (it needs Python with OpenCV)'); }

stage('recipe');
// titles your agent read off the sheets (titles.agent.json, kept across re-runs) win over the OCR read
const agentTitles = require('./teardown/phrases.cjs').readAgentTitles(out);
const convert = () => V.convert(b, extras, { name, bpms, recipePath: relative(ROOT, join(out, 'Reel.md')), ...(agentTitles ? { agentTitles: agentTitles.titles, agentUnread: agentTitles.unread } : {}) });
// the colours of the titles and whether they go behind the person, from the frames while each title is up (kit/title_roles.py).
// Needs the titles first (OCR's, or the ones your agent read), so the recipe is made, measured and made again.
let res = convert();
{ const inF = join(out, '.titles-in.json'), rf = join(out, 'title-roles.json');
  rmSync(rf, { force: true });
  if (res.titles.length) {
    writeFileSync(inF, JSON.stringify(res.titles));
    const r = spawnSync(exPy, [join(KIT, 'title_roles.py'), video, '--breakdown', bf, '--titles', inF, '--out', rf], { stdio: 'inherit' });
    rmSync(inF, { force: true });
    extras.title_roles = !r.status ? loadExtras(rf) : null;
    if (extras.title_roles) res = convert();
    else console.warn('WARNING: the title colours and whether titles go behind the person were not read from this video (the Python tools for it did not run). The Setup check can install them.');
  } }
writeFileSync(join(out, 'Reel.md'), res.md);
writeFileSync(join(out, 'teardown.md'), res.report);
// B-roll: where the reference shows it (screen panels, split screens, shots with no speaker), what it showed and how
// it is treated (kit/broll_fx.py measures the motion, shake, glitch, colour and the way in and out). kit/broll-slots.cjs
// (a fault in this step must not lose the breakdown: the recipe is already written, so it is kept without the block)
try {
  const BS = require('./broll-slots.cjs');
  const cands = [];
  for (const g of (res.graphics || []).filter(g => g.type === 'screen-card')) {
    const e = ((extras.graphics || []).filter(x => x.type === 'screen-card' && Array.isArray(x.bbox)).sort((a, z) => Math.abs(a.start - g.start) - Math.abs(z.start - g.start))[0]) || null;
    cands.push({ start: g.start, end: g.end, kind: 'panel', box: e && Math.abs(e.start - g.start) < 0.5 ? e.bbox : [(1 - (g.w || 0.66)) / 2, (g.y || 0.68) - 0.11, g.w || 0.66, 0.22], border: g.border, shows: g.named || g.subject, shot: 'screen recording', source: g.sourceGuess });
  }
  for (const sh of (res.shots || []).filter(x => x.cutaway)) cands.push({ start: sh.start, end: sh.end, kind: 'full', shows: sh.broll || null });
  let measured = [];
  if (pyHas('cv2')) {
    const spF = join(out, 'broll-splits.json');
    if (!spawnSync(PY, [join(KIT, 'broll_fx.py'), 'splits', video, '--out', spF], { stdio: 'inherit' }).status) for (const sp of JSON.parse(readFileSync(spF, 'utf8'))) if (!cands.some(c => c.start < sp.end && c.end > sp.start)) cands.push({ start: sp.start, end: sp.end, kind: 'split', box: sp.box });
    cands.sort((a, z) => a.start - z.start);
    if (cands.length) {
      const inF = join(out, 'broll-in.json'), mF = join(out, 'broll.json');
      writeFileSync(inF, JSON.stringify(cands.map((c, i) => ({ n: i + 1, start: c.start, end: c.end, box: c.kind === 'full' ? null : c.box, border: c.border || null }))));
      if (!spawnSync(PY, [join(KIT, 'broll_fx.py'), 'measure', video, '--slots', inF, '--out', mF], { stdio: 'inherit' }).status) measured = JSON.parse(readFileSync(mF, 'utf8'));
      else console.warn('note: the B-roll effects were not read (the slots keep their times and shape)');
    }
  } else if (cands.length) console.warn('note: opencv is missing, so the B-roll effects were not read (the slots keep their times and shape)');
  cands.sort((a, z) => a.start - z.start);
  const faces = (res.shots || []).filter(x => x.face).map(x => ({ start: x.start, end: x.end, eyeY: x.face.eyeY, faceH: x.face.faceH }));
  const script = ((b.speech && b.speech.lines) || []).map(l => ({ start: +l.start, end: +l.end, say: l.text }));
  const slots = BS.detect(cands, measured, { faces, script });
  res.md = BS.appendBlock(res.md, slots);
  writeFileSync(join(out, 'Reel.md'), res.md);
  console.log(`b-roll: ${slots.length} slot${slots.length === 1 ? '' : 's'} in the reference${slots.length ? ' (' + slots.map(x => `${x.kind} ${x.start}-${x.end}s${x.shows ? ' ' + x.shows : ''}, ${x.fx.motion}, in ${x.fx.in}`).join('; ') + ')' : ''}`);
} catch (e) { console.warn('note: the B-roll slots of the reference were not read (' + String(e.message).split('\n')[0] + '); the rest of the breakdown is kept'); }
// titles.json again, as the recipe has them: which titles' text we are not sure of (lowConfidence, why), and the look read
writeFileSync(join(out, 'titles.json'), JSON.stringify(res.titles, null, 1));
if (res.titleLook) writeFileSync(join(out, 'title-look.json'), JSON.stringify(res.titleLook, null, 1));
{ const un = res.titles.filter(t => t.lowConfidence); if (un.length) console.log(`check ${un.length} title${un.length === 1 ? '' : 's'} before a draft, the text may be misread: ${un.map(t => `#${t.n} "${t.text}" (${t.why})`).join('; ')}`); }
{ const added = V.saveScenes(res, out, { library: !flag('no-scenes') }); if (res.scenes.length) console.log(`scenes: ${res.scenes.length} made from the reference (${res.scenes.map(x => x.name).join(', ')}), ${added.length} new in the menu with a REF badge`); }
// title sheets (1.29.0): the stretches with big text as labelled contact sheets, and the instruction for an agent to
// read the designed titles from them (kit/sheets.mjs). ffmpeg and Pillow only; a re-run with --reuse keeps the ones it has.
try {
  const TS = await import('./sheets.mjs');
  const sh = flag('reuse') && TS.readTitleSheets(out).length ? TS.readTitleSheets(out) : TS.writeTitleSheets(video, out, { py: PY });
  if (sh.length) console.log(`title sheets: ${sh.length} in ${join(out, TS.TITLE_SHEETS.dir)} (ask.txt there is the instruction for an agent to read the titles)`);
} catch (e) { console.warn('note: the title sheets were not made (' + String(e.message).split('\n')[0] + ')'); }
const r = RM.load(join(out, 'Reel.md'));
const { errs } = RM.validate(r);
if (errs.length) console.warn('note: the Reel.md needs a fix before a remake:\n- ' + errs.join('\n- '));
await Promise.all([speechReady, textReady]);
rmSync(speechFile, { force: true });
RCACHE.remember(video, out, HOW); // the next job with this reel copies this folder, with what is read into it later
console.log('\n' + RM.summary(r));
console.log(`\nTeardown: ${join(out, 'Reel.md')}\nReport:   ${join(out, 'teardown.md')} (contact sheet: contact.jpg${engine === 'rea' ? ', full rea-video report: videomd/report.html' : ''})
Show the user what was detected, let them change it, then remake:
  npm run reel -- --recipe ${relative(process.cwd(), join(out, 'Reel.md'))} --clip inbox/<your-clip>.mp4`);
