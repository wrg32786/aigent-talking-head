// Words behind the presenter are cut by the person cut-out, and an effect (a push, a punch, a spotlight) moves the presenter after that cut-out was made: on an ad
// draft the hat was 233 px above its own mask. Here the cut-outs of a build follow the moves the effects made (kit/fx_mask.py), and the render takes them.
// The words were placed for the head before the effect too, so a push hid half a title: they are placed for the head the viewer sees.
// In:  the edit of a build, the moves file effects/fx_runner.py wrote (--moves), the picture before and after the effects, layout.json of the page
// Out: follow(): build/fx/cut-<kind>.mkv and the environment for kit/assemble.cjs; over(): the edit with those files in it (assemble.cjs and
//      kit/cloud/render-chunks.mjs, which read FX_MASKS). Nothing moved, or no cut-out: {} and the edit as it was
//      face(): the face track as the final picture has it, or null when no effect moves the head; zones(): fxzones.js with it, for kit/overlay.html
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const R = require('./rules.cjs'), HF = require('./head-front.cjs');

const filesOf = edit => { const s = R.maskSpec(edit); return { mask: s.file, person: s.person, headMask: edit.headMask || null }; };

function over(edit, env = process.env) {
  if (!env.FX_MASKS) return edit;
  const to = JSON.parse(env.FX_MASKS), m = edit.mask;
  return Object.assign(edit, to, to.mask && m && typeof m === 'object' ? { mask: { ...m, file: to.mask } } : {});
}

const FPS = 24, SEEN = 8; // px: a head that moves less than this needs no other place for its words
const read = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
// track: captions.js faceTrack, { fps, zones: [[x0, y0, x1, y1, crown] or null] } at 1080x1920
function face(track, moves) {
  const mv = typeof moves === 'string' ? read(moves) : moves; if (!track || !Array.isArray(track.zones) || !mv) return null;
  const kx = 1080 / mv.w, ky = 1920 / mv.h; let most = 0;
  const zones = track.zones.map((z, i) => {
    const f = Math.round(i / track.fps * FPS), r = mv.frames[f]; if (!r) return z;
    const s = r[0] === f ? z : track.zones[Math.min(track.zones.length - 1, Math.round(r[0] / FPS * track.fps))]; if (!s) return s;
    const X = x => Math.round(r[1] * x + r[3] * kx), Y = y => Math.round(r[5] * y + r[6] * ky), n = [X(s[0]), Y(s[1]), X(s[2]), Y(s[3]), ...(s.length > 4 ? [s[4] > 0 ? Math.max(1, Y(s[4])) : s[4]] : [])];
    if (z) most = Math.max(most, ...n.map((v, k) => Math.abs(v - z[k]))); return n; });
  return most >= SEEN ? { ...track, zones } : null;
}
// fxzones.js: where the effects need the caption band (kit/placing.cjs fxZones), on the first line alone, and the face after them
const zones = (list, track) => 'window.FXZONES=' + JSON.stringify(list) + ';\n' + (track ? 'window.FXFACE=' + JSON.stringify(track) + ';\n' : '');
// a new cut starts with the face as it is filmed: the effects pass that follows says where it goes
function clear(build) { const f = path.join(build, 'fxzones.js'); try { const s = fs.readFileSync(f, 'utf8'); if (s.includes('window.FXFACE')) fs.writeFileSync(f, s.split('\n')[0] + '\n'); } catch { /* none yet */ } }

// the page puts a word the effect brings the head to under the presenter: the cut-out is made for those moments too
function reach({ build, edit, before, python }) {
  const want = HF.windows(read(path.join(build, 'layout.json')), 1e9), spec = R.maskSpec(edit), file = path.resolve(build, spec.file || 'mask.mkv'); if (!want.length) return edit;
  const have = fs.existsSync(file) ? ((read(file.replace(/\.[^.]+$/, '.json')) || {}).windows || []).map(w => w.window).filter(Boolean) : [];
  if (edit.titles && spec.file && want.every(([a, b]) => have.some(([x, y]) => a >= x - 0.05 && b <= y + 0.05))) return edit;
  const out = path.join(build, 'fx', 'mask-src.mkv'), person = spec.person ? path.join(build, 'fx', 'person-src.mkv') : null, ids = fs.existsSync(path.join(build, 'frame-ids.json')) ? ['--ids', 'frame-ids.json'] : [];
  const win = ['--windows', [...have, ...want].map(w => [...w]).sort((a, b) => a[0] - b[0]).reduce((m, w) => { const l = m[m.length - 1]; if (l && w[0] <= l[1]) l[1] = Math.max(l[1], w[1]); else m.push(w); return m; }, []).map(w => w.map(x => x.toFixed(2)).join('-')).join(',')];
  const run = (tool, ...a) => execFileSync(python, [path.join(__dirname, tool), before, out, ...ids, ...win, ...a], { cwd: build, stdio: 'inherit', env: { ...process.env, PYTHONUTF8: '1' } });
  console.log('> the effects bring your head to more words: the person cut-out is made for those moments too');
  try {
    run('mask.py', ...(spec.model ? ['--model', spec.model] : []), ...(person ? ['--person', person] : []));
    if (edit.maskNear) run('near.py', ...(typeof edit.maskNear === 'number' ? ['--margin', String(edit.maskNear)] : []));
  } catch (e) { // no person model, or it stopped: the render goes on with the cut-out it has, and the word is still drawn
    console.warn(`WARNING: the person cut-out could not be made for the words an effect brings your head to (${String(e.message).split('\n')[0].slice(0, 160)}): they may stand in front of you at ${want.map(([a, b]) => `${a.toFixed(1)} to ${b.toFixed(1)} s`).join(', ')}`);
    return edit.titles ? edit : { ...edit, titles: 'ovlt/%04d.png' };
  }
  return { ...edit, titles: edit.titles || 'ovlt/%04d.png', mask: typeof edit.mask === 'object' && edit.mask ? { ...edit.mask, file: out } : out, ...(person ? { person } : {}) };
}

function follow({ build, edit: own, moves, before, after, python }) {
  const edit = reach({ build, edit: own, before, python }), to = edit === own ? {} : { titles: edit.titles, mask: R.maskSpec(edit).file, ...(edit.person ? { person: edit.person } : {}) };
  const still = { env: edit === own ? {} : { FX_MASKS: JSON.stringify(to) }, moved: 0, off: [] }, dir = path.dirname(moves), pairs = [];
  for (const [k, f] of Object.entries(filesOf(edit))) if (f && fs.existsSync(path.resolve(build, f))) { to[k] = path.join(dir, `cut-${k}.mkv`); pairs.push(`${path.resolve(build, f)}=${to[k]}`); }
  if (!pairs.length) return still;
  let mv; try { mv = JSON.parse(fs.readFileSync(moves, 'utf8')); } catch { throw new Error('the effects pass did not say how it moved you, so words behind you would be cut in the wrong place (effects/fx_runner.py --moves)'); }
  if (!Object.keys(mv.frames).length) return still;
  const said = JSON.parse(execFileSync(python, [path.join(__dirname, 'fx_mask.py'), moves, ...(to.mask ? ['--check', before, after, path.resolve(build, filesOf(edit).mask)] : []), ...pairs], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }).trim().split('\n').pop());
  return { env: { FX_MASKS: JSON.stringify(to) }, moved: said.moved, off: said.off };
}

module.exports = { over, follow, face, zones, clear };
