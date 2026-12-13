// The member path checked on a machine that never had Studio (.github/workflows/clean-install.yml). After install/install.sh
// or install/install.ps1 has run there, this renders a spoken clip with `npm run reel` as a member would, reads the reel's
// colour tags, length and sound, and starts Studio from the launcher the installer made.
// Run: node install/verify-install.mjs <the install folder>   (macOS or Windows: the system voice reads the clip)
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const DIR = process.argv[2];
assert.ok(DIR && existsSync(join(DIR, 'package.json')), 'usage: node install/verify-install.mjs <the install folder>');
const WIN = process.platform === 'win32', env = { ...process.env, PYTHON: join(DIR, '.venv', WIN ? 'Scripts\\python.exe' : 'bin/python') };
const probe = (f, what) => execFileSync('ffprobe', ['-v', 'error', ...what, '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();
const step = m => console.log(`\n==> ${m}`);
// run a command in the install folder, its output shown as it comes and kept
const run = (cmd, args, ms) => new Promise((ok, bad) => {
  const p = spawn(cmd, args, { cwd: DIR, env, shell: WIN }); let out = '';
  const t = setTimeout(() => { p.kill(); bad(new Error(`${cmd} ${args.join(' ')} took over ${ms / 60e3} min`)); }, ms);
  p.stdout.on('data', d => { out += d; process.stdout.write(d); }); p.stderr.on('data', d => process.stderr.write(d));
  p.on('close', c => { clearTimeout(t); c === 0 ? ok(out) : bad(new Error(`${cmd} ${args.join(' ')} exited ${c}`)); });
});

// 1. a spoken take, as from a phone: the system voice over a moving test picture, 1080 x 1920, tagged BT.709
step('A spoken take in inbox/');
const SAY = 'Here are three quick tips for better videos. First, keep your hook short. Second, cut every pause. Third, end with one clear ask.';
const tmp = mkdtempSync(join(tmpdir(), 'clean-install-')), voice = join(tmp, WIN ? 'voice.wav' : 'voice.aiff'), clip = join(DIR, 'inbox', 'take.mp4');
mkdirSync(join(DIR, 'inbox'), { recursive: true });
if (WIN) execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${voice}'); $s.Speak('${SAY}'); $s.Dispose()`], { stdio: 'inherit' });
else execFileSync('say', ['-o', voice, SAY], { stdio: 'inherit' });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=1080x1920:r=30', '-i', voice, '-shortest', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
  '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:a', 'aac', clip], { stdio: 'inherit' });
const took = +probe(clip, ['-show_entries', 'format=duration']);
assert.ok(took > 4, `the take is ${took} s`);
console.log(`    ok: inbox/take.mp4, ${took.toFixed(2)} s`);

// 2. the one-command reel: transcribe (Whisper small.en), cut, captions, render
step('npm run reel -- inbox/take.mp4 --name clean-install');
const log = await run('npm', ['run', 'reel', '--', 'inbox/take.mp4', '--name', 'clean-install'], 45 * 60e3);
const reel = (/\nReel: (.+?\.mp4)/.exec(log) || [])[1];
assert.ok(reel && existsSync(reel.trim()), 'the reel run names no reel file that exists: ' + reel);
const file = reel.trim(), len = +probe(file, ['-show_entries', 'format=duration']);
// kit/legibility.py's frame read crashed on both runners with its ffmpeg error hidden (row 31942253): show that error here
if (/legibility\.py/.test(log) || /Traceback/.test(log)) { const r = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', 'fps=24:start_time=0,select=not(mod(n\\,3)),scale=1080:1920', '-vsync', 'vfr', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { env, maxBuffer: 1 << 30 }); console.log(`    legibility's frame read: exit ${r.status} ${r.error || ''} stderr: ${String(r.stderr || '').slice(0, 800)}`); }
const tags = probe(file, ['-select_streams', 'v:0', '-show_entries', 'stream=color_range,color_space,color_primaries,color_transfer']);
const size = probe(file, ['-select_streams', 'v:0', '-show_entries', 'stream=width,height']), sound = probe(file, ['-select_streams', 'a:0', '-show_entries', 'stream=codec_name']);
console.log(`    reel ${file}: ${len.toFixed(2)} s, ${size}, tags ${tags}, sound ${sound || 'none'}`);
assert.equal(tags, 'tv,bt709,bt709,bt709', 'the reel is tagged tv / BT.709');
assert.equal(size, '1080,1920', 'the reel is 1080 x 1920');
assert.ok(sound, 'the reel has sound');
assert.ok(len > 2 && len <= took + 1, `the reel is ${len.toFixed(2)} s from a ${took.toFixed(2)} s take`);

// 3. Studio from the launcher the installer made, as the desktop shortcut starts it
step('Studio from the launcher');
const launcher = join(DIR, WIN ? 'studio.bat' : 'studio.sh');
assert.ok(existsSync(launcher), 'no launcher at ' + launcher);
const srv = spawn(launcher, ['--port', '0', '--no-open'], { cwd: DIR, env, shell: WIN });
try {
  const url = await new Promise((ok, bad) => {
    let o = ''; const t = setTimeout(() => bad(new Error('Studio did not start in 2 min:\n' + o)), 120e3);
    srv.stdout.on('data', d => { o += d; const m = /Studio: (http:\/\/127\.0\.0\.1:\d+)/.exec(o); if (m) { clearTimeout(t); ok(m[1]); } });
    srv.stderr.on('data', d => { o += d; });
    srv.on('close', c => { clearTimeout(t); bad(new Error(`Studio exited ${c}:\n${o}`)); });
  });
  const page = await fetch(url), state = await fetch(url + '/api/state');
  assert.equal(page.status, 200, 'the Studio page answers');
  assert.equal(state.status, 200, 'the Studio state answers');
  assert.equal(typeof (await state.json()), 'object');
  console.log(`    ok: ${url} page 200, /api/state 200`);
} finally {
  if (WIN) { try { execFileSync('taskkill', ['/pid', String(srv.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {} } else srv.kill();
}
console.log('\nCLEAN INSTALL PASS');
