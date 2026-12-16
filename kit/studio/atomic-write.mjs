// One file written whole, safe while another process writes it at the same moment (12-13: two saves of Studio's state shared one
// state.json.tmp, so the second rename failed ENOENT; and on Windows a rename onto a file another process has open fails EPERM for
// a moment).
// In:  file, the text to write
// Out: writeWhole(file, text): a tmp of its own beside file, renamed over it. A rename Windows refuses for now (EPERM, EBUSY,
//      EACCES) is tried again for about a second; anything else, or a refusal that lasts, throws and leaves no tmp behind
import { readFileSync, writeFileSync, renameSync, rmSync } from 'fs';

// readWhole(file): the JSON in it, or null when there is no such file. A file that cannot be read for now, or is only half there (a virus scanner, a sync folder,
//      a program that writes in place), is read again for about a second. One that stays broken is put aside beside itself, never written over, and that is
//      said: then null. A file that only stays locked throws: it is still good
const BUSY = ['EPERM', 'EBUSY', 'EACCES'], nap = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
export function writeWhole(file, text) {
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`; writeFileSync(tmp, text);
  for (let i = 0; ; i++) {
    try { return renameSync(tmp, file); } catch (e) { if (!BUSY.includes(e.code) || i >= 40) { rmSync(tmp, { force: true }); throw e; } nap(25); }
  }
}
export function readWhole(file) {
  for (let i = 0; ; i++) {
    try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) {
      if (e.code === 'ENOENT') return null;
      if (i < 40) { nap(25); continue; }
      if (e.code) throw e;
      const aside = `${file}.broken-${new Date().toISOString().replace(/[:.]/g, '-')}`; try { renameSync(file, aside); } catch (x) { if (x.code === 'ENOENT') return null; throw x; } /* ENOENT: another program of Studio was first */ console.error(`${file} cannot be read any more (${e.message}). It is kept as ${aside}, and a new one is started.`); return null;
    }
  }
}
