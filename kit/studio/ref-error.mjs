// The plain reason a reference download or teardown failed, from the lines the run printed.
// A Node stack trace ends with lines like "    at checkExecSyncError (node:child_process:943:11)"; those are never
// the reason. A missing Python module means the Python tools are not installed, so it gets the python fix (Studio
// shows an Install button for it) and a plain sentence instead of the trace.
import { fixOf } from './fetch.mjs';

const NOISE = l => /^\s*at\s/.test(l) || /^\s*\^+\s*$/.test(l) || /^Node\.js v\d/.test(l) || /^\s*[{}]\s*$/.test(l) || /^\s*(status|signal|output|pid|stdout|stderr|code):/.test(l) || /node:internal\//.test(l) || l.startsWith('$');
const PY_MOD = /ModuleNotFoundError: No module named '([^']+)'/;
const PY_MISSING = /\b(python3?|python\.exe)\b.*\b(ENOENT|not found|is not recognized)\b/i;

export function refFailure(lines = []) {
  const all = lines.map(l => String(l || ''));
  const mod = all.map(l => PY_MOD.exec(l)).find(Boolean);
  if (mod) return { error: `Studio's Python tools are not installed (no ${mod[1]}), so it could not read this reel. Install them, then press Retry.`, fix: 'python' };
  if (all.some(l => PY_MISSING.test(l))) return { error: "Studio could not find Python, so it could not read this reel. Install Studio's Python tools, then press Retry.", fix: 'python' };
  const keep = all.filter(l => !NOISE(l));
  const e = keep.filter(l => /download failed|error|Error|failed|not found/i.test(l)).pop();
  const msg = (e || keep[keep.length - 1] || 'failed').replace(/^download failed: /, '').replace(/^Error: /, '').trim();
  return { error: msg.slice(0, 300) || 'failed', fix: fixOf(e) };
}
