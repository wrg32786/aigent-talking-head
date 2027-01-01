// In:  Modal job object { op, ... }
// Out: parsed JSON result returned by kit/cloud/modal_reel_tools.py
// Node bridge to kit/cloud/modal_reel_tools.py (runs heavy video/GPU jobs on Will's Modal account).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const MODAL_SCRIPT = fileURLToPath(new URL('./modal_reel_tools.py', import.meta.url));

const TOKEN_ID_RE = /^ak-[A-Za-z0-9]+$/;
const TOKEN_SECRET_RE = /^as-[A-Za-z0-9]+$/;

export function cleanModalEnv(baseEnv = process.env) {
  const env = { ...baseEnv };
  // Mirror kit/cloud/cloud_env.py: drop malformed token env vars so ~/.modal.toml is used cleanly
  if (env.MODAL_TOKEN_ID && !TOKEN_ID_RE.test(env.MODAL_TOKEN_ID)) {
    delete env.MODAL_TOKEN_ID;
    delete env.MODAL_TOKEN_SECRET;
  }
  if (env.MODAL_TOKEN_SECRET && !TOKEN_SECRET_RE.test(env.MODAL_TOKEN_SECRET)) {
    delete env.MODAL_TOKEN_SECRET;
  }
  return env;
}

export function findModalBin() {
  const candidates = [
    process.env.STUDIO_MODAL_BIN,
    process.env.STUDIO_CLOUD_PYTHON ? join(dirname(process.env.STUDIO_CLOUD_PYTHON), 'modal') : null,
    '/home/box/.modal-venv/bin/modal',
    '/mnt/bot/box/.modal-venv/bin/modal',
  ].filter(Boolean);
  return candidates.find(c => c === 'modal' || existsSync(c)) ?? 'modal';
}

export function runModalJob(job, { timeoutMs = 900_000 } = {}) {
  const td = mkdtempSync(join(tmpdir(), 'studio-modal-job-'));
  const jobFile = join(td, 'job.json');
  const resultFile = join(td, 'result.json');
  try {
    writeFileSync(jobFile, JSON.stringify({ ...job, resultOut: resultFile }), 'utf8');
    const modalBin = findModalBin();
    execFileSync(modalBin, ['run', MODAL_SCRIPT, '--job-json', jobFile], {
      env: cleanModalEnv(),
      encoding: 'utf8',
      maxBuffer: 20 * 1024 * 1024,
      timeout: timeoutMs,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!existsSync(resultFile)) {
      throw new Error('Modal job completed without writing result JSON.');
    }
    return JSON.parse(readFileSync(resultFile, 'utf8'));
  } finally {
    rmSync(td, { recursive: true, force: true });
  }
}

export function renderPresetOnModal(htmlPath, { width, height, fps, duration, transparent }, out) {
  runModalJob({ op: 'html_preset', htmlPath, out, opts: { width, height, fps, duration, transparent } });
  return out;
}
