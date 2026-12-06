// The strongest colors in somebody's own footage (a sunset, a neon sign), as clean colors a title can have. Skin, grey and dark stay out.
// In: video files
// Out: up to three colors, the strongest first
import { spawnSync } from 'child_process';
const KEEP = new Map(); // one look at each set of files
const toHex = (h, s, l) => { const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }; return `#${f(0)}${f(8)}${f(4)}`; };
export function footageColors(files) {
  const key = files.join('|'); if (KEEP.has(key)) return KEEP.get(key); const bins = new Array(24).fill(0);
  for (const f of files.slice(0, 4)) {
    const p = spawnSync('ffmpeg', ['-v', 'quiet', '-i', f, '-t', '12', '-an', '-vf', 'fps=1/3,scale=36:64', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 24, timeout: 20000 }).stdout || Buffer.alloc(0);
    for (let i = 0; i + 2 < p.length; i += 3) {
      const [r, g, b] = [p[i] / 255, p[i + 1] / 255, p[i + 2] / 255], mx = Math.max(r, g, b), d = mx - Math.min(r, g, b), s = mx ? d / mx : 0; if (mx < 0.3 || s < 0.45) continue;
      const h = 60 * (mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4); if (h > 8 && h < 32 && s < 0.62) continue; // skin
      bins[Math.floor(h / 15) % 24] += s * mx;
    }
  }
  const all = bins.reduce((a, b) => a + b, 0), top = bins.map((v, i) => [v, i]).filter(([v]) => v > all * 0.08 && all > 20).sort((a, b) => b[0] - a[0]).reduce((l, [, i]) => (l.some(j => Math.min(Math.abs(i - j), 24 - Math.abs(i - j)) < 3) ? l : [...l, i]), []).slice(0, 3);
  const out = top.map(i => toHex(i * 15 + 7, 0.9, 0.62)); KEEP.set(key, out); return out;
}
