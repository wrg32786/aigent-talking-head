// HyperFrames (https://github.com/heygen-com/hyperframes, Apache-2.0) as an engine the plugged-in AI drives: it writes
// HTML, CSS and GSAP compositions, and the real hyperframes CLI checks and renders them to video. Nothing here designs a
// scene or picks one; it finds the CLI, stores what the AI wrote, checks the render options and credits the result.
// In:  a composition name, its HTML, render options { format, fps, quality, resolution, start, end }, the environment
// Out: status() where the CLI is and the fix when it is not, renderArgs() the CLI flags, contractNotes() homework hints,
//      credit() the storyboard line "HyperFrames: <name>", compositionNames() for a "hyperframes:<name>" source
const fs = require('fs');
const path = require('path');

const PIN = require('./pin.json');
const HERE = __dirname, RUNTIME = path.join(HERE, 'runtime');
const SETUP = 'npm run hyperframes:setup (installs hyperframes@' + PIN.version + ' into kit/hyperframes/runtime and its render browser, about 120 MB plus Chrome)';
const FORMATS = Object.freeze({
  mp4: { ext: '.mp4', alpha: false, use: 'A finished full-frame B-roll clip or motion scene (H.264).' },
  webm: { ext: '.webm', alpha: true, use: 'A see-through overlay (VP9 with alpha), the web-native one.' },
  mov: { ext: '.mov', alpha: true, use: 'A see-through overlay (ProRes 4444 with alpha), the one ffmpeg and editors read best.' },
  gif: { ext: '.gif', alpha: false, use: 'A small loop for a page or a PR (best at 15 fps).' },
});
const QUALITY = ['draft', 'looks', 'delivery'];
const RESOLUTIONS = ['portrait', 'landscape', 'square', 'portrait-1440p', 'landscape-1440p', 'square-1440p', 'portrait-4k', 'landscape-4k', 'square-4k'];
const NAME = /^[a-z0-9][a-z0-9-]{0,47}$/;

const okName = name => typeof name === 'string' && NAME.test(name);
const credit = name => 'HyperFrames: ' + name;
// "hyperframes:intro" or "hyperframes:intro,outro" credits compositions; returns the names, or null for any other source
const compositionNames = source => /^hyperframes:[a-z0-9][a-z0-9-]{0,47}(?:,[a-z0-9][a-z0-9-]{0,47})*$/.test(source ?? '') ? source.slice(12).split(',') : null;

