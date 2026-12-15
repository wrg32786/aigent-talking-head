// Select a media stage backend from Studio's saved setup and the current machine.
// In: stage, environment, optional detection results.
// Out: backend name and a user-facing reason.
'use strict';
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const configFile = env => env.STUDIO_STAGES_CONFIG || (env.STUDIO_DIR && path.join(env.STUDIO_DIR, 'cloud.json')) || path.join(os.homedir(), '.config', 'aigent-studio', 'cloud.json');
function saved(env) {
  try { return JSON.parse(fs.readFileSync(configFile(env), 'utf8')) || {}; } catch { return {}; }
}
function python(env) {
  const candidate = path.join(os.homedir(), '.modal-venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  return env.STUDIO_CLOUD_PYTHON || (fs.existsSync(candidate) ? candidate : 'python3');
}
const ready = new Map();
function reachable(name, env, config) {
  const key = JSON.stringify([name, env.STUDIO_STAGES_APP || config.app, env.STUDIO_REMOTE || config.remote, configFile(env)]);
  const cached = ready.get(key);
  if (cached && Date.now() - cached.at < 60000) return cached.ok;
  const ok = spawnSync(process.execPath, [path.join(__dirname, 'probe.mjs'), name], {
    timeout: 5500, stdio: 'ignore', env
  }).status === 0;
  ready.set(key, { ok, at: Date.now() });
  return ok;
}
function pick(stage, env = process.env, config = saved(env), detected = {}) {
  if (env.STUDIO_INSIDE) return { name: 'local', why: 'The whole render is on a cloud machine already' }; // kit/cloud/modal_whole.py
  const mode = String(env.STUDIO_CLOUD || config.backend || 'auto').toLowerCase();
  const remote = env.STUDIO_REMOTE || config.remote;
  let modal = detected.modal ?? (fs.existsSync(env.MODAL_CONFIG_PATH || path.join(os.homedir(), '.modal.toml')) || !!(env.MODAL_TOKEN_ID && env.MODAL_TOKEN_SECRET));
  if (mode === 'auto' && stage !== 'setup' && !Object.hasOwn(detected, 'modal') && modal) modal = reachable('modal', env, config);
  if (mode === 'auto' && !modal && remote && !Object.hasOwn(detected, 'remote') && !Object.hasOwn(detected, 'modal') && stage !== 'setup') {
    detected = { ...detected, remote: reachable('remote', env, config) };
  }
  if (mode === 'remote' || (mode === 'auto' && !modal && remote)) {
    if (detected.remote === false) return { name: 'local', why: 'The rented box did not answer in 5 seconds' };
    return remote ? { name: 'remote', why: 'Studio uses the rented box' } : { name: 'local', why: 'Set up the rented box with npm run cloud:setup' };
  }
  if (['modal', 'auto', 'on', 'true', '1', 'yes'].includes(mode)) {
    return modal ? { name: 'modal', why: 'Studio uses Modal' } : { name: 'local', why: 'Modal is not set up. Run npm run cloud:setup' };
  }
  return { name: 'local', why: 'Cloud processing is switched off' };
}
module.exports = { configFile, pick, python, saved };
