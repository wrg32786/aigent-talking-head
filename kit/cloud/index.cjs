// Studio's cloud boost from Node: is it set up and on, for the setup page and the agent. The work itself is Python
// (kit/cloud/cloud_matte.py, cloud_whisper.py), the test shards (kit/cloud/shards.mjs) and the final picture in time
// chunks (kit/cloud/render-chunks.mjs).
// In:  a Python to ask (any python3 works: kit/cloud/cloud_env.py needs nothing installed), the environment
// Out: status(py) -> { mode, provider, configured, on, why }; never throws (a failed check is "not configured").
//      renderChunks(out) -> true when the cloud wrote kit/assemble.cjs's picture to out, false to make it here
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');

function status(py) {
  const exe = py || (process.platform === 'win32' ? 'python' : 'python3');
  try {
    const r = spawnSync(exe, [path.join(__dirname, 'cloud_env.py')], { encoding: 'utf8', timeout: 90e3, env: process.env });
    const j = JSON.parse((r.stdout || '').trim().split('\n').pop() || '{}');
    if (typeof j.configured === 'boolean') return j;
  } catch { /* below */ }
  return { mode: process.env.STUDIO_CLOUD || 'off', provider: 'modal', configured: false, on: false, why: 'the cloud check did not run' };
}

// the final picture in time chunks on the cloud, for kit/assemble.cjs. Only a render that starts from the graded
// picture (BASE) and is no sample or base pass goes; render-chunks.mjs says no to the rest (a short reel, the cloud not
// set up) and to any cloud error, and the picture is then made here as before
function renderChunks(out, env = process.env) {
  if (!/^(modal|auto|1|on|true|yes)$/i.test(String(env.STUDIO_CLOUD || '').trim()) || !env.BASE || ['BASEONLY', 'SAMPLE_FAST', 'SAMPLE_SCALE', 'SAMPLE_MUTE'].some(k => env[k])) return false;
  return spawnSync(process.execPath, [path.join(__dirname, 'render-chunks.mjs'), out], { stdio: 'inherit', env }).status === 0;
}

module.exports = { status, renderChunks };
