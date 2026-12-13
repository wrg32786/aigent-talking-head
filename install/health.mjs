// The install check the installers run last (install/install.sh, install/install.ps1): a few seconds, not the developer suite
// (npm run check stays in CI). It checks what a member's first video needs and says plainly what to fix:
//   the Python packages import, ffmpeg and ffprobe start with the drawtext filter (Studio's own ffmpeg on a Mac, kit/tools.cjs),
//   a 3 s test reel renders with sound, 1080 x 1920 and the tv / BT.709 tags, and Studio starts and answers.
// Run: node install/health.mjs [the install folder]   (exit 0 and HEALTH PASS, or exit 1 with HEALTH FAIL and a fix per line)
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const DIR = resolve(process.argv[2] || process.cwd()), WIN = process.platform === 'win32';
createRequire(import.meta.url)(join(DIR, 'kit', 'tools.cjs'));
const { ffmpegState, ffmpegFixFor } = await import(pathToFileURL(join(DIR, 'kit', 'setup.mjs')).href);
const PY = process.env.PYTHON || join(DIR, '.venv', WIN ? 'Scripts\\python.exe' : 'bin/python');
const results = [], check = async (what, fn) => { try { const fix = await fn(); results.push([what, fix || null]); } catch (e) { results.push([what, String(e.message || e).split('\n').filter(Boolean).slice(-2).join(' ')]); } };
const probe = (f, what) => execFileSync('ffprobe', ['-v', 'error', ...what, '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

await check('Python packages (faster-whisper, PyAV, librosa, Pillow, OpenCV)', () => {
  if (!existsSync(PY)) return `no Python at ${PY}: run the installer again`;
  const r = spawnSync(PY, ['-c', 'import faster_whisper, av, librosa, PIL, cv2'], { encoding: 'utf8' });
  return r.status === 0 ? null : `${(r.stderr || '').trim().split('\n').pop()}: run the installer again (it installs requirements.txt into .venv)`;
});
await check('ffmpeg and ffprobe, with the drawtext filter', () => { const s = ffmpegState(true); return s === 'ready' ? null : ffmpegFixFor(s); });
await check('a 3 s test reel (1080 x 1920, sound, tv / BT.709 tags)', () => {
  const b = mkdtempSync(join(tmpdir(), 'studio-health-'));
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=24:d=3', '-f', 'lavfi', '-i', 'sine=f=330:d=3', '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', join(b, 'clip.mp4')]);
    writeFileSync(join(b, 'cut.json'), JSON.stringify({ segs: [{ file: 'clip.mp4', in: 0, out: 3 }], tail: 0, punch: false, beatSync: false }));
    execFileSync(process.execPath, [join(DIR, 'kit', 'assemble.cjs'), 'reel.mp4'], { cwd: b, env: { ...process.env, STUDIO_CLOUD: 'off', NOBED: '1', NOSFX: '1' }, stdio: 'pipe' });
    const f = join(b, 'reel.mp4'), len = +probe(f, ['-show_entries', 'format=duration']), size = probe(f, ['-select_streams', 'v:0', '-show_entries', 'stream=width,height']);
    const tags = probe(f, ['-select_streams', 'v:0', '-show_entries', 'stream=color_range,color_space,color_primaries,color_transfer']), sound = probe(f, ['-select_streams', 'a:0', '-show_entries', 'stream=codec_type']);
    const bad = [size !== '1080,1920' && `size ${size}`, !(len > 2.5 && len < 3.6) && `${len.toFixed(2)} s`, sound !== 'audio' && 'no sound', tags !== 'tv,bt709,bt709,bt709' && `tags ${tags}`].filter(Boolean);
    return bad.length ? `the test reel came out wrong (${bad.join(', ')}): send this line to your agent or the kit's issues` : null;
  } finally { rmSync(b, { recursive: true, force: true }); }
});
await check('Studio starts and answers', async () => {
  const state = mkdtempSync(join(tmpdir(), 'studio-health-state-')); mkdirSync(state, { recursive: true });
  const srv = spawn(process.execPath, [join(DIR, 'kit', 'studio', 'server.mjs'), '--port', '0', '--no-open'], { cwd: DIR, env: { ...process.env, STUDIO_DIR: state, CI: '1' } });
  try {
    const url = await new Promise((ok, bad) => {
      let o = ''; const t = setTimeout(() => bad(new Error('Studio did not start in 60 s: ' + o.slice(-300))), 60e3);
      const on = d => { o += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(o); if (m) { clearTimeout(t); ok(m[1]); } };
      srv.stdout.on('data', on); srv.stderr.on('data', d => { o += d; }); srv.on('close', c => { clearTimeout(t); bad(new Error(`Studio stopped (${c}): ${o.slice(-300)}`)); });
    });
    const r = await fetch(url + '/api/state');
    return r.status === 200 ? null : `Studio answered ${r.status}: send this line to your agent or the kit's issues`;
  } finally { srv.kill(); rmSync(state, { recursive: true, force: true }); }
});

for (const [what, fix] of results) console.log(`  ${fix ? 'FIX ' : 'ok  '} ${what}${fix ? `\n       ${fix}` : ''}`);
const failed = results.filter(r => r[1]).length;
console.log(failed ? `\nHEALTH FAIL: ${failed} of ${results.length} need a fix (above).` : `\nHEALTH PASS: ${results.length} of ${results.length}.`);
process.exit(failed ? 1 : 0);
