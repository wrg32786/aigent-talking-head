// Bring an approved local presenter take into a new Studio video. No provider sign-in or generation.
// In: studio_import_presenter { file, job, port? }. The agent streams the MP4 to this computer's Studio.
// Out: one verified footage entry, duration and codecs. An interrupted transfer never becomes footage.
import { createReadStream, createWriteStream, existsSync, linkSync, mkdirSync, realpathSync, rmSync, rmdirSync, statSync } from 'node:fs';
import { extname, isAbsolute, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { held } from './draft-loop.mjs';

const run = promisify(execFile);
const jobName = /^[a-z0-9][a-z0-9-]{0,48}$/;
const empty = 'Start a new named video with new_video. Presenter import never replaces a take or edits an existing video.';
const fail = (message, code = 409) => { throw Object.assign(new Error(message), { code }); };

function target(job) {
  if (typeof job !== 'string' || !jobName.test(job)) fail('Use the exact job returned by new_video.', 400);
}
function sameVideo(s, job, seq) {
  if (s?.format !== 'aigent-studio' || s.job !== job || String(s.videoSeq ?? 0) !== seq)
    fail('The open Studio video changed. Check studio_get_state before importing.');
}
function size(bytes) {
  if (!Number.isSafeInteger(bytes) || bytes < 12 || bytes > 1024 ** 3) fail('Use one completed MP4 up to 1 GB.', 400);
}

export function presenterTool(get) {
  return {
    name: 'studio_import_presenter',
    description: 'Import an approved local talking-head MP4 with audio into a new empty Studio video. Use the job returned by new_video and the full local file path. For a HeyGen take, retrieve the finished MP4 with your connected provider first. This tool does not generate, charge or publish.',
    inputSchema: { type: 'object', properties: {
      job: { type: 'string', pattern: jobName.source },
      file: { type: 'string', description: 'Absolute local path to the finished MP4.' },
      port: { type: 'integer', minimum: 1, maximum: 65535 }
    }, required: ['job', 'file'], additionalProperties: false },
    direct: async a => {
      target(a.job);
      if (a.port !== undefined && (!Number.isInteger(a.port) || a.port < 1 || a.port > 65535)) fail('Use the local Studio port.', 400);
      if (typeof a.file !== 'string' || !isAbsolute(a.file) || /^[\\/]{2}/.test(a.file) || extname(a.file).toLowerCase() !== '.mp4')
        fail('Save the finished MP4 locally and give its absolute path.', 400);
      const file = realpathSync(a.file), st = statSync(file);
      if (!st.isFile() || extname(file).toLowerCase() !== '.mp4' || /^[\\/]{2}/.test(file)) fail('Choose a local MP4 file.', 400);
      size(st.size);
      const { state } = await get(a, '/api/state', { redirect: 'error' }), seq = String(state?.videoSeq ?? 0);
      sameVideo(state, a.job, seq);
      if (state.footage?.length) fail(empty);
      const body = createReadStream(file);
      try {
        return await get(a, '/api/upload?kind=presenter&job=' + a.job + '&seq=' + encodeURIComponent(seq), {
          method: 'POST', body, duplex: 'half', redirect: 'error',
          headers: { 'content-length': String(st.size), 'content-type': 'video/mp4' }
        });
      } finally { body.destroy(); }
    }
  };
}

// Probe the received bytes as a local MP4 only. Decode both tracks to catch bad or silent takes before the board changes.
async function inspect(file) {
  const input = ['-protocol_whitelist', 'file', '-f', 'mov', '-i', file];
  const options = { windowsHide: true, timeout: 180000, maxBuffer: 256 * 1024 };
  try {
    const probe = await run('ffprobe', ['-v', 'error', ...input, '-show_entries',
      'format=duration:stream=codec_type,codec_name,width,height:stream_disposition=attached_pic', '-of', 'json'], options);
    const { streams, format } = JSON.parse(probe.stdout);
    const v = streams.find(s => s.codec_type === 'video'), a = streams.find(s => s.codec_type === 'audio');
    if (!(+format.duration > 0 && v?.width && v.height && !v.disposition?.attached_pic && a?.codec_name))
      fail('The MP4 needs both a moving picture and an audio track.', 400);
    const decoded = await run('ffmpeg', ['-hide_banner', '-nostdin', '-nostats', '-xerror', ...input,
      '-map', '0:v:0', '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'], options);
    if (!/frame=\s*[1-9]/.test(decoded.stderr)) fail('The presenter video has no readable frames.', 400);
    const peak = /max_volume:\s*([-\d.]+) dB/.exec(decoded.stderr);
    if (!peak || !(Number(peak[1]) > -91)) fail('This take is silent. Choose the version with your voice.', 400);
    return { width: v.width, height: v.height, duration: +format.duration, codec: v.codec_name, audio: a.codec_name };
  } catch (e) {
    if (e.code === 400) throw e;
    if (e.code === 'ENOENT') fail('Studio needs FFmpeg and ffprobe to check a presenter take.', 503);
    fail('The presenter MP4 did not decode. Check that the download finished and includes picture and sound.', 400);
  }
}

export async function acceptPresenter(req, url, { ROOT, C, update, busy }) {
  if (req.headers['x-studio-agent'] !== '1') fail('Only the connected Studio agent can import a presenter.', 403);
  const job = url.searchParams.get('job'), seq = url.searchParams.get('seq');
  target(job);
  const bytes = Number(req.headers['content-length']);
  size(bytes);
  const base = join(ROOT, 'inbox', 'studio'), dir = join(base, job);
  function check(s) {
    sameVideo(s, job, seq);
    const reason = held(s) || C.videoBusy(s);
    if (reason) fail(reason);
    if (busy()) fail('Wait for Studio to finish saving, then check the open video.');
    if (C.hasEdit(s) || s.clips || s.outputs?.length || s.takes?.length || Object.keys(s.tx || {}).length ||
        existsSync(dir) || existsSync(join(ROOT, 'jobs', job))) fail(empty);
  }
  check(C.load());
  mkdirSync(base, { recursive: true });
  const tmp = join(base, '.presenter-' + randomBytes(16).toString('hex'));
  const path = 'inbox/studio/' + job + '/presenter.mp4', dest = join(ROOT, path);
  try {
    await pipeline(req, createWriteStream(tmp, { flags: 'wx' }));
    if (statSync(tmp).size !== bytes) fail('The transfer was incomplete. Check the source file.', 400);
    const info = await inspect(tmp);
    // Nothing asynchronous between re-reading the session, claiming an unused directory, and saving.
    let claimed = false, linked = false;
    try {
      update(s => {
        check(s);
        mkdirSync(dir); claimed = true;
        linkSync(tmp, dest); linked = true;
        const added = C.addFootage(s, path);
        if (!added.added || added.reset) fail(empty);
      });
    } catch (e) {
      if (linked && !C.load().footage?.includes(path)) rmSync(dest, { force: true });
      if (claimed) try { rmdirSync(dir); } catch { /* Never remove a nonempty folder. */ }
      throw e;
    }
    return { job, path, info: { ...info, size: bytes }, next: 'Read the words and confirm the take against the approved script before planning the edit.' };
  } finally { rmSync(tmp, { force: true }); }
}
