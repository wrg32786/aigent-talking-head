// One file written whole, safe while another process writes it at the same moment (12-13: two saves of Studio's state shared one
// state.json.tmp, so the second rename failed ENOENT; and on Windows a rename onto a file another process has open fails EPERM for
// a moment).
// In:  file, the text to write
// Out: writeWhole(file, text): a tmp of its own beside file, renamed over it. A rename Windows refuses for now (EPERM, EBUSY,
//      EACCES) is tried again for about a second; anything else, or a refusal that lasts, throws and leaves no tmp behind
import { writeFileSync, renameSync, rmSync } from 'fs';

const BUSY = ['EPERM', 'EBUSY', 'EACCES'], nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function writeWhole(file, text) {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`; writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try { return renameSync(tmp, file); } catch (e) { if (!BUSY.includes(e.code) || i >= 40) { rmSync(tmp, { force: true }); throw e; } nap(25); }
  }
}
