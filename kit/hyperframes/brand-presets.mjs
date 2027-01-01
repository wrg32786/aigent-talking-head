// HyperFrames caption & title presets matching Will Gwyn's AIgent Academy look.
// In:  preset options (headline, cues, stepNumber/tool, keyword, aspect, brand overrides)
// Out: HyperFrames HTML/CSS/JS composition objects { name, aspect, width, height, duration, fps, transparent, html }
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LEMO_SHORT_CREDIT } from '../lemo/catalog.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
export const AIGENT_BRAND = Object.freeze(JSON.parse(readFileSync(join(HERE, 'brand-tokens.json'), 'utf8')));
const BRAND_CSS = JSON.parse(readFileSync(join(HERE, 'sheets.json'), 'utf8')).brand;

export const ASPECTS = Object.freeze({
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
});

export const escHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeJson = obj => JSON.stringify(obj).replace(/</g, '\\u003c').replace(/-->/g, '--\\u003e');

function shellDoc({ width, height, duration, fps = 30, transparent = false, title, brand = {}, body, script }) {
  const B = { ...AIGENT_BRAND, ...brand };
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>${escHtml(title)}</title>
<style>
:root { --bg: ${B.bg}; --surface: ${B.surface}; --accent: ${B.accent}; --text: ${B.text}; --muted: ${B.muted}; --stroke: ${B.stroke}; --display: ${B.displayFont}; --body: ${B.bodyFont}; --mono: ${B.monoFont}; }
html, body { width: ${width}px; height: ${height}px; background: ${transparent ? 'transparent' : 'var(--bg)'}; }
${BRAND_CSS}
</style></head>
<body>
<div class="stage" data-composition-id="${escHtml(title)}" data-width="${width}" data-height="${height}" data-duration="${duration}" data-fps="${fps}">${body}</div>
<script>window.__hf = { duration: ${duration}, fps: ${fps}, width: ${width}, height: ${height} }; ${script} window.READY = true;</script>
</body></html>`;
}

export function hookTitlePreset({ headline = '8 STYLES. 0 EDITING.', kicker = 'AIGENT STUDIO', subline = '', aspect = '9:16', duration = 3.0, fps = 30, transparent = true, brand = {} } = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const html = shellDoc({
    width, height, duration, fps, transparent, brand, title: 'aigent-hook-title',
    body: `<div class="wrap">${kicker ? `<div class="kicker" id="kicker">${escHtml(kicker)}</div>` : ''}<div class="headline-box" id="hbox"><div class="headline">${escHtml(headline).replace(/(\b\d+[A-Za-z%+]*\b)/g, '<span class="num">$1</span>')}</div></div>${subline ? `<div class="subline" id="sub">${escHtml(subline)}</div>` : ''}</div>`,
    script: `window.render = function(t) { const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3); const out = t > ${Math.max(0.4, duration - 0.25)} ? 1 - ease((t - ${Math.max(0.4, duration - 0.25)}) / 0.22) : 1; const show = (id, d, dy) => { const el = document.getElementById(id); if (!el) return; const p = ease((t - d) / 0.24); el.style.opacity = p * out; el.style.transform = 'translateY(' + ((1 - p) * dy) + 'px)'; }; show('kicker', 0, 16); show('hbox', 0.06, 22); show('sub', 0.16, 14); }; window.render(0.4);`,
  });
  return { name: 'aigent-hook-title', aspect, width, height, duration, fps, transparent, html };
}

export function captionTrackPreset({ cues = [], aspect = '9:16', duration = 8.0, fps = 30, transparent = true, brand = {} } = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const safeCues = cues.map(c => ({ start: Number(c.start) || 0, end: Number(c.end) || 0, text: String(c.text || ''), highlight: c.highlight ? String(c.highlight) : '' }));
  const html = shellDoc({
    width, height, duration, fps, transparent, brand, title: 'aigent-caption-track',
    body: '<div class="cap-zone"><div class="cap-pill" id="cap"></div></div>',
    script: `const CUES = ${safeJson(safeCues)}; const cap = document.getElementById('cap'); const escH = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); window.render = function(t) { const active = CUES.find(c => t >= c.start && t <= c.end); if (!active) { cap.style.opacity = 0; return; } let out = escH(active.text); if (active.highlight) { const idx = active.text.toLowerCase().indexOf(active.highlight.toLowerCase()); if (idx >= 0) out = escH(active.text.slice(0, idx)) + '<span class="hl">' + escH(active.text.slice(idx, idx + active.highlight.length)) + '</span>' + escH(active.text.slice(idx + active.highlight.length)); } cap.innerHTML = out; const p = Math.min(1, (t - active.start) / 0.10); cap.style.opacity = p; cap.style.transform = 'translateY(' + ((1 - p) * 10) + 'px)'; }; window.render(CUES.length ? CUES[0].start + 0.15 : 0);`,
  });
  return { name: 'aigent-caption-track', aspect, width, height, duration, fps, transparent, html };
}

export function stepCardPreset({ stepNumber = 'STEP 1', tool = 'FFMPEG TRIM', detail = 'Cuts dead air and silences automatically', aspect = '9:16', duration = 3.0, fps = 30, transparent = true, brand = {} } = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const html = shellDoc({
    width, height, duration, fps, transparent, brand, title: 'aigent-step-card',
    body: `<div class="card" id="card"><div class="top"><div class="badge">${escHtml(stepNumber)}</div><div class="tool">${escHtml(tool)}</div></div>${detail ? `<div class="detail">${escHtml(detail)}</div>` : ''}</div>`,
    script: `const card = document.getElementById('card'); window.render = function(t) { const e = 1 - Math.pow(1 - Math.min(1, t / 0.20), 3); card.style.opacity = e; card.style.transform = 'translateX(' + ((1 - e) * -28) + 'px)'; }; window.render(0.3);`,
  });
  return { name: 'aigent-step-card', aspect, width, height, duration, fps, transparent, html };
}

export function endCardPreset({ keyword = 'VIDEO', headline = 'GET THE SETUP GUIDE', subline = 'Built with AIgent Studio', brandLine = 'THE AIGENT ACADEMY', credit = LEMO_SHORT_CREDIT, aspect = '9:16', duration = 3.2, fps = 30, brand = {} } = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const html = shellDoc({
    width, height, duration, fps, transparent: false, brand, title: 'aigent-end-card',
    body: `<div class="frame" id="frame"><div class="brand">${escHtml(brandLine)}</div><div class="hl">${escHtml(headline)}</div><div class="cta" id="cta"><span class="cta-label">COMMENT</span><span class="kw">${escHtml(keyword)}</span></div><div class="sub">${escHtml(subline)}</div>${credit ? `<div class="credit">${escHtml(credit)}</div>` : ''}</div>`,
    script: `const cta = document.getElementById('cta'); window.render = function(t) { const e = 1 - Math.pow(1 - Math.min(1, t / 0.28), 3); cta.style.opacity = e; cta.style.transform = 'scale(' + (0.92 + 0.08 * e) + ')'; }; window.render(0.4);`,
  });
  return { name: 'aigent-end-card', aspect, width, height, duration, fps, transparent: false, html };
}

export function writePresetProject(dir, preset) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'index.html'), preset.html, 'utf8');
  return join(dir, 'index.html');
}
