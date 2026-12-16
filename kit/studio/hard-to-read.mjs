// The title words of a draft that nobody can read against what is behind them, for the look at a draft (render-review.mjs reviewDraft).
// In:  the build folder of a draft and its storyboard previews (board-preview.mjs saved): the stills, the words on them (shown.json) and the picture without words
// Out: [{ at, end, card, check: 'hard to read', what }], one for each title. [] when something it needs is not there: the look goes on without it
import { existsSync, readFileSync } from 'fs';
import { spawnSync } from 'child_process';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { PY } from '../logo-fetch.mjs';

const SCRIPT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'word_contrast.py');
// under 2 to 1 a word of this height or less was lost (red on a red painting, 87 to 107 px); at the same contrast one of 137 px and more could still be read.
// 400 title words of four real ads: nothing is flagged
export const HARD = { ratio: 2, px: 130 };
export function hardOf(rows, shots = []) {
  const by = new Map(); for (const r of rows) if (r.ratio < HARD.ratio && r.px < HARD.px) by.set(r.at, [...(by.get(r.at) || []), r]);
  return [...by.values()].map(l => ({ at: l[0].t, end: l[0].t, card: (shots.find(s => s.t === l[0].t) || {}).n, check: 'hard to read', what: `"${l.map(r => r.w).join(' ')}" is hard to read: its colour is too close to the picture behind it (${Math.min(...l.map(r => r.ratio)).toFixed(1)} to 1, and it is only ${Math.min(...l.map(r => r.px))} px tall). Give it a much lighter or darker colour, or a place where the picture is calm, or make it ${HARD.px} px or more` }));
}
// a still in the middle of a transition is no picture to judge a word on, nor one where its title is hidden: that has a finding of its own
export function hardToRead(build, P) {
  const shown = join(build, 'storyboard', 'shown.json'), picture = P && P.picture && join(build, 'quick', 'keep', P.picture); if (!picture || !existsSync(picture) || !existsSync(shown)) return [];
  const S = JSON.parse(readFileSync(shown, 'utf8')), r = spawnSync(PY, [SCRIPT], { input: JSON.stringify({ picture, fps: S.fps, shots: P.shots.filter(s => !s.transition).map(({ t, file, shows }) => ({ t, file, hidden: ((shows || {}).texts || []).filter(x => x.hidden).map(x => x.start) })), words: (S.words || []).filter(w => w.kind === 'title') }), encoding: 'utf8', maxBuffer: 1 << 26, timeout: 90000, env: { ...process.env, PYTHONUTF8: '1' } });
  try { return hardOf(JSON.parse(r.stdout), P.shots); } catch { console.warn(`the contrast of the words was not measured: ${String(r.stderr || (r.error && r.error.message) || '').trim().split('\n').pop()}`); return []; }
}
