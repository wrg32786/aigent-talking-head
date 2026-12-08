// Reads the encoded audio track with the same EBU R128 meter used to verify a reel.
// In: the finished MP4, including its audio and video stream timestamps.
// Out: integrated LUFS, true peak and stream alignment, with explicit missing evidence.
'use strict';
const { spawnSync } = require('node:child_process');

function loudness(file) {
  const result = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-map', '0:a:0', '-vn',
    '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 16 << 20 });
  const summary = result.status === 0 && result.stderr.split('Summary:').at(-1);
  const value = re => {
    const match = summary && summary.match(re);
    return match ? Number(match[1]) : null;
  };
  return { integratedLufs: value(/I:\s+(-?[\d.]+) LUFS/), truePeakDbtp: value(/Peak:\s+(-?[\d.]+) dBFS/) };
}

function measureAudio(file) {
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,start_time,duration',
    '-of', 'json', file], { encoding: 'utf8' });
  if (probe.status !== 0) return { available: false, reason: 'The stream timestamps could not be read.' };
  const { streams } = JSON.parse(probe.stdout);
  const a = streams.find(s => s.codec_type === 'audio'), v = streams.find(s => s.codec_type === 'video');
  if (!a) return { available: true, hasAudio: false, ok: false, reason: 'The render has no audio track.' };
  const { integratedLufs, truePeakDbtp } = loudness(file);
  const aligned = [a.start_time, a.duration, v?.start_time, v?.duration].every(s => s != null && Number.isFinite(+s));
  const start = aligned ? +a.start_time - +v.start_time : null;
  const end = aligned ? start + +a.duration - +v.duration : null;
  const sync = aligned ? { startOffsetSeconds: +start.toFixed(4), endOffsetSeconds: +end.toFixed(4),
    ok: Math.max(Math.abs(start), Math.abs(end)) < 0.15 } : null;
  const levelOK = integratedLufs == null ? null : integratedLufs > -15.5 && integratedLufs < -12.5;
  const peakOK = truePeakDbtp == null ? null : truePeakDbtp <= -0.5;
  const checks = [levelOK, peakOK, sync?.ok];
  return { available: integratedLufs != null, hasAudio: true, integratedLufs, truePeakDbtp, levelOK, peakOK, sync,
    ok: checks.includes(false) ? false : checks.every(x => x === true) ? true : null };
}
module.exports = { loudness, measureAudio };