function nodeOk(version = process.versions.node) {
  const [a, b] = String(version).split('.').map(Number), [x, y] = PIN.node.split('.').map(Number);
  return a > x || (a === x && b >= y);
}
function onPath(name, env) {
  const exts = process.platform === 'win32' ? (env.PATHEXT || '.CMD;.EXE').split(';') : [''];
  for (const dir of String(env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const ext of exts) { const file = path.join(dir, name + ext.toLowerCase()); if (fs.existsSync(file)) return file; }
  }
  return null;
}
// a .cmd or .bat shim runs only through a shell, where tool input could become command text: run the script npm put beside
// it with node instead, or nothing. A .js or .mjs file runs with node too
function runnable(bin, from) {
  if (/\.(?:cmd|bat)$/i.test(bin)) { const js = path.join(path.dirname(bin), 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs'); return fs.existsSync(js) ? { bin: js, from, node: true } : null; }
  return { bin, from, ...(/\.[cm]?js$/i.test(bin) ? { node: true } : {}) };
}
// the version of an installed CLI, read from its own package.json beside the script (null when that is not the hyperframes package)
function versionOf(bin) { try { const p = JSON.parse(fs.readFileSync(path.join(path.dirname(fs.realpathSync(bin)), '..', 'package.json'), 'utf8')); return p.name === PIN.package ? p.version : null; } catch { return null; } }
// Only an explicit HYPERFRAMES_BIN can override the pin. A runtime from before a Studio update may still be on disk.
function findBin(env = process.env, runtime = RUNTIME) {
  if (env.HYPERFRAMES_BIN) return fs.existsSync(env.HYPERFRAMES_BIN) ? runnable(env.HYPERFRAMES_BIN, 'HYPERFRAMES_BIN') : null;
  const own = path.join(runtime, 'node_modules', 'hyperframes', 'bin', 'hyperframes.mjs');
  const bundled = fs.existsSync(own), found = bundled ? own : onPath('hyperframes', env);
  const r = found && runnable(found, bundled ? 'kit/hyperframes/runtime' : 'PATH'), v = r && versionOf(r.bin);
  return !r ? null : v === PIN.version ? r : { ...r, off: v || 'of an unknown version' };
}
function status(env = process.env, runtime = RUNTIME) {
  const found = findBin(env, runtime), node = process.versions.node;
  if (!nodeOk(node)) return { installed: false, node, pinned: PIN.version, fix: 'HyperFrames needs Node ' + PIN.node + ' or newer on this computer (this is ' + node + '). Install Node 22 LTS or later, or render on Modal (STUDIO_CLOUD=modal, npm run cloud:setup).' };
  if (!found) return { installed: false, node, pinned: PIN.version, fix: 'HyperFrames is not installed on this computer. Run ' + SETUP + ', or render on Modal (STUDIO_CLOUD=modal, npm run cloud:setup).' };
  if (found.off) return { installed: false, node, pinned: PIN.version, fix: (found.from === 'PATH' ? 'The hyperframes on PATH' : 'The bundled HyperFrames runtime') + ' (' + found.bin + ') is ' + found.off + ', and Studio runs only ' + PIN.version + '. Run ' + SETUP + ', or render on Modal (STUDIO_CLOUD=modal, npm run cloud:setup).' };
  return { installed: true, node, pinned: PIN.version, ...found, fix: null };
}

function number(value, [lo, hi], what) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(what + ' must be a number from ' + lo + ' to ' + hi);
  return n;
}
// the render options as hyperframes render flags; unknown values are refused with the choices, nothing is guessed
function renderArgs(o = {}) {
  const format = o.format || 'mp4';
  if (!Object.hasOwn(FORMATS, format)) throw new Error('format must be one of ' + Object.keys(FORMATS).join(', '));
  const args = ['--format', format];
  if (o.fps != null) args.push('--fps', String(number(o.fps, [1, 120], 'fps')));
  if (o.quality != null) { if (!QUALITY.includes(o.quality)) throw new Error('quality must be one of ' + QUALITY.join(', ')); args.push('--quality', o.quality); }
  if (o.resolution != null) { if (!RESOLUTIONS.includes(o.resolution)) throw new Error('resolution must be one of ' + RESOLUTIONS.join(', ')); args.push('--resolution', o.resolution); }
  const start = o.start == null ? null : number(o.start, [0, 600], 'start'), end = o.end == null ? null : number(o.end, [0.04, 600], 'end');
  if (start != null && end != null && end <= start) throw new Error('end must come after start');
  if (start != null) args.push('--start', String(start));
  if (end != null) args.push('--end', String(end));
  return { format, ext: FORMATS[format].ext, args };
}

// homework hints from the HyperFrames render contract, read off the HTML before the CLI lints it; never a veto
function contractNotes(html) {
  const s = String(html || ''), notes = [];
  const add = (rule, fix) => notes.push({ rule, fix });
  if (!/data-composition-id\s*=/.test(s)) add('root', 'Give the root element data-composition-id, data-start="0", data-duration, data-width and data-height.');
  if (!/data-width\s*=/.test(s) || !/data-height\s*=/.test(s)) add('size', 'Set data-width and data-height on the root (1080 and 1920 for a 9:16 reel).');
  if (!/data-duration\s*=/.test(s)) add('duration', 'The root data-duration is the clip length in seconds.');
  if (!/window\.__timelines\s*\[/.test(s)) add('timeline', 'Build one paused GSAP timeline and register it: window.__timelines["<data-composition-id>"] = tl.');
  if (/\bDate\.now\s*\(|\bnew Date\s*\(|\bperformance\.now\s*\(/.test(s)) add('clock', 'No clocks: everything visible is a function of timeline time.');
  if (/\bMath\.random\s*\(/.test(s)) add('random', 'No unseeded Math.random(): the same frame must render the same way every time.');
  if (/\b(?:setTimeout|setInterval|requestAnimationFrame)\s*\(/.test(s)) add('timers', 'No timers or animation frames: tween on the paused timeline instead.');
  if (/\brepeat\s*:\s*-1\b/.test(s)) add('repeat', 'No repeat: -1; give a finite repeat count that fits the duration.');
  if (/\bfetch\s*\(|XMLHttpRequest|WebSocket/.test(s)) add('network', 'No network fetches at render time; put files in assets/.');
  if (/<canvas\b/i.test(s) && /(?:\.decode\s*\(|document\.fonts\.(?:ready|load)|new Image\s*\()/.test(s) && !/\bbuildReady\b/.test(s))
    add('canvas-ready', 'Register image decoding and font loading in window.__hf.buildReady[sceneId]. A render worker can capture blank frames before a canvas has painted. Check frames 0 and 1.');
  if (/<(?:video|audio)\b[^>]*\b(?:autoplay|loop)\b/i.test(s)) add('media', 'Never autoplay or loop media; time the <video> with data-start and data-duration.');
  return notes;
}

module.exports = { PIN, HERE, RUNTIME, SETUP, FORMATS, QUALITY, RESOLUTIONS, okName, credit, compositionNames, nodeOk, findBin, status, renderArgs, contractNotes };
