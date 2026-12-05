// Studio's cloud boost from Node: is it set up and on, for the setup page and the agent. The work itself is Python
// (kit/cloud/cloud_matte.py, cloud_whisper.py) and the test shards (kit/cloud/shards.mjs).
// In:  a Python to ask (any python3 works: kit/cloud/cloud_env.py needs nothing installed), the environment
// Out: status(py) -> { mode, provider, configured, on, why }; never throws (a failed check is "not configured")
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

module.exports = { status };
