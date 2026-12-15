// Studio's cloud boost from Node: is it set up and on, for the setup page and the agent. The work itself is Python
// (kit/cloud/cloud_matte.py, cloud_whisper.py), the test shards (kit/cloud/shards.mjs) and the final picture in time
// chunks (kit/cloud/render-chunks.mjs).
// In:  a Python to ask (any python3 works: kit/cloud/cloud_env.py needs nothing installed), the environment
// Out: status(py) -> { mode, provider, configured, on, why }; never throws (a failed check is "not configured").
//      renderChunks(out) -> true when the cloud wrote kit/assemble.cjs's picture to out, false to make it here
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');

function status(py, env = process.env) {
  const exe = py || (process.platform === 'win32' ? 'python' : 'python3');
  try {
    const r = spawnSync(exe, [path.join(__dirname, 'cloud_env.py')], { encoding: 'utf8', timeout: 90e3, env });
    const j = JSON.parse((r.stdout || '').trim().split('\n').pop() || '{}');
    if (typeof j.configured === 'boolean') return j;
  } catch { /* below */ }
  return { mode: env.STUDIO_CLOUD || 'off', provider: 'modal', configured: false, on: false, why: 'the cloud check did not run' };
}

// the final picture in time chunks on the cloud, for kit/assemble.cjs. Only a render that starts from the graded
// picture (BASE) and is no sample or base pass goes; render-chunks.mjs says no to the rest (a short reel, the cloud not
// set up) and to any cloud error, and the picture is then made here as before
function renderChunks(out, env = process.env) {
  if (env.STUDIO_CLOUD === 'off') return false;
  // a whole render on a cloud machine (kit/cloud/modal_whole.py): the same time chunks, side by side on its own cores
  if (env.STUDIO_INSIDE) return !!env.BASE && !env.BASEONLY && !env.SAMPLE_SCALE && !env.SAMPLE_FAST && !env.SAMPLE_MUTE && spawnSync(process.execPath, [path.join(__dirname, 'render-chunks.mjs'), out], { stdio: 'inherit', env: { ...env, STUDIO_BASE_PIECES: '' } }).status === 0;
  const backend = require('./backend.cjs');
  const stage = env.BASEONLY ? 'base' : env.SAMPLE_SCALE === '64x114' && env.BASE ? 'sound' : 'preview';
  if (stage === 'preview' && !env.BASE && !env.SAMPLE_FAST && !env.SAMPLE_SCALE && !env.SAMPLE_MUTE) return false;
  const choice = backend.pick(stage, env);
  if (choice.name === 'local') { console.info('Studio is assembling here. ' + choice.why); return false; }
  if (stage === 'sound' || (stage === 'preview' && !env.BASE)) {
    try {
      const cut = JSON.parse(require('node:fs').readFileSync('cut.json', 'utf8'));
      const seconds = cut.segs.reduce((n, s) => n + s.out - s.in + (s.pad || 0), cut.tail ?? 0.3);
      const why = require('./placement.cjs').short(stage, seconds);
      if (why) { console.info(why); return false; }
    } catch { return false; }
  }
  if (stage !== 'preview' || !env.BASE) {
    return spawnSync(process.execPath, [path.join(__dirname, 'assembly.mjs'), stage, out], { stdio: 'inherit', env }).status === 0;
  }
  return spawnSync(process.execPath, [path.join(__dirname, 'render-chunks.mjs'), out], { stdio: 'inherit', env: { ...env, STUDIO_CLOUD: choice.name } }).status === 0;
}

module.exports = { status, renderChunks };
