// The plain reason a reference download or teardown failed, from the lines the run printed.
// A Node stack trace ends with lines like "    at checkExecSyncError (node:child_process:943:11)"; those are never
// the reason. A missing Python module means the Python tools are not installed, so it gets the python fix (Studio
// shows an Install button for it) and a plain sentence instead of the trace.
import { fixOf } from './fetch.mjs';

const NOISE = l => /^\s*at\s/.test(l) || /^\s*\^+\s*$/.test(l) || /^Node\.js v\d/.test(l) || /^\s*[{}]\s*$/.test(l) || /^\s*(status|signal|output|pid|stdout|stderr|code):/.test(l) || /node:internal\//.test(l) || /^(Error: )?Command failed:/.test(l) || l.startsWith('$');
// a Python exception line: "ValueError: ...", "ModuleNotFoundError: No module named 'cv2'"
const PY_EXC = /^\s*([A-Z][A-Za-z]*(Error|Exception)): /;
const PY_MOD = /ModuleNotFoundError: No module named '([^']+)'/;
const PY_MISSING = /\b(python3?|python\.exe|py)\b.*\b(ENOENT|not found|is not recognized)\b/i;

export function refFailure(lines = []) {
  const all = lines.map(l => String(l || ''));
  // only the last Python exception counts: an earlier missing module may have been a fallback that worked
  // (rea-video missing, then the built-in reader ran), so the run failed for whatever came last
  const last = [...all].reverse().find(l => PY_EXC.test(l)), mod = last && PY_MOD.exec(last);
  if (mod) return { error: `Studio's Python tools are not installed (no ${mod[1]}), so it could not read this reel. Install them, then press Try again.`, fix: 'python' };
  if (!last && all.some(l => PY_MISSING.test(l))) return { error: "Studio could not find Python, so it could not read this reel. Install Studio's Python tools, then press Try again.", fix: 'python' };
  const keep = all.filter(l => !NOISE(l));
  const e = (last && !NOISE(last) ? last : null) || keep.filter(l => /download failed|error|Error|failed|not found/i.test(l)).pop();
  const msg = (e || keep[keep.length - 1] || 'failed').replace(/^download failed: /, '').replace(/^Error: /, '').trim();
  return { error: msg.slice(0, 300) || 'failed', fix: fixOf(e) };
}
