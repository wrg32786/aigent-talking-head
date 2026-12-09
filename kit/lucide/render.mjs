// Draw Lucide icons to PNG files and to a labelled contact sheet, with headless Chrome on this computer (light work, no GPU or cloud).
// In:  icon names or SVG text with drawing options { size, color, strokeWidth, fill, padding }, and where to write
// Out: transparent PNG files, or one sheet picture the AI can look at to compare candidates side by side
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';
import { findChrome } from '../chrome.mjs';

const L = createRequire(import.meta.url)('./index.cjs');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

async function withPage(viewport, work) {
  const browser = await chromium.launch({ executablePath: findChrome(), args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] });
  try {
    const context = await browser.newContext({ viewport, javaScriptEnabled: false });
    await context.route('**/*', route => route.request().url().startsWith('data:') || route.request().url() === 'about:blank' ? route.continue() : route.abort());
    return await work(await context.newPage());
  } finally { await browser.close(); }
}

// padding is the share of the picture left clear on each side, 0 to 0.4
function inside(options) {
  const size = options.size ?? 256, pad = options.padding ?? 0;
  if (!(pad >= 0 && pad <= 0.4)) throw new Error('padding must be a number from 0 to 0.4');
  return { size, drawn: Math.round(size * (1 - 2 * pad)) };
}

// each job { name, file, ...options } becomes a transparent square PNG; returns the jobs with their sizes
export async function renderPngs(jobs) {
  const sized = jobs.map(job => ({ ...job, ...inside(job) }));
  const markup = sized.map(job => L.svg(job.name, { ...job, size: job.drawn }));
  const biggest = Math.max(1, ...sized.map(job => job.size));
  return withPage({ width: biggest, height: biggest }, async page => {
    const written = [];
    for (const [i, job] of sized.entries()) {
      await page.setViewportSize({ width: job.size, height: job.size });
      await page.setContent('<body style="margin:0;background:transparent;display:grid;place-items:center;width:' + job.size + 'px;height:' + job.size + 'px">' + markup[i] + '</body>');
      mkdirSync(dirname(job.file), { recursive: true });
      await page.screenshot({ path: job.file, omitBackground: true });
      written.push({ name: job.name, file: job.file, size: job.size });
    }
    return written;
  });
}

// one picture of many icons, each with its name under it: the way to compare silhouettes before choosing
export async function renderSheet(names, file, { size = 96, columns = 6, color = '#ffffff', background = '#141414', strokeWidth = 2 } = {}) {
  if (!names.length) throw new Error('Give at least one icon name for the sheet.');
  const cell = size + 56, cols = Math.min(columns, names.length), rows = Math.ceil(names.length / cols);
  const cells = names.map(name => '<figure style="margin:0;width:' + cell + 'px;height:' + cell + 'px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px">'
    + L.svg(name, { size, color, strokeWidth }) + '<figcaption style="font:12px sans-serif;color:' + esc(color) + ';opacity:.7">' + esc(name) + '</figcaption></figure>').join('');
  const html = '<body style="margin:0;background:' + esc(background) + '"><div style="display:grid;grid-template-columns:repeat(' + cols + ',' + cell + 'px)">' + cells + '</div></body>';
  const width = cols * cell, height = rows * cell;
  return withPage({ width, height }, async page => {
    await page.setContent(html);
    mkdirSync(dirname(file), { recursive: true });
    await page.screenshot({ path: file });
    return { file, width, height, count: names.length };
  });
}
