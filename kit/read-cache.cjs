// A reference reel is read once (laps 4 and 5: every fresh job read the same two reels again, 12 to 15 minutes each time). What a reading leaves in its teardown
// folder (kit/teardown.mjs: Reel.md and the rest; the frame log, frames.json; the font match, fonts.json; the agent's frame by frame read, frames-read.json and
// effects.json) is kept in a folder of its own, named by the reel's own bytes and the version of the reader (teardown/.reads/<key>-<version>/; READ_CACHE_DIR
// moves it), and copied into the next job's folder, so nothing is read twice. It is kept apart from the jobs' folders: Studio names jobs by the day, so the
// jobs of a day share a teardown folder, and a folder can be moved or overwritten (lap 5d: an index of job folders refused or lost its reading). Another
// version of the kit's reader reads it again.
// In:  a reel file and the teardown folder it is read into; how: what the reading was asked for (its engine and flags), part of the key
// Out: key(file, how) the reel's key; version() the reader's; remember(file, out, how) keeps a finished reading; restore(file, out, how) copies it in (true
//      when it did); keep(dir, ...names) adds what was read into a job's folder later (the font match, the frame by frame read) to the reading it came from
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.dirname(__dirname), at = () => path.join(process.env.READ_CACHE_DIR || path.join(ROOT, 'teardown'), '.reads'), MARK = '.read-key';
// the reader: the kit's version and the code that reads a reel. A change to any of it is another reader
const READER = ['package.json', 'kit/teardown.mjs', 'kit/teardown.py', 'kit/teardown', 'kit/frames_log.py', 'kit/title_fonts.py', 'kit/scene_look.py', 'kit/title_roles.py', 'kit/ref_text.py', 'kit/cloud/rea_stage.py', 'kit/cloud/modal_stages.py'];
let VER = null;
function version() {
  if (VER) return VER;
  const h = crypto.createHash('sha1'), add = f => { let st; try { st = fs.statSync(f); } catch { return; } if (st.isDirectory()) { for (const x of fs.readdirSync(f).sort()) add(path.join(f, x)); return; } h.update(path.relative(ROOT, f)); h.update(fs.readFileSync(f)); };
  try { h.update(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version); } catch { /* no version: the code alone */ }
  for (const f of READER.slice(1)) add(path.join(ROOT, f));
  return (VER = h.digest('hex').slice(0, 16));
}
const key = (file, how = '') => crypto.createHash('sha256').update(fs.readFileSync(file)).update('\0' + how).digest('hex').slice(0, 32);
const entry = (file, how) => path.join(at(), key(file, how) + '-' + version());
const LATER = ['fonts.json', 'fonts', 'frames-read.json', 'effects.json', '.read-from']; // what is read into a job's folder after its teardown
const mark = (out, e) => fs.writeFileSync(path.join(out, MARK), path.basename(e) + '\n'); // which reading a job's folder holds, for keep()
function remember(file, out, how = '') {
  const e = entry(file, how), tmp = e + '.' + process.pid, was = (() => { try { return fs.readFileSync(path.join(out, MARK), 'utf8').trim(); } catch { return null; } })();
  // a folder of the same name that held another reel keeps its font match and frame by frame read: they are not this reel's
  const skip = was && was !== path.basename(e) ? new Set(LATER.map(n => path.join(out, n))) : new Set();
  fs.mkdirSync(at(), { recursive: true }); fs.cpSync(out, tmp, { recursive: true, force: true, filter: f => !skip.has(f) }); // copied whole first, so a half copy is never found
  try { fs.renameSync(tmp, e); } catch { fs.cpSync(tmp, e, { recursive: true, force: true }); fs.rmSync(tmp, { recursive: true, force: true }); } // read again (--fresh): over the old one
  mark(out, e);
}
function restore(file, out, how = '') {
  const e = entry(file, how); if (!fs.existsSync(path.join(e, 'Reel.md'))) return false;
  fs.mkdirSync(out, { recursive: true }); fs.cpSync(e, out, { recursive: true, force: true });
  fs.writeFileSync(path.join(out, '.read-from'), e + '\n'); mark(out, e); // the effect list and the frame by frame read in it are another job's (kit/studio/ref-effects.mjs)
  return true;
}
function keep(dir, ...names) {
  let e; try { e = path.join(at(), fs.readFileSync(path.join(dir, MARK), 'utf8').trim()); } catch { return; } // not read through here
  if (!fs.existsSync(path.join(e, 'Reel.md'))) return;
  try { for (const n of names) if (fs.existsSync(path.join(dir, n))) fs.cpSync(path.join(dir, n), path.join(e, n), { recursive: true, force: true }); } catch { /* not kept: read again next time, never a failed save */ }
}
module.exports = { key, version, restore, remember, keep, READER };
