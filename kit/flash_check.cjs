// Brightness-spike check for 1-3 frame flashes: a talking-head hole between
// full-screen overlays. A real cut stays at the new level; a flash dips (the
// speaker shows through) and recovers within three frames.
//
//   node kit/flash_check.cjs <video.mp4>
//   const { check } = require('./flash_check.cjs'); check(file)
//
// Exit 1 when spikes are found. compare_scene and npm run verify call this.
'use strict';
const { spawnSync } = require('child_process');

const T = { dY: 25, recover: 15, maxWidth: 3 };

function frames(text) {
  const out = []; let cur = null;
  for (const l of String(text).split('\n')) {
    const m = /pts_time:([-0-9.]+)/.exec(l);
    if (m) { cur = { t: +m[1] }; out.push(cur); continue; }
    const k = /^lavfi\.([\w.]+)=(.*)$/.exec(l.trim());
    if (k && cur && /YAVG$/.test(k[1])) cur.y = +k[2];
  }
  return out.filter(f => f.y != null);
}

function measure(file) {
  // file=- writes the metadata to stdout so -v error can stay quiet (same as kit/picturecheck.cjs)
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-v', 'error', '-i', file, '-an',
    '-vf', 'signalstats,metadata=print:file=-', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 << 20 });
  if (r.status !== 0) throw new Error((r.stderr || r.stdout || 'ffmpeg failed').trim().split('\n').slice(-4).join(' '));
  return frames(r.stdout || '');
}

// series: [{t,y}, ...]
function spikesOf(series, o = {}) {
  const dY = o.dY != null ? o.dY : T.dY;
  const recover = o.recover != null ? o.recover : T.recover;
  const maxW = o.maxWidth != null ? o.maxWidth : T.maxWidth;
  const out = [];
  const n = series.length;
  for (let i = 1; i < n; i++) {
    const prev = series[i - 1].y, cur = series[i].y, jump = cur - prev;
    // a talking-head hole is a dip; a hard cut or a bright new scene is not
    if (jump > -dY) continue;
    // already inside a spike we recorded
    if (out.length && series[i].t <= out[out.length - 1].end + 1e-6) continue;
    let found = null;
    for (let w = 1; w <= maxW && i + w < n; w++) {
      const back = series[i + w].y;
      if (Math.abs(back - prev) <= Math.max(recover, Math.abs(jump) * 0.35) && Math.abs(back - cur) >= dY) {
        found = { width: w, recoverAt: series[i + w].t, recoverY: back };
        break;
      }
    }
    if (!found) continue;
    out.push({
      t: series[i].t,
      end: series[i + found.width - 1].t,
      width: found.width,
      y: cur,
      from: prev,
      dY: jump,
      recoverAt: found.recoverAt
    });
  }
  return out;
}

function check(file, o = {}) {
  const series = o.series || measure(file);
  const spikes = spikesOf(series, o);
  return {
    file, frames: series.length,
    duration: series.length ? series[series.length - 1].t : 0,
    spikes,
    ok: spikes.length === 0
  };
}

function report(result) {
  const lines = [];
  if (result.ok) lines.push(`flash_check: ok, ${result.frames} frames, no 1-3 frame brightness spikes`);
  else {
    lines.push(`flash_check: ${result.spikes.length} spike${result.spikes.length === 1 ? '' : 's'} (a 1-3 frame dip that recovers)`);
    for (const s of result.spikes) {
      const span = s.width === 1 ? `${s.t.toFixed(3)}s` : `${s.t.toFixed(3)}-${s.end.toFixed(3)}s`;
      lines.push(`  ${span}  ${s.width} frame${s.width === 1 ? '' : 's'}  Y ${s.from.toFixed(1)} -> ${s.y.toFixed(1)} (dY ${s.dY >= 0 ? '+' : ''}${s.dY.toFixed(1)})`);
    }
  }
  return lines.join('\n');
}

module.exports = { check, measure, spikesOf, frames, report, T };

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('Usage: node kit/flash_check.cjs <video.mp4>'); process.exit(2); }
  try {
    const r = check(file);
    console.log(report(r));
    process.exit(r.ok ? 0 : 1);
  } catch (e) {
    console.error(String(e.message || e));
    process.exit(2);
  }
}
