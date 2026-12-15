// Ends a test's Studio server, then deletes what it made. The server goes first and for good, and a folder that an ffmpeg it
// started still writes into is deleted again until it stays gone: rmSync's own maxRetries only tries the emptied folder again,
// so one cut written late failed a whole CI run (ENOTEMPTY, rmdir inbox/studio/<job>/cuts) after every check had passed.
// In: the server's process and the folders. Out: nothing; throws when a folder cannot be deleted for 15 s.
import { rmSync } from 'node:fs';

export async function stopAndClean(srv, dirs, ms = 15e3) {
  if (srv.exitCode === null && srv.signalCode === null) await new Promise(ok => { srv.once('exit', ok); srv.kill('SIGKILL'); });
  for (const d of dirs) {
    const end = Date.now() + ms;
    for (;;) {
      try { rmSync(d, { recursive: true, force: true }); break; }
      catch (e) { if (Date.now() > end) throw e; await new Promise(ok => setTimeout(ok, 200)); }
    }
  }
}
