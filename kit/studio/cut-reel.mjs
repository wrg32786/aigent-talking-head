// Render makes the reel from the video's HyperFrames cut (found while making a real ad, 12-19: Render's reel-v1 left out every
// HyperFrames graphic while the board showed the cut, so a learner downloading it would ship the bare draft). When the agent named
// the video's parts with hyperframes_cut, the board shows that cut (kit/studio/wide-cut.mjs), so Render's reel is that cut: the
// newest render of each part, joined in order, the picture without encoding again and the sound brought to the delivery level every
// other reel gets (a part's own sound came out near -18 LUFS, 12-17). The draft is not rendered. Send to review makes one small copy
// of the newest finished picture to look at on a phone.
// In:  a job folder
// Out: plan(jobDir) -> null (no cut: Render as before) | { refuse } | { parts, note }; steps(job, renderSteps) -> the Render's steps;
//      make(jobDir) -> the new jobs/<job>/reel-vN.mp4. CLI: node kit/studio/cut-reel.mjs --name <job>
//      review(jobDir, { title, changes, question }) -> { dir, version, ... }: jobs/<job>/review-out/vN/ with video.mp4, poster.jpg and,
//      last, review.json, so whoever watches the folder for it finds the set complete. CLI: the same with --review
//      route(ctx, p, M, req, res): POST /api/review { file }, the page's Send to review button; true when it answered
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as WC from './wide-cut.mjs';
import { audioStamp, mixTag, tracks, withAudio } from './cut-audio.mjs';

const GAP = 0.05; // seconds between parts that still count as no gap

export function plan(jobDir) {
  const cut = WC.read(jobDir,{preflight:true});
  if (!cut || cut.refuse) return cut;
  let end = 0;
  for (const p of cut.parts) { if (p.at - end > GAP) return { refuse: `The HyperFrames cut has no part from ${+end.toFixed(2)} to ${p.at} s. Render makes the reel from the cut, so name parts with no gap from 0 s (hyperframes_cut).` }; end = p.end; }
  const missing = cut.parts.filter(p => !p.render).map(p => p.composition), stale = cut.parts.filter(p => p.stale).map(p => p.composition);
  if (cut.audioTracks!==undefined) {
    try { tracks(jobDir,cut.audioTracks,end); } catch(e) { return {refuse:e.message}; }
    if (!missing.length && !stale.length) return { parts:cut.parts, audioTracks:cut.audioTracks,
      note:'Render joins the HyperFrames pictures and replaces all scene sound with the continuous audio tracks: '+cut.audioTracks.map(t=>t.file).join(', ')+'.' };
  }
  if (missing.length || stale.length) return { refuse: [missing.length && `${missing.join(', ')} ${missing.length > 1 ? 'have' : 'has'} no render`, stale.length && `${stale.join(', ')} changed after ${stale.length > 1 ? 'their' : 'its'} last render`].filter(Boolean).join('; ') + `. The board shows this video's HyperFrames cut and Render makes the reel from it: render ${[...missing, ...stale].join(', ')} with hyperframes_render first.` };
  return { parts: cut.parts, note: `Render makes the reel from this video's HyperFrames cut (${cut.parts.map(p => p.composition).join(', ')}), as the board shows it; the draft is not rendered.` };
}

// the cut's reel, then the judge on it; the draft's own steps (b-roll, the reel, its effects, the plan refix) do not run
export const steps = (job, renderSteps) => [['kit/studio/cut-reel.mjs', ['--name', job]], ...renderSteps.filter(([f]) => f === 'kit/studio/judge.mjs')];

const encoding = f => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate,channels', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

// The parts one after another: the picture as it is, the sound opened and cut to its part's picture, since AAC tracks copied end to end
// keep each one's own silence at the start and padding at the end. Left uncompressed, so make() and review() encode it once
function joined(parts, out, work) {
  if (parts.length === 1) return copyFileSync(parts[0].render, out);
  const first = encoding(parts[0].render), odd = parts.find(x => encoding(x.render) !== first);
  if (odd) throw new Error(`${odd.composition}'s render is not encoded like ${parts[0].composition}'s, so the parts cannot be joined without encoding again: render every part with the same settings.`);
  const list = join(work, 'cut-reel.txt');
  const long = parts.map(x => +execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=duration', '-of', 'csv=p=0', x.render], { encoding: 'utf8' }).trim());
  writeFileSync(list, parts.map((x, i) => `file '${x.render.replace(/\\/g, '/').replace(/'/g, "'\\''")}'\nduration ${long[i]}`).join('\n') + '\n');
  const sound = !/audio/.test(first) ? [] : [...parts.flatMap(x => ['-i', x.render]), '-filter_complex', parts.map((_, i) => `[${i + 1}:a:0]apad=whole_dur=${long[i]},atrim=end=${long[i]}[a${i}]`).join(';') + ';' + parts.map((_, i) => `[a${i}]`).join('') + `concat=n=${parts.length}:v=0:a=1[a]`, '-map', '[a]', '-c:a', 'pcm_f32le'];
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, ...sound, '-map', '0:v:0', '-c:v', 'copy', '-bsf:v', 'setts=pts=PTS-STARTPTS:dts=DTS-STARTPTS', out], { stdio: ['ignore', 'inherit', 'inherit'] });
}

