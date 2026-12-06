// A reference reel is read once (laps 4 and 5: every fresh job read the same two reels again, 12 to 15 minutes each time). What a reading leaves in its teardown
// folder (kit/teardown.mjs: Reel.md and the rest; the frame log, frames.json; the font match, fonts.json; the agent's frame by frame read, frames-read.json and
// effects.json) is found again by the reel's own bytes and the version of the reader, and copied into the next job's folder, so nothing is read twice. Another
// version of the kit's reader reads it again, and so does a folder that is gone. The index is beside the teardowns (teardown/.reads.json; READ_CACHE_DIR moves it).
// In:  a reel file and the teardown folder it is read into; how: what the reading was asked for (its engine and flags), part of the key
// Out: key(file, how) the reel's key; version() the reader's; restore(file, out, how) copies the last reading in (true when it did); remember(file, out, how)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.dirname(__dirname), at = () => process.env.READ_CACHE_DIR || path.join(ROOT, 'teardown'), index = () => path.join(at(), '.reads.json');
// the reader: the kit's version and the code that reads a reel. A change to any of it is another reader
const READER = ['package.json', 'kit/teardown.mjs', 'kit/teardown.py', 'kit/teardown', 'kit/frames_log.py', 'kit/title_fonts.py', 'kit/scene_look.py', 'kit/title_roles.py'];
let VER = null;
function version() {
  if (VER) return VER;
  const h = crypto.createHash('sha1'), add = f => { let st; try { st = fs.statSync(f); } catch { return; } if (st.isDirectory()) { for (const x of fs.readdirSync(f).sort()) add(path.join(f, x)); return; } h.update(path.relative(ROOT, f)); h.update(fs.readFileSync(f)); };
  try { h.update(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version); } catch { /* no version: the code alone */ }
  for (const f of READER.slice(1)) add(path.join(ROOT, f));
  return (VER = h.digest('hex').slice(0, 16));
}
const key = (file, how = '') => crypto.createHash('sha256').update(fs.readFileSync(file)).update('\0' + how).digest('hex').slice(0, 32);
const read = () => { try { return JSON.parse(fs.readFileSync(index(), 'utf8')); } catch { return {}; } };
function remember(file, out, how = '') {
  const all = read(); all[key(file, how)] = { ver: version(), dir: path.resolve(out), at: new Date().toISOString() };
  fs.mkdirSync(at(), { recursive: true }); const tmp = index() + '.' + process.pid; fs.writeFileSync(tmp, JSON.stringify(all, null, 1)); fs.renameSync(tmp, index());
}
function restore(file, out, how = '') {
  const e = read()[key(file, how)], from = e && e.dir;
  if (!e || e.ver !== version() || !from || !fs.existsSync(path.join(from, 'Reel.md')) || path.resolve(from) === path.resolve(out)) return false;
  fs.mkdirSync(out, { recursive: true }); fs.cpSync(from, out, { recursive: true, force: true });
  fs.writeFileSync(path.join(out, '.read-from'), from + '\n'); // the effect list and the frame by frame read in it are another job's (kit/studio/ref-effects.mjs)
  remember(file, out, how); // the newest folder has all of it, and what is read there next stays with it
  return true;
}
module.exports = { key, version, restore, remember, READER };
