// A bounded reachability probe for automatic backend selection.
// In: backend name, read-only endpoint settings.
// Out: exit zero when the requested worker or deployed stages app answers.
import { mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { dispatch } from './stages.mjs';
const temp = await mkdtemp(join(tmpdir(), 'studio-probe-'));
try { await dispatch('check', process.argv[2], null, join(temp, 'ready')); }
catch { process.exitCode = 1; }
finally { await rm(temp, { recursive: true, force: true }); }