// The sound at the level kit/assemble.cjs delivers (-14 LUFS, peaks under -1 dBTP): measured, then one gain for the whole video and a
// limiter on the peaks alone, so the music stays where it was under the voice. Not loudnorm's own second pass: when the gain would push
// a peak too high its linear mode turns dynamic without a word and rides the sound (a real part needed +4.65 dB and did, 12-21).
// null when there is nothing to change (no sound, silence, already there)
function level(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const m = r.status === 0 && /\{[^{}]*"input_i"[^{}]*\}/.exec(r.stderr), j = m && JSON.parse(m[0]);
  if (!j || !(+j.input_i > -70) || (Math.abs(+j.input_i + 14) <= 0.5 && +j.input_tp <= -1)) return null;
  // The continuous lossless mix needs headroom for the final AAC encode. Keep the voice on its exact sample clock.
  const limiter = file.endsWith('.mov') ? '0.81:level=false:latency=true' : '0.87:level=false';
  return `volume=${(-14 - j.input_i).toFixed(2)}dB,aresample=192000,alimiter=limit=${limiter},aresample=48000`;
}

export function make(jobDir) {
  const p = plan(jobDir); if (!p) throw new Error('This video has no HyperFrames cut.'); if (p.refuse) throw new Error(p.refuse);
  let v = 1; while (existsSync(join(jobDir, `reel-v${v}.mp4`))) v++;
  const out = join(jobDir, `reel-v${v}.mp4`), work = join(jobDir, 'build'), whole = join(work, 'cut-reel.mov'); mkdirSync(work, { recursive: true });
  try {
    const stamp = JSON.stringify(audioStamp(jobDir,p)), tag = mixTag(jobDir,p);
    if (p.audioTracks) withAudio(jobDir,p,whole,work); else joined(p.parts, whole, work);
    if (tag && stamp!==JSON.stringify(audioStamp(jobDir,p))) throw Error('An audio file changed during the render. Check the recording and render again.');
    const af = level(whole);
    if (!af && !p.audioTracks && p.parts.length === 1) renameSync(whole, out);
    else execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', whole, '-map', '0', '-c:v', 'copy', ...(af?['-af', af]:[]), '-c:a', 'aac', '-b:a', '192k',
      ...(tag?['-metadata','comment='+tag]:[]), '-movflags', '+faststart', out], { stdio: ['ignore', 'inherit', 'inherit'] });
  } catch (e) { rmSync(out, { force: true }); throw e; }
  finally { rmSync(whole, { force: true }); }
  return out;
}

// bits a second for the picture: good at 1280 wide, and less for a long video so the file stays under 30 MB with its sound
export const rate = seconds => Math.min(3500e3, Math.floor(28e6 * 8 / Math.max(1, seconds)) - 192e3);
const newestReel = jobDir => { const n = readdirSync(jobDir).map(f => /^reel-v(\d+)\.mp4$/.exec(f)).filter(Boolean).sort((a, b) => b[1] - a[1])[0]; return n ? join(jobDir, n[0]) : null; };
// the graphics chip when this computer has Intel's, else the processor
const encoder = () => spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=s=640x360:d=0.2', '-c:v', 'h264_qsv', '-f', 'null', '-'], { stdio: 'ignore' }).status === 0 ? ['h264_qsv', '-preset', 'medium'] : ['libx264', '-preset', 'veryfast'];

