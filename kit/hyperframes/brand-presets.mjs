// HyperFrames caption & title presets matching Will Gwyn's AIgent Academy brand:
// dark editorial ground (#0b0907), teal accent (#65f4df), bold condensed headlines, clean square geometry.
// Generates self-contained HyperFrames HTML/CSS/GSAP compositions that render via kit/hyperframes or Modal.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { LEMO_SHORT_CREDIT } from '../lemo/catalog.mjs';

export const AIGENT_BRAND = Object.freeze({
  bg: '#0b0907',
  surface: '#141210',
  accent: '#65f4df',
  text: '#f1e8dc',
  muted: '#a39585',
  stroke: 'rgba(241, 232, 220, 0.16)',
  displayFont: '"Sofia Sans Extra Condensed", "Anton", "Arial Narrow", sans-serif',
  bodyFont: '"Hanken Grotesk", "Inter Tight", system-ui, sans-serif',
  monoFont: '"JetBrains Mono", ui-monospace, monospace',
});

export const ASPECTS = Object.freeze({
  '9:16': { width: 1080, height: 1920 },
  '4:5': { width: 1080, height: 1350 },
});

export const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function buildPreset({ aspect, width, height, duration, fps, transparent, title, styles, body, script }) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Anton&family=Hanken+Grotesk:wght@400;600;700&family=JetBrains+Mono:wght@500;700&family=Sofia+Sans+Extra+Condensed:wght@700;800;900&display=swap');
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${width}px; height: ${height}px; overflow: hidden;
    background: ${transparent ? 'transparent' : AIGENT_BRAND.bg};
    color: ${AIGENT_BRAND.text};
    font-family: ${AIGENT_BRAND.bodyFont};
    -webkit-font-smoothing: antialiased;
  }
  .stage { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }
  ${styles}
</style>
</head>
<body>
<div class="stage" data-composition-id="${escapeHtml(title)}" data-width="${width}" data-height="${height}" data-duration="${duration}" data-fps="${fps}">
  ${body}
</div>
<script>
  window.__hf = { duration: ${duration}, fps: ${fps}, width: ${width}, height: ${height} };
  ${script}
  window.READY = true;
