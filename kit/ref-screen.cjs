// What a reference has on screen (screen.json, kit/scene_look.py) for the steps that copy it: how its captions look and
// break, and how it frames the speaker in split shots. A teardown writes it; for one made before that, it is read once here.
'use strict';
const fs = require('fs'), path = require('path');
const { spawnSync, execFile } = require('child_process');
const ROOT = path.resolve(__dirname, '..');
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const bank = slug => path.join(path.resolve(process.env.STUDIO_DIR || path.join(ROOT, 'jobs', '.studio')), 'teardowns', String(slug));

// the scene_look.py run a banked teardown still needs, or null
function missing(dir) {
  const meta = readJson(path.join(dir, 'meta.json')); let md = ''; try { md = fs.readFileSync(path.join(dir, 'Reel.md'), 'utf8'); } catch {}
  const video = meta && meta.video && path.resolve(ROOT, meta.video), shots = [...md.matchAll(/^#\d+ ([\d.]+)-([\d.]+) \| story /gm)].map(m => ({ start: +m[1], end: +m[2] }));
  if (fs.existsSync(path.join(dir, 'screen.json')) || !video || !fs.existsSync(video) || !shots.length) return null;
  const f = path.join(dir, '.shots.json'); fs.writeFileSync(f, JSON.stringify(shots));
  return [path.join(__dirname, 'scene_look.py'), 'shots', video, '--shots', f, '--out', path.join(dir, 'screen.json')];
}
const done = dir => { fs.rmSync(path.join(dir, '.shots.json'), { force: true }); return readJson(path.join(dir, 'screen.json')); };
function ofBank(slug, python) { const d = bank(slug), a = missing(d); if (a) spawnSync(python, a, { stdio: ['ignore', 'ignore', 'inherit'], timeout: 600000 }); return done(d); }
// the same without a wait, for the MCP server: what is there now, else why not yet (it is read in the background, and one
// that failed is not tried again until the server restarts)
const runs = new Map();
function ofBankNow(slug, python) {
  const d = bank(slug), screen = readJson(path.join(d, 'screen.json')); if (screen) return { screen };
  const a = !runs.has(slug) && missing(d);
  if (a) {
    runs.set(slug, 'pending: the pictures are being read, call again in a minute or two');
    execFile(python, a, { timeout: 600000 }, (err, out, stderr) => { if (!done(d)) runs.set(slug, 'failed: ' + (err && err.killed ? 'took too long' : String(stderr || err || 'nothing was read').trim().split('\n').pop().slice(0, 200))); });
  }
  return { screen: null, why: runs.get(slug) };
}

// the speaker's framing from t0 to t1 of the reference: the split shot that covers most of it, else the usual one; null without any
function speakerAt(screen, t0, t1) {
  const sp = ((screen && screen.shots) || []).filter(s => s.speaker); if (!sp.length) return null;
  const over = s => Math.min(s.end, t1) - Math.max(s.start, t0), best = sp.reduce((a, b) => (over(b) > over(a) ? b : a));
  const mid = k => { const v = sp.map(s => s.speaker[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  return over(best) > 0 ? best.speaker : { seam: mid('seam'), h: mid('h'), eye: mid('eye'), cx: mid('cx') };
}
module.exports = { ofBank, ofBankNow, speakerAt, readJson };