export function review(jobDir, { title = '', changes = [], question = '', env = process.env } = {}) {
  const p = plan(jobDir), reel = p ? null : newestReel(jobDir); if (p && p.refuse) throw new Error(p.refuse);
  if (!p && !reel) throw new Error('No finished render to send yet: Render the video first, or name its HyperFrames parts with hyperframes_cut.');
  const out = join(jobDir, 'review-out'), work = join(jobDir, 'build'); let v = 1; while (existsSync(join(out, 'v' + v))) v++;
  const dir = join(out, 'v' + v), video = join(dir, 'video.mp4'), src = p ? join(work, 'review.mov') : reel;
  mkdirSync(work, { recursive: true }); mkdirSync(dir, { recursive: true });
  try {
    if (p?.audioTracks) withAudio(jobDir,p,src,work); else if (p) joined(p.parts, src, work);
    const seconds = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src], { encoding: 'utf8' }), b = rate(seconds), af = level(src), ff = a => execFileSync('ffmpeg', ['-v', 'error', '-y', ...a], { stdio: ['ignore', 'ignore', 'pipe'] });
    ff(['-i', src, '-vf', "scale='min(1280,iw)':-2", ...(af ? ['-af', af] : []), '-c:v', ...encoder(), '-b:v', b, '-maxrate', Math.round(b * 1.4), '-bufsize', b * 2, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', video].map(String));
    ff(['-ss', String(Math.min(1, seconds / 2)), '-i', video, '-frames:v', '1', '-q:v', '3', join(dir, 'poster.jpg')]);
    const note = { title: title || basename(jobDir), job: basename(jobDir), version: 'v' + v, date: new Date().toISOString(), seconds: Math.round(seconds * 100) / 100, changes, question }, file = join(dir, 'review.json');
    writeFileSync(file + '.part', JSON.stringify(note, null, 1) + '\n'); renameSync(file + '.part', file);
    // STUDIO_REVIEW_NOTIFY: a program of yours to run with review.json's path, so a send can reach you; its failure is said, never fatal
    let notified; if (env.STUDIO_REVIEW_NOTIFY) { const r = spawnSync(env.STUDIO_REVIEW_NOTIFY, [file], { timeout: 30e3, stdio: 'ignore', windowsHide: true }); notified = r.status === 0 || (r.error ? r.error.message : 'exit ' + r.status); }
    return { dir, ...note, megabytes: Math.round(statSync(video).size / 1e5) / 10, ...(notified === undefined ? {} : { notified }) };
  } catch (e) { rmSync(dir, { recursive: true, force: true }); try { if (!readdirSync(out).length) rmSync(out, { recursive: true }); } catch {} throw e; }
  finally { if (p) rmSync(src, { force: true }); }
}

// The button under the player. file is the video on screen: with no HyperFrames cut only the newest finished render goes, so nobody
// is sent an older render than the one they were watching. The send is a task of its own, so Studio answers while ffmpeg works
export async function route({ ROOT, C, json, readBody, runTask, update, view }, p, M, req, res) {
  if (p !== '/api/review' || M !== 'POST') return false;
  const { file } = await readBody(req), job = C.load().job, jobDir = job && join(ROOT, 'jobs', job), cut = job && plan(jobDir), reel = job && !cut && existsSync(jobDir) ? newestReel(jobDir) : null;
  const why = !job ? 'Open a video first: there is none to send.'
    : cut ? cut.refuse && `This video's cut is not finished: ${cut.refuse.split(/[.;] /)[0]}. Ask the chat to finish it, then send it.`
    : !reel ? 'There is no finished render to send yet. Ask the chat to render this video, then send it.'
    : file !== `jobs/${job}/${basename(reel)}` && 'The video on screen is not the newest finished render. Ask the chat to render this version, then send it.';
  if (why) { json(res, 409, { error: why }); return true; }
  runTask('review copy', () => [['kit/studio/cut-reel.mjs', ['--name', job, '--review']]], out => { update(st => { C.applyPatch(st, { reply: out.trim().split(/\r?\n/).pop(), from: 'studio', kind: 'action' }); }); });
  json(res, 202, view(C.load())); return true;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--name'), name = i > 0 ? process.argv[i + 1] : '';
  if (!/^[a-z0-9-]{1,49}$/.test(name || '')) { console.error('usage: node kit/studio/cut-reel.mjs --name <job> [--review]'); process.exit(2); }
  const jobDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'jobs', name);
  try {
    if (process.argv.includes('--review')) { const r = review(jobDir), t = Math.round(r.seconds); console.log(`Review copy ${r.version} is ready, ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} and ${r.megabytes} MB: jobs/${name}/review-out/${r.version}/video.mp4`); process.exit(0); }
    const out = make(jobDir), p = plan(jobDir); console.log(`jobs/${name}/${out.split(/[\\/]/).pop()}: the HyperFrames cut (${p.parts.map(x => `${x.composition} from ${x.at} s`).join(', ')})`); }
  catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
}
