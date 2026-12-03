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
    // a talking-head hole is usually a dip (bright card -> speaker -> card).
    // A lit speaker between two dark cards is a jump up into the mid-grey
    // speaker range (about 70-140) that then recovers.
    const dip = jump <= -dY;
    const speakerUp = jump >= dY && prev < 70 && cur >= 70 && cur <= 140;
    if (!dip && !speakerUp) continue;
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

function nearEdge(t, edges, slop) {
  return (edges || []).some(e => Math.abs(t - e) <= slop);
}

function check(file, o = {}) {
  const series = o.series || measure(file);
  const spikes = spikesOf(series, o);
  const slop = o.edgeSlop != null ? o.edgeSlop : 0.2;
  let edges = o.edges || null;
  if (!edges && o.inserts) {
    edges = [];
    for (const s of o.inserts) {
      const a = +s.at, z = a + (+s.dur || 0);
      if (Number.isFinite(a)) edges.push(a);
      if (Number.isFinite(z)) edges.push(z);
    }
  }
  const fails = [], notes = [];
  for (const s of spikes) (edges && !nearEdge(s.t, edges, slop) ? notes : fails).push(s);
  return {
    file, frames: series.length,
    duration: series.length ? series[series.length - 1].t : 0,
    spikes, fails, notes,
    ok: fails.length === 0
  };
}

function lineFor(s) {
  const span = s.width === 1 ? `${s.t.toFixed(3)}s` : `${s.t.toFixed(3)}-${s.end.toFixed(3)}s`;
  return `  ${span}  ${s.width} frame${s.width === 1 ? '' : 's'}  Y ${s.from.toFixed(1)} -> ${s.y.toFixed(1)} (dY ${s.dY >= 0 ? '+' : ''}${s.dY.toFixed(1)})`;
}

function report(result) {
  const fails = result.fails || result.spikes || [], notes = result.notes || [];
  const lines = [];
  if (result.ok && !notes.length) lines.push(`flash_check: ok, ${result.frames} frames, no 1-3 frame brightness spikes`);
  else if (result.ok) lines.push(`flash_check: ok, ${notes.length} note${notes.length === 1 ? '' : 's'} away from overlay edges`);
  else lines.push(`flash_check: ${fails.length} spike${fails.length === 1 ? '' : 's'} (a 1-3 frame dip that recovers)`);
  for (const s of fails) lines.push(lineFor(s));
  if (notes.length) {
    lines.push(`notes (${notes.length}, not at an overlay edge):`);
    for (const s of notes) lines.push(lineFor(s));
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
