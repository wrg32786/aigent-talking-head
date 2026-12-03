// 3D for motion tracks: Blender run headless (no display, no GPU) renders a PNG sequence with a clear background
// into the track's frames/<name>/, and a scene shows it as a layer: layers: [{ kind: "frames", name, x, y, w, h, at }].
// Blender: BLENDER_PATH, else ~/apps/blender-*/blender, else blender on PATH. Cycles on the CPU, low samples: about
// 1 to 2 s a frame at 640 x 320 on 8 threads, so keep 3D moments short (a stamp, a logo sting: 0.5 to 2 s).
// Kinds: stamp (a word as a thick 3D stamp that flies in and slams flat) and spin (a word turning a full circle).
// (Interactive 3D with Blender MCP needs Blender open with its add-on; see docs in skills/aigent-studio/CHAT-FIRST.md.)
import { spawnSync } from 'child_process';
import { existsSync, readdirSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join, dirname } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const E = createRequire(import.meta.url)('./engine.cjs');
const HERE = dirname(fileURLToPath(import.meta.url));

export function findBlender(env = process.env) {
  if (env.BLENDER_PATH) return existsSync(env.BLENDER_PATH) ? env.BLENDER_PATH : null;
  const apps = join(homedir(), 'apps');
  try { const d = readdirSync(apps).filter(n => /^blender-\d/.test(n)).sort().reverse(); for (const n of d) { const p = join(apps, n, 'blender'); if (existsSync(p)) return p; } } catch {}
  const w = spawnSync('which', ['blender']); const p = String(w.stdout || '').trim();
  return p && existsSync(p) ? p : null;
}
export const KINDS3D = ['stamp', 'spin'];
export function render3d(track, name, { kind = 'stamp', text = 'ILLEGAL', color = '#ee3a3f', seconds = 1.2, fps = null, w = 640, h = 320, samples = 16, font = 'Anton-Regular.ttf' } = {}) {
  const bl = findBlender(); if (!bl) throw Object.assign(new Error('Blender is not installed (set BLENDER_PATH, or put it in ~/apps/blender-<version>/)'), { code: 501 });
  if (!E.okId(name)) throw new Error('name: lower case letters, digits and dashes');
  if (!KINDS3D.includes(kind)) throw new Error('kind: ' + KINDS3D.join(' or '));
  const t = typeof track === 'string' ? E.load(track) : track; if (!t) throw new Error('no such track');
  const out = join(E.trackDir(t.name), 'frames', name); rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const F = fps || t.fps || 30, secs = Math.max(0.2, Math.min(4, +seconds));
  const args = { kind, text: String(text).slice(0, 24), color, seconds: secs, fps: F, w: Math.min(1080, w), h: Math.min(960, h), samples: Math.max(4, Math.min(64, samples)), out, font: join(E.KIT, 'fonts', font) };
  const t0 = Date.now();
  const r = spawnSync(bl, ['-b', '--factory-startup', '--python', join(HERE, 'blender', 'scene3d.py'), '--', JSON.stringify(args)], { encoding: 'utf8', maxBuffer: 1 << 26, timeout: 15 * 60 * 1000 });
  const count = readdirSync(out).filter(f => /^\d{4}\.png$/.test(f)).length;
  if (r.status !== 0 || !count) throw new Error('blender: ' + String(r.stderr || r.stdout).slice(-600));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ ...args, count, by: 'blender', seconds: secs }, null, 1));
  return { name, dir: out, count, fps: F, w: args.w, h: args.h, seconds: +((Date.now() - t0) / 1000).toFixed(1), layer: { kind: 'frames', name, count, fps: F, w: args.w, h: args.h, x: Math.round((1080 - args.w) / 2), y: Math.round((960 - args.h) / 2), at: 0 } };
}
