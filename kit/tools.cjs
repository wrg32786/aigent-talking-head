// Studio's own ffmpeg and ffprobe, named in local/tools.json: kit/setup.mjs writes it on a Mac, where Homebrew's ffmpeg-full has
// the drawtext filter but is keg-only (off PATH). Every kit entry point requires this first; that folder then goes first on the
// process's PATH and FFMPEG / FFPROBE name the programs, so each ffmpeg the kit starts, Node or Python, is that one. The person's
// own PATH and Homebrew links are never changed. STUDIO_TOOLS names another file (tests).
// In:  local/tools.json {ffmpeg: an absolute path}, read when required
// Out: PATH, FFMPEG and FFPROBE of this process; save(path) writes the file and uses it
'use strict';
const fs = require('fs'), path = require('path');
const FILE = process.env.STUDIO_TOOLS || path.join(__dirname, '..', 'local', 'tools.json');

function apply() {
  let t = null;
  try { t = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return null; }
  const ff = t && typeof t.ffmpeg === 'string' && path.isAbsolute(t.ffmpeg) && fs.existsSync(t.ffmpeg) ? t.ffmpeg : null;
  if (!ff) return null;
  const dir = path.dirname(ff), rest = (process.env.PATH || '').split(path.delimiter).filter(p => p && p !== dir);
  process.env.PATH = [dir, ...rest].join(path.delimiter);
  process.env.FFMPEG = ff;
  const probe = path.join(dir, path.basename(ff).replace(/^ffmpeg/, 'ffprobe'));
  if (fs.existsSync(probe)) process.env.FFPROBE = probe;
  return dir;
}

// remember an ffmpeg for this install (an absolute path to the program) and use it from now on
function save(ffmpeg) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify({ ffmpeg, note: 'Studio uses this ffmpeg (kit/tools.cjs). Your own PATH is not changed.' }, null, 1) + '\n');
  return apply();
}

apply();
module.exports = { FILE, apply, save };