</script>
</body>
</html>`;
  return { name: title, aspect, width, height, duration, fps, transparent, html };
}

// 1. Hook Title Overlay (transparent by default so it composites cleanly over the Lemo montage)
export function hookTitlePreset({
  headline = '16 STYLES. 0 EDITING.',
  kicker = '3 FREE GITHUB REPOS',
  subline = '',
  aspect = '9:16',
  duration = 3.0,
  fps = 30,
  transparent = true,
} = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  return buildPreset({
    aspect, width, height, duration, fps, transparent,
    title: 'aigent-hook-title',
    styles: `
      .wrap {
        position: absolute; left: 64px; right: 64px; top: ${Math.round(height * 0.14)}px;
        display: flex; flex-direction: column; gap: 18px; align-items: flex-start;
      }
      .kicker {
        background: ${AIGENT_BRAND.bg};
        border: 2px solid ${AIGENT_BRAND.accent};
        color: ${AIGENT_BRAND.accent};
        font-family: ${AIGENT_BRAND.monoFont};
        font-size: 26px; font-weight: 700; letter-spacing: 0.12em;
        padding: 10px 18px; text-transform: uppercase;
        opacity: 0; transform: translateY(16px);
      }
      .headline-box {
        background: rgba(11, 9, 7, 0.90);
        border-left: 10px solid ${AIGENT_BRAND.accent};
        padding: 24px 32px;
        opacity: 0; transform: translateY(22px);
      }
      .headline {
        font-family: ${AIGENT_BRAND.displayFont};
        font-size: 118px; font-weight: 900; line-height: 0.92;
        letter-spacing: -0.01em; text-transform: uppercase;
        color: ${AIGENT_BRAND.text};
      }
      .headline .num { color: ${AIGENT_BRAND.accent}; }
      .subline {
        font-size: 34px; font-weight: 600; color: ${AIGENT_BRAND.text};
        background: rgba(11, 9, 7, 0.85); padding: 12px 20px;
        opacity: 0; transform: translateY(14px);
      }
    `,
    body: `
      <div class="wrap">
        ${kicker ? `<div class="kicker" id="kicker">${escapeHtml(kicker)}</div>` : ''}
        <div class="headline-box" id="hbox">
          <div class="headline">${escapeHtml(headline).replace(/(\b\d+[A-Za-z%+]*\b)/g, '<span class="num">$1</span>')}</div>
        </div>
        ${subline ? `<div class="subline" id="sub">${escapeHtml(subline)}</div>` : ''}
      </div>
    `,
    script: `
      window.render = function(t) {
        const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
        const out = t > ${Math.max(0.4, duration - 0.25)} ? 1 - ease((t - ${Math.max(0.4, duration - 0.25)}) / 0.22) : 1;
        const k = document.getElementById('kicker');
        if (k) { const p = ease(t / 0.22) * out; k.style.opacity = p; k.style.transform = 'translateY(' + ((1 - ease(t / 0.22)) * 16) + 'px)'; }
        const h = document.getElementById('hbox');
        if (h) { const p = ease((t - 0.06) / 0.26) * out; h.style.opacity = p; h.style.transform = 'translateY(' + ((1 - ease((t - 0.06) / 0.26)) * 22) + 'px)'; }
        const s = document.getElementById('sub');
        if (s) { const p = ease((t - 0.16) / 0.24) * out; s.style.opacity = p; s.style.transform = 'translateY(' + ((1 - ease((t - 0.16) / 0.24)) * 14) + 'px)'; }
      };
      window.render(0.4);
    `,
  });
}

// 2. Timed Brand Caption Track (active word highlighted in #65f4df, safe-area positioned for IG Reels)
export function captionTrackPreset({
  cues = [],
  aspect = '9:16',
  duration = 8.0,
  fps = 30,
  transparent = true,
} = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const safeCues = cues.map(c => ({
    start: Number(c.start) || 0,
    end: Number(c.end) || 0,
    text: String(c.text || ''),
    highlight: c.highlight ? String(c.highlight) : '',
  }));
  return buildPreset({
    aspect, width, height, duration, fps, transparent,
    title: 'aigent-caption-track',
    styles: `
      .cap-zone {
        position: absolute; left: 72px; right: 72px; bottom: ${Math.round(height * 0.20)}px;
        display: flex; justify-content: center; text-align: center;
      }
      .cap-pill {
        background: rgba(11, 9, 7, 0.90);
        border: 2px solid ${AIGENT_BRAND.stroke};
        border-bottom: 5px solid ${AIGENT_BRAND.accent};
        padding: 18px 30px;
        font-family: ${AIGENT_BRAND.displayFont};
        font-size: 68px; font-weight: 800; line-height: 1.04;
        letter-spacing: 0.01em; text-transform: uppercase;
        color: ${AIGENT_BRAND.text};
        opacity: 0; transform: translateY(10px);
      }
      .cap-pill .hl { color: ${AIGENT_BRAND.accent}; }
    `,
    body: `<div class="cap-zone"><div class="cap-pill" id="cap"></div></div>`,
    script: `
      const CUES = ${JSON.stringify(safeCues)};
      const cap = document.getElementById('cap');
      const escHtml = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
      window.render = function(t) {
        const active = CUES.find(c => t >= c.start && t <= c.end);
        if (!active) { cap.style.opacity = 0; return; }
        let html = escHtml(active.text);
        if (active.highlight) {
          const idx = active.text.toLowerCase().indexOf(active.highlight.toLowerCase());
          if (idx >= 0) html = escHtml(active.text.slice(0, idx)) + '<span class="hl">' + escHtml(active.text.slice(idx, idx + active.highlight.length)) + '</span>' + escHtml(active.text.slice(idx + active.highlight.length));
        }
        cap.innerHTML = html;
        const p = Math.min(1, (t - active.start) / 0.10);
        cap.style.opacity = p;
        cap.style.transform = 'translateY(' + ((1 - p) * 10) + 'px)';
      };
      window.render(CUES.length ? CUES[0].start + 0.15 : 0);
    `,
  });
}

// 3. Screen B-Roll Step Badge (e.g., STEP 1 · FFMPEG TRIM)
export function stepCardPreset({
  stepNumber = 'STEP 1',
  tool = 'FFMPEG TRIM',
  detail = 'Cuts dead air and silences automatically',
  aspect = '9:16',
  duration = 3.0,
  fps = 30,
  transparent = true,
} = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  return buildPreset({
    aspect, width, height, duration, fps, transparent,
    title: 'aigent-step-card',
    styles: `
      .card {
        position: absolute; left: 56px; right: 56px; top: ${Math.round(height * 0.10)}px;
        background: rgba(11, 9, 7, 0.92);
        border: 2px solid ${AIGENT_BRAND.stroke};
        border-left: 10px solid ${AIGENT_BRAND.accent};
        padding: 24px 28px;
        display: flex; flex-direction: column; gap: 10px;
      }
      .top { display: flex; align-items: center; gap: 16px; }
      .badge {
        background: ${AIGENT_BRAND.accent}; color: ${AIGENT_BRAND.bg};
        font-family: ${AIGENT_BRAND.monoFont}; font-size: 24px; font-weight: 700;
        padding: 6px 14px; letter-spacing: 0.08em; text-transform: uppercase;
      }
      .tool {
        font-family: ${AIGENT_BRAND.displayFont}; font-size: 62px; font-weight: 900;
        color: ${AIGENT_BRAND.text}; text-transform: uppercase; line-height: 1;
      }
      .detail { font-size: 30px; color: ${AIGENT_BRAND.muted}; font-weight: 600; }
    `,
    body: `
      <div class="card" id="card">
        <div class="top">
          <div class="badge">${escapeHtml(stepNumber)}</div>
          <div class="tool">${escapeHtml(tool)}</div>
        </div>
        ${detail ? `<div class="detail">${escapeHtml(detail)}</div>` : ''}
      </div>
    `,
    script: `
      const card = document.getElementById('card');
      window.render = function(t) {
        const p = Math.min(1, t / 0.20);
        const e = 1 - Math.pow(1 - p, 3);
        card.style.opacity = e;
        card.style.transform = 'translateX(' + ((1 - e) * -28) + 'px)';
      };
      window.render(0.3);
    `,
  });
}

// 4. End Card with Comment Keyword CTA + Lemo CC BY 4.0 Credit
export function endCardPreset({
  keyword = 'VIDEO',
  headline = 'GET THE FREE SETUP GUIDE',
  subline = '3 free GitHub repos · exact prompts included',
  brandLine = 'THE AIGENT ACADEMY',
  credit = LEMO_SHORT_CREDIT,
  aspect = '9:16',
  duration = 3.2,
  fps = 30,
} = {}) {
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  return buildPreset({
    aspect, width, height, duration, fps, transparent: false,
    title: 'aigent-end-card',
    styles: `
      .frame {
        position: absolute; inset: 48px;
        border: 2px solid ${AIGENT_BRAND.stroke};
        display: flex; flex-direction: column; justify-content: center; align-items: center;
        padding: 64px; gap: 36px; text-align: center;
        background: ${AIGENT_BRAND.bg};
      }
      .brand {
        font-family: ${AIGENT_BRAND.monoFont}; font-size: 26px; font-weight: 700;
        letter-spacing: 0.18em; color: ${AIGENT_BRAND.muted}; text-transform: uppercase;
      }
      .hl {
        font-family: ${AIGENT_BRAND.displayFont}; font-size: 112px; font-weight: 900;
        line-height: 0.94; color: ${AIGENT_BRAND.text}; text-transform: uppercase;
      }
      .cta {
        display: flex; align-items: center; gap: 22px;
        background: ${AIGENT_BRAND.surface};
        border: 3px solid ${AIGENT_BRAND.accent};
        padding: 24px 44px;
      }
      .cta-label {
        font-family: ${AIGENT_BRAND.displayFont}; font-size: 64px; font-weight: 800;
        color: ${AIGENT_BRAND.text}; letter-spacing: 0.04em; text-transform: uppercase;
      }
      .kw {
        background: ${AIGENT_BRAND.accent}; color: ${AIGENT_BRAND.bg};
        font-family: ${AIGENT_BRAND.displayFont}; font-size: 74px; font-weight: 900;
        padding: 8px 28px; letter-spacing: 0.04em; text-transform: uppercase;
      }
      .sub { font-size: 32px; color: ${AIGENT_BRAND.muted}; font-weight: 600; max-width: 780px; }
      .credit {
        position: absolute; bottom: 32px; left: 40px; right: 40px; text-align: center;
        font-family: ${AIGENT_BRAND.monoFont}; font-size: 20px; color: rgba(163, 149, 133, 0.78);
      }
    `,
    body: `
      <div class="frame" id="frame">
        <div class="brand">${escapeHtml(brandLine)}</div>
        <div class="hl">${escapeHtml(headline)}</div>
        <div class="cta" id="cta">
          <span class="cta-label">COMMENT</span>
          <span class="kw">${escapeHtml(keyword)}</span>
        </div>
        <div class="sub">${escapeHtml(subline)}</div>
        ${credit ? `<div class="credit">${escapeHtml(credit)}</div>` : ''}
      </div>
    `,
    script: `
      const cta = document.getElementById('cta');
      window.render = function(t) {
        const p = Math.min(1, t / 0.28);
        const e = 1 - Math.pow(1 - p, 3);
        cta.style.opacity = e;
        cta.style.transform = 'scale(' + (0.92 + 0.08 * e) + ')';
      };
      window.render(0.4);
    `,
  });
}

export function writePresetProject(dir, preset) {
  mkdirSync(dir, { recursive: true });
  const path = join(dir, 'index.html');
  writeFileSync(path, preset.html, 'utf8');
  return path;
}
