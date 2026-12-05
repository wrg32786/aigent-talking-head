// motion-match/sheets: the compare contact sheet. One row per moment: the reference, the render and what differs (red),
// with the time, the error and a box round the text being judged. Read every sheet: the numbers say something is off, the
// sheet says what. The layout follows reanimate's sheet.ts (MIT, Copyright (c) 2026 Niaz Morshed; kit/motion-match/LICENSE-reanimate.txt),
// drawn here with no browser: ffmpeg gives the pictures, kit/motion-match/png.mjs draws and writes the PNG. Windows-safe.
//
//   pickFrames(report, { max? })     -> reference frame numbers worth looking at: the edges of every move, the failing ones first
//   buildSheets({ refFile, cloneFile, report, outDir, indexes?, width?, perSheet? })
//        -> [paths of sheet-01.png, sheet-02.png, ...]. report is what compareRegions gave (it knows scale, offset, fps, the boxes)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { probe, grabRgb } from './frames.mjs';
import { raster, fillRect, strokeRect, blit, drawText, encodePng } from './png.mjs';

const RED = [255, 40, 40], GOLD = [255, 200, 60], WHITE = [235, 235, 235], BG = [17, 17, 17];

export function pickFrames(report, { max = 18 } = {}) {
  const bad = [], good = [];
  for (const r of report.regions || []) for (const e of r.events || []) {
    const a = e.ref, mid = Math.round((a.start + a.end) / 2), set = [a.start - 1, a.start, mid, a.end, a.end + 1].filter(i => i >= 0);
    (e.pass ? good : bad).push(...set);
  }
  const out = []; for (const i of [...bad, ...good]) if (!out.includes(i) && out.length < max) out.push(i);
  return out.sort((a, b) => a - b);
}

export function buildSheets({ refFile, cloneFile, report, outDir, indexes, width = 240, perSheet = 6 }) {
  const p = probe(refFile), h = Math.max(2, Math.round(width * p.height / p.width / 2) * 2), fps = report.fps, scale = report.scale || 1, off = report.offset || 0;
  const idx = indexes || pickFrames(report), rows = [], pad = Math.ceil(0.4 * fps), gap = 8, head = 24;
  for (const i of idx) {
    const a = grabRgb(refFile, i / fps, width, h), b = grabRgb(cloneFile, Math.max(0, (i * scale + off) / fps), width, h);
    const live = (report.regions || []).filter(r => !r.skipped && i >= r.f0 - pad && i <= r.f1 + pad), boxes = live.map(r => [r.box[0] * width / 100, r.box[1] * h / 100, r.box[2] * width / 100, r.box[3] * h / 100]);
    const A = { w: width, h, data: a }, B = { w: width, h, data: b }, D = raster(width, h);
    let diff = 0; const area = boxes.length ? boxes[0] : [0, 0, width, h];
    for (let y = 0; y < h; y++) for (let x = 0; x < width; x++) {
      const k = (y * width + x) * 3, d = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])), dim = 16 + Math.round((a[k] + a[k + 1] + a[k + 2]) / 4);
      D.data.set(d > 40 ? RED : [dim, dim, dim], k);
      if (d > 40 && x >= area[0] && x < area[0] + area[2] && y >= area[1] && y < area[1] + area[3]) diff++;
    }
    for (const q of boxes) for (const T of [A, B]) strokeRect(T, Math.floor(q[0]), Math.floor(q[1]), Math.ceil(q[2]), Math.ceil(q[3]), GOLD);
    const ev = live.flatMap(r => (r.events || []).filter(e => [e.ref.start, e.ref.end].some(s => Math.abs(s - i) <= 1)).map(e => ({ r, e }))).find(x => x.e.errorS);
    const err = ev ? `  ${ev.e.kind === 'in' ? 'IN' : 'OUT'} ${ev.e.errorS.start >= 0 ? '+' : ''}${ev.e.errorS.start}S ${ev.e.pass ? 'OK' : 'OFF'}` : '';
    rows.push({ A, B, D, bad: !!ev && !ev.e.pass, label: `#${i}  ${(i / fps).toFixed(2)}S  BOX DIFF ${(100 * diff / Math.max(1, area[2] * area[3])).toFixed(1)}%${err}` });
  }
  mkdirSync(outDir, { recursive: true }); const paths = [];
  for (let s = 0; s * perSheet < rows.length; s++) {
    const chunk = rows.slice(s * perSheet, (s + 1) * perSheet), W = 3 * width + 4 * gap, rowH = 18 + h + gap, img = raster(W, head + chunk.length * rowH + gap, BG);
    ['REFERENCE', 'RENDER', 'DIFF'].forEach((t, c) => drawText(img, gap + c * (width + gap) + 2, 5, t, GOLD, 2));
    chunk.forEach((r, k) => {
      const y = head + k * rowH + 4; drawText(img, gap, y, r.label, r.bad ? RED : WHITE, 2);
      [r.A, r.B, r.D].forEach((T, c) => blit(img, T, gap + c * (width + gap), y + 17));
      if (r.bad) fillRect(img, 0, y, 3, h + 17, RED);
    });
    const f = join(outDir, `sheet-${String(s + 1).padStart(2, '0')}.png`); writeFileSync(f, encodePng(img)); paths.push(f);
  }
  return paths;
}
