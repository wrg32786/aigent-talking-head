// Render makes the reel from the video's HyperFrames cut (found while making a real ad, 12-19: Render's reel-v1 left out every
// HyperFrames graphic while the board showed the cut, so a learner downloading it would ship the bare draft). When the agent named
// the video's parts with hyperframes_cut, the board shows that cut (kit/studio/wide-cut.mjs), so Render's reel is that cut: the
// newest render of each part, joined in order, without encoding again. The draft is not rendered.
// In:  a job folder
// Out: plan(jobDir) -> null (no cut: Render as before) | { refuse } | { parts, note }; steps(job, renderSteps) -> the Render's steps;
//      make(jobDir) -> the new jobs/<job>/reel-vN.mp4. CLI: node kit/studio/cut-reel.mjs --name <job>
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as WC from './wide-cut.mjs';

const GAP = 0.05; // seconds between parts that still count as no gap

export function plan(jobDir) {
  const cut = WC.read(jobDir); if (!cut) return null;
  let end = 0;
  for (const p of cut.parts) { if (p.at - end > GAP) return { refuse: `The HyperFrames cut has no part from ${+end.toFixed(2)} to ${p.at} s. Render makes the reel from the cut, so name parts with no gap from 0 s (hyperframes_cut).` }; end = p.end; }
  const missing = cut.parts.filter(p => !p.render).map(p => p.composition), stale = cut.parts.filter(p => p.stale).map(p => p.composition);
  if (missing.length || stale.length) return { refuse: [missing.length && `${missing.join(', ')} ${missing.length > 1 ? 'have' : 'has'} no render`, stale.length && `${stale.join(', ')} changed after ${stale.length > 1 ? 'their' : 'its'} last render`].filter(Boolean).join('; ') + `. The board shows this video's HyperFrames cut and Render makes the reel from it: render ${[...missing, ...stale].join(', ')} with hyperframes_render first.` };
  return { parts: cut.parts, note: `Render makes the reel from this video's HyperFrames cut (${cut.parts.map(p => p.composition).join(', ')}), as the board shows it; the draft is not rendered.` };
}

// the cut's reel, then the judge on it; the draft's own steps (b-roll, the reel, its effects, the plan refix) do not run
export const steps = (job, renderSteps) => [['kit/studio/cut-reel.mjs', ['--name', job]], ...renderSteps.filter(([f]) => f === 'kit/studio/judge.mjs')];

const encoding = f => execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt,sample_rate,channels', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

export function make(jobDir) {
  const p = plan(jobDir); if (!p) throw new Error('This video has no HyperFrames cut.'); if (p.refuse) throw new Error(p.refuse);
  let v = 1; while (existsSync(join(jobDir, `reel-v${v}.mp4`))) v++;
  const out = join(jobDir, `reel-v${v}.mp4`);
  if (p.parts.length === 1) { copyFileSync(p.parts[0].render, out); return out; } // the render itself
  const first = encoding(p.parts[0].render), odd = p.parts.find(x => encoding(x.render) !== first);
  if (odd) throw new Error(`${odd.composition}'s render is not encoded like ${p.parts[0].composition}'s, so the parts cannot be joined without encoding again: render every part with the same settings.`);
  const work = join(jobDir, 'build'), list = join(work, 'cut-reel.txt'); mkdirSync(work, { recursive: true });
  writeFileSync(list, p.parts.map(x => `file '${x.render.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`).join('\n') + '\n');
  try { execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', out], { stdio: ['ignore', 'inherit', 'inherit'] }); }
  catch (e) { rmSync(out, { force: true }); throw e; }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--name'), name = i > 0 ? process.argv[i + 1] : '';
  if (!/^[a-z0-9-]{1,49}$/.test(name || '')) { console.error('usage: node kit/studio/cut-reel.mjs --name <job>'); process.exit(2); }
  const jobDir = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'jobs', name);
  try { const out = make(jobDir), p = plan(jobDir); console.log(`jobs/${name}/${out.split(/[\\/]/).pop()}: the HyperFrames cut (${p.parts.map(x => `${x.composition} from ${x.at} s`).join(', ')})`); }
  catch (e) { console.error(`error: ${e.message}`); process.exit(1); }
}
