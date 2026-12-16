// Words behind the presenter are cut by the person cut-out, and an effect (a push, a punch, a spotlight) moves the presenter after that cut-out was made: on an ad
// draft the hat was 233 px above its own mask. Here the cut-outs of a build follow the moves the effects made (kit/fx_mask.py), and the render takes them.
// In:  the edit of a build, the moves file effects/fx_runner.py wrote (--moves), the picture before and after the effects
// Out: follow(): build/fx/cut-<kind>.mkv and the environment for kit/assemble.cjs; over(): the edit with those files in it (assemble.cjs and
//      kit/cloud/render-chunks.mjs, which read FX_MASKS). Nothing moved, or no cut-out: {} and the edit as it was
const fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const R = require('./rules.cjs');

const filesOf = edit => { const s = R.maskSpec(edit); return { mask: s.file, person: s.person, headMask: edit.headMask || null }; };

function over(edit, env = process.env) {
  if (!env.FX_MASKS) return edit;
  const to = JSON.parse(env.FX_MASKS), m = edit.mask;
  return Object.assign(edit, to, to.mask && m && typeof m === 'object' ? { mask: { ...m, file: to.mask } } : {});
}

function follow({ build, edit, moves, before, after, python }) {
  const still = { env: {}, moved: 0, off: [] }, dir = path.dirname(moves), to = {}, pairs = [];
  for (const [k, f] of Object.entries(filesOf(edit))) if (f && fs.existsSync(path.resolve(build, f))) { to[k] = path.join(dir, `cut-${k}.mkv`); pairs.push(`${path.resolve(build, f)}=${to[k]}`); }
  if (!pairs.length) return still;
  let mv; try { mv = JSON.parse(fs.readFileSync(moves, 'utf8')); } catch { throw new Error('the effects pass did not say how it moved you, so words behind you would be cut in the wrong place (effects/fx_runner.py --moves)'); }
  if (!Object.keys(mv.frames).length) return still;
  const said = JSON.parse(execFileSync(python, [path.join(__dirname, 'fx_mask.py'), moves, ...(to.mask ? ['--check', before, after, path.resolve(build, filesOf(edit).mask)] : []), ...pairs], { encoding: 'utf8', env: { ...process.env, PYTHONUTF8: '1' }, stdio: ['ignore', 'pipe', 'inherit'] }).trim().split('\n').pop());
  return { env: { FX_MASKS: JSON.stringify(to) }, moved: said.moved, off: said.off };
}

module.exports = { over, follow };
