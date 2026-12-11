// The default path end to end (v2.0): a new video with every default, drafted by the real engine with no keys, no
// agent and no network. The arguments are the ones Studio sends for an untouched new video (core.mjs compose).
// - nothing is chosen: the Look is the Cinematic we picked and the B-roll brain is on, so the one decision is Review
// - the draft has the brain's plan: shots of 3 or more kinds, punch-ins, and every brain row of the plan check green
// - no word is cut: the cut plays the whole take
// Needs ffmpeg. Run: node tests/default-path.e2e.mjs   (npm run smoke runs it)
import assert from 'assert';
import { execFileSync } from 'child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url))), TMP = mkdtempSync(join(tmpdir(), 'default-path-'));
// The untouched Cinematic look and automatic B-roll plan are gated defaults.
process.env.STUDIO_MODE = 'gated';
process.env.STUDIO_DIR = join(TMP, 'state'); mkdirSync(process.env.STUDIO_DIR); delete process.env.STUDIO_BRAIN;
const C = await import('../kit/studio/core.mjs'), { autoRun } = await import('../kit/plan-check.mjs');
let n = 0; const ok = async (m, f) => { await f(); n++; console.log('ok ' + m); };

try {
  // one take with the words of the explainer fixture (written by us, no real footage)
  const fx = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'brain', 'educational.json'), 'utf8')), dur = +(fx.words[fx.words.length - 1][1] + 0.3).toFixed(2);
  const clips = join(TMP, 'clips'), jobs = join(TMP, 'jobs'), build = join(jobs, 'defaults', 'build'); mkdirSync(clips);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `testsrc2=size=540x960:rate=24:duration=${dur}`, '-f', 'lavfi', '-i', `sine=frequency=300:duration=${dur}:sample_rate=48000`, '-shortest', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac', join(clips, 'clip-001.mp4')]);
  writeFileSync(join(clips, 'clips.json'), JSON.stringify({ src: 'synthetic', clips: [{ id: 'clip-001', file: 'clips/clip-001.mp4', dur, status: 'keep', text: fx.words.map(w => w[2]).join(' '), words: fx.words }] }));
  const s = C.defaultState(), comp = C.compose(s);

  await ok('a new video needs no choice: our Cinematic and the brain are in what Studio sends', () => {
    assert.deepStrictEqual(comp.errs, []); assert.strictEqual(s.lookAuto, true); assert.deepStrictEqual(s.picks, {});
    assert.strictEqual(comp.args[comp.args.indexOf('--pack') + 1], 'cinematic'); assert.ok(comp.args.includes('--brain'));
  });
  execFileSync(process.execPath, [join(ROOT, 'kit', 'reel.cjs'), '--clips', clips, '--jobs', jobs, '--name', 'defaults', ...comp.args, '--no-mask', '--draft'], { cwd: TMP, stdio: 'pipe' });
  const plan = JSON.parse(readFileSync(join(build, 'plan.json'), 'utf8')), cut = JSON.parse(readFileSync(join(build, 'cut.json'), 'utf8'));

  await ok('the draft carries the brain plan: 5 or more shots per 30 s of 3 or more kinds, punch-ins', () => {
    const st = plan.brain.stats; assert.strictEqual(plan.mode, 'brain');
    assert.ok(st.shots * 30 / dur >= 5 && st.kinds >= 3 && st.punches >= 3, JSON.stringify(st));
  });
  await ok('every brain row of the plan check is green', () => {
    const rows = (autoRun(build) || {}).checks || []; // what Studio runs at the end of every draft
    const brain = rows.filter(r => /^brain-/.test(r.id)); assert.ok(brain.length >= 5, JSON.stringify(rows.map(r => r.id)));
    assert.deepStrictEqual(brain.filter(r => !r.ok).map(r => `${r.id}: ${r.note || r.measured}`), []);
  });
  await ok('no word is cut: the cut plays the whole take, and every added cut is picture only', () => {
    const span = cut.segs.reduce((a, x) => a + x.out - x.in, 0); assert.ok(Math.abs(span - dur) < 0.05, `${span} of ${dur}`);
    cut.segs.forEach((x, i) => { if (i) assert.ok(Math.abs(x.in - cut.segs[i - 1].out) < 1e-6, 'segments join with nothing left out'); });
  });
  console.log(`default-path: ${n} ok`);
} finally { rmSync(TMP, { recursive: true, force: true, maxRetries: 5 }); }
