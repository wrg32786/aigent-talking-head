// Optional sharded test runner: the test files of tests/ spread over Modal CPU containers (4 cores each), so a full
// run takes minutes instead of the half hour npm run check spends on them one after another. It does not replace
// npm run check (that also lints the examples and the contract); it is for fast laps while building.
//   STUDIO_CLOUD=modal node kit/cloud/shards.mjs [--shards 12] [--only <regex>] [--retry-local] [--dry]
// The containers have Node 22, ffmpeg, numpy and OpenCV, and no Chrome, effects venv or Whisper: a test that needs
// those fails there, so --retry-local runs every cloud failure again on this machine before calling it a failure.
// Shards are balanced by the last run's times (~/.cache/aigent-studio/shard-times.json), longest first.
// In:  the repo (git ls-files, tracked and new files, no ignored ones), the flags above, STUDIO_CLOUD=modal
// Out: one line per failing test with the tail of its output, a summary, exit 0 when everything passed; exit 2 when
//      the cloud is off or not set up (then run npm run check)
import { execFileSync, spawnSync } from 'child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(dirname(HERE));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const N = Math.max(1, +arg('--shards', 12)), ONLY = arg('--only', null), RETRY = process.argv.includes('--retry-local'), DRY = process.argv.includes('--dry');
const TIMES = join(homedir(), '.cache', 'aigent-studio', 'shard-times.json');
const PY = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');

export function testFiles(root = ROOT, only = null) {
  const re = only ? new RegExp(only) : null;
  return readdirSync(join(root, 'tests')).filter(f => /\.test\.(mjs|cjs)$/.test(f)).map(f => 'tests/' + f).filter(f => !re || re.test(f)).sort();
}

// longest first into the emptiest shard (LPT); a file never timed counts as 20 s
export function balance(files, n, times = {}) {
  const bins = Array.from({ length: Math.min(n, files.length) }, () => ({ s: 0, files: [] }));
  for (const f of [...files].sort((a, b) => (times[b] ?? 20) - (times[a] ?? 20))) { const b = bins.reduce((m, x) => (x.s < m.s ? x : m)); b.files.push(f); b.s += times[f] ?? 20; }
  return bins.map(b => b.files);
}

async function main() {
  const files = testFiles(ROOT, ONLY);
  let times = {}; try { times = JSON.parse(readFileSync(TIMES, 'utf8')); } catch { /* first run */ }
  const groups = balance(files, N, times);
  console.log(`${files.length} test files in ${groups.length} shards`);
  if (DRY) { groups.forEach((g, i) => console.log(`shard ${i + 1}: ${g.length} files, about ${Math.round(g.reduce((s, f) => s + (times[f] ?? 20), 0))} s`)); return 0; }
  const job = mkdtempSync(join(tmpdir(), 'studio-shards-'));
  try {
    const list = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: ROOT }).toString().split('\0').filter(f => f && existsSync(join(ROOT, f)) && !lstatSync(join(ROOT, f)).isSymbolicLink()); // a link points at this machine (effects/.venv)
    writeFileSync(join(job, 'files.txt'), list.join('\n'));
    execFileSync('tar', ['-czf', 'repo.tar.gz', '-C', ROOT, '-T', 'files.txt'], { cwd: job }); // relative: Git's GNU tar reads C:\ as a remote host
    writeFileSync(join(job, 'job.json'), JSON.stringify({ repo: 'repo.tar.gz', groups }));
    const t0 = Date.now();
    const r = spawnSync(PY, [join(HERE, 'providers.py'), 'shards', job], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
    const head = JSON.parse((r.stdout || '{}').trim().split('\n').pop() || '{}');
    if (!head.ok) { console.error(`cloud shards did not run: ${head.error || 'unknown error'}. Run npm run check here instead.`); return 2; }
    const res = JSON.parse(readFileSync(join(job, 'result.json'), 'utf8')).results;
    for (const [f, , s] of res) times[f] = s;
    mkdirSync(dirname(TIMES), { recursive: true }); writeFileSync(TIMES, JSON.stringify(times, null, 1));
    let failed = res.filter(x => !x[1]);
    const cloudFailed = failed.length;
    if (RETRY && failed.length) {
      console.log(`${failed.length} failed in the cloud; running them again here`);
      failed = failed.filter(([f]) => spawnSync(process.execPath, [join(ROOT, f)], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, CI: '1', STUDIO_CLOUD: 'off' } }).status !== 0);
    }
    for (const [f, , s, tail] of failed) console.log(`FAIL ${f} (${s} s)\n${String(tail).split('\n').slice(-12).join('\n')}`);
    const busy = res.reduce((s, x) => s + x[2], 0);
    console.log(`${res.length - cloudFailed} passed in the cloud, ${cloudFailed} failed there${RETRY ? `, ${failed.length} still failing after the local retry` : ''}; ${((Date.now() - t0) / 1000).toFixed(0)} s wall, ${busy.toFixed(0)} s of test time`);
    console.log(failed.length ? 'SHARDS FAIL' : 'SHARDS PASS');
    return failed.length ? 1 : 0;
  } finally { rmSync(job, { recursive: true, force: true }); }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().then(c => process.exit(c));
