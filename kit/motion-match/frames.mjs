// motion-match/frames: read a video as small gray frames, or one frame in color, with ffmpeg and ffprobe only.
// Windows-safe: execFileSync with an argument list (no shell), no temp folders, no shell tools. The two programs are
// found on PATH, or from FFMPEG and FFPROBE (the same way the rest of the kit finds them).
//
//   probe(file)                        -> { width, height, fps, seconds }   (a phone's rotation is applied)
//   decodeGray(file, opts?)            -> { w, h, fps, n, frames: Uint8Array[] }
//        opts: fps (25), width (160), height (from the aspect, or pass one to match another video), start (0), maxSeconds (90)
//   grabRgb(file, seconds, w, h)       -> Uint8Array (w*h*3), the frame at that time
import { execFileSync } from 'node:child_process';

const FF = () => process.env.FFMPEG || 'ffmpeg', FP = () => process.env.FFPROBE || 'ffprobe';
export function probe(file) {
  const j = JSON.parse(execFileSync(FP(), ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,avg_frame_rate,duration:stream_tags=rotate:stream_side_data=rotation', '-show_entries', 'format=duration', '-of', 'json', file], { encoding: 'utf8', maxBuffer: 1 << 22, stdio: ['ignore', 'pipe', 'pipe'] }));
  const s = (j.streams || [])[0]; if (!s) throw new Error('no video in ' + file);
  const rot = Math.abs(Number((s.side_data_list || []).map(d => d.rotation).find(r => r != null) ?? (s.tags || {}).rotate ?? 0)) % 180 === 90;
  const [a, b] = String(s.avg_frame_rate || '25/1').split('/').map(Number), fps = a && (b || 1) ? a / (b || 1) : 25;
  return { width: rot ? s.height : s.width, height: rot ? s.width : s.height, fps: +fps.toFixed(3), seconds: Number(s.duration || (j.format || {}).duration || 0) };
}
export function decodeGray(file, o = {}) {
  const fps = o.fps || 25, w = o.width || 160, p = o.height ? null : probe(file), h = o.height || Math.max(2, Math.round(w * p.height / p.width / 2) * 2), start = o.start || 0, max = o.maxSeconds || 90;
  const buf = execFileSync(FF(), ['-v', 'error', '-ss', String(start), '-i', file, '-t', String(max), '-vf', `fps=${fps},scale=${w}:${h}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
  const size = w * h, n = Math.floor(buf.length / size), frames = [];
  for (let i = 0; i < n; i++) frames.push(new Uint8Array(buf.buffer, buf.byteOffset + i * size, size));
  return { w, h, fps, n, frames };
}
export function grabRgb(file, seconds, w, h) {
  const buf = execFileSync(FF(), ['-v', 'error', '-ss', String(Math.max(0, seconds)), '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}:flags=area`, '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = new Uint8Array(w * h * 3); out.set(buf.subarray(0, w * h * 3)); return out;
}
