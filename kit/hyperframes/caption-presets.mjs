// 24 distinct, editorial, non-AI-slop caption effect presets for AIgent Studio (HyperFrames HTML/CSS/JS).
// In:  plain-English preset queries, showcase options { presets, secondsPerPreset, cues, title, aspect, fps, brand }
// Out: preset catalog, picker helpers, and deterministic HyperFrames showcase overlay HTML
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AIGENT_BRAND, ASPECTS, escHtml, safeJson } from './brand-presets.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const STYLES_CSS = JSON.parse(readFileSync(join(HERE, 'sheets.json'), 'utf8')).captions;

export const CAPTION_PRESETS = Object.freeze([
  { id: 'teal-underline', name: 'Teal Underline', category: 'Editorial', summary: 'Dark editorial bar with crisp accent bottom rule and active-word highlight' },
  { id: 'one-word-slam', name: 'One-Word Slam', category: 'Impact', summary: 'Single bold condensed word landing with tight scale punch' },
  { id: 'highlighter-swipe', name: 'Highlighter Swipe', category: 'Editorial', summary: 'Solid accent marker swipe sliding behind the active word' },
  { id: 'editorial-serif', name: 'Editorial Serif', category: 'Magazine', summary: 'Warm serif italic paired with condensed uppercase accent' },
  { id: 'typewriter-mono', name: 'Typewriter Mono', category: 'Technical', summary: 'Monospace characters snapping in with a blinking accent cursor' },
  { id: 'split-two-tone', name: 'Split Two-Tone', category: 'Clean', summary: 'Spoken words dim warm gray while the active word pops crisp white' },
  { id: 'news-lower-third', name: 'News Lower Third', category: 'Broadcast', summary: 'Left-aligned accent bar with eyebrow kicker and crisp headline' },
  { id: 'boxed-karaoke', name: 'Boxed Karaoke', category: 'Impact', summary: 'Active word pops inside a solid high-contrast accent tag' },
  { id: 'whisper-minimal', name: 'Whisper Minimal', category: 'Clean', summary: 'Airy light-weight tracked uppercase with subtle shadow and no box' },
  { id: 'kinetic-slide-up', name: 'Kinetic Slide Up', category: 'Motion', summary: 'Masked upward line reveal with snappy ease-out' },
  { id: 'outlined-heavy', name: 'Outlined Heavy', category: 'Impact', summary: 'Hollow bold condensed outline with solid accent fill on active word' },
  { id: 'stacked-impact', name: 'Stacked Impact', category: 'Impact', summary: 'Tight two-line condensed stack where the hero word scales up' },
  { id: 'terminal-prompt', name: 'Terminal Prompt', category: 'Technical', summary: 'Command-line prompt strip on dark obsidian background' },
  { id: 'chalk-caption', name: 'Chalk Caption', category: 'Texture', summary: 'Matte slate card with crisp warm chalk lettering and accent key word' },
  { id: 'cinema-subtitles', name: 'Cinema Subtitles', category: 'Clean', summary: 'Classic 35mm movie subtitle weight, warm ivory with soft legibility shadow' },
  { id: 'badge-counter', name: 'Badge Counter', category: 'Editorial', summary: 'Numbered beat pill paired with bold condensed spoken phrase' },
  { id: 'redacted-reveal', name: 'Redacted Reveal', category: 'Motion', summary: 'Solid accent block sweeps away to uncover the key word' },
  { id: 'side-rail-quote', name: 'Side-Rail Quote', category: 'Magazine', summary: 'Vertical accent left rail with clean editorial typography' },
  { id: 'kinetic-tilt', name: 'Kinetic Tilt', category: 'Impact', summary: 'Slight -2 deg editorial stamp tilt with sharp square frame' },
  { id: 'tape-label', name: 'Tape Label', category: 'Texture', summary: 'High-contrast dark ink on warm paper label-maker strip' },
  { id: 'blueprint-callout', name: 'Blueprint Callout', category: 'Technical', summary: 'Thin technical frame with monospace index and clean caps' },
  { id: 'double-deck', name: 'Double Deck', category: 'Broadcast', summary: 'Uppercase context eyebrow stacked above bold active spoken line' },
  { id: 'focus-blur-in', name: 'Focus Blur In', category: 'Motion', summary: 'Subtle rack-focus sharpen from soft to razor-sharp on word onset' },
  { id: 'stamp-drop', name: 'Stamp Drop', category: 'Impact', summary: 'Solid editorial block stamp landing cleanly with zero cheesy bounce' },
]);

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function resolveCaptionPreset(query) {
  const q = norm(query);
  if (!q) return null;
  return CAPTION_PRESETS.find(p => norm(p.id) === q || norm(p.name) === q)
    || CAPTION_PRESETS.find(p => norm(p.id + ' ' + p.name + ' ' + p.category).includes(q))
    || null;
}

export function pickCaptionPresets({ presets = null, count = 20 } = {}) {
  if (presets) {
    const list = (Array.isArray(presets) ? presets : String(presets).split(',')).map(x => x.trim()).filter(Boolean);
    const out = [], seen = new Set();
    for (const item of list) {
      const m = resolveCaptionPreset(item);
      if (m && !seen.has(m.id)) { seen.add(m.id); out.push(m); }
    }
    if (out.length) return out.slice(0, count || out.length);
  }
  return CAPTION_PRESETS.slice(0, Math.max(1, Math.min(Number(count) || 20, CAPTION_PRESETS.length)));
}

export function formatCaptionPresetMenu() {
  return [
    'AIgent Studio Caption Effect Presets (' + CAPTION_PRESETS.length + ' total):',
    '',
    ...CAPTION_PRESETS.map((p, i) => `  ${String(i + 1).padStart(2, '0')}. ${p.name} (${p.id}) [${p.category}] — ${p.summary}`),
  ].join('\n');
}

const DEFAULT_PHRASES = [
  ['STOP', 'EDITING', 'BY HAND'],
  ['TWENTY', 'CAPTION', 'EFFECTS'],
  ['ALL MADE', 'IN AIGENT', 'STUDIO'],
  ['CLEAN', 'EDITORIAL', 'TYPE'],
  ['ZERO', 'AI SLOP', 'LOOK'],
  ['BRAND', 'COLORS', 'LOCKED IN'],
  ['ONE CLIP', 'TWENTY', 'STYLES'],
  ['FAST CUTS', 'HIGH', 'RETENTION'],
  ['SHARP', 'CONTRAST', 'ON PHONE'],
  ['BUILT FOR', 'VIRAL', 'REELS'],
];

export function buildCaptionShowcaseOverlay({
  presets = CAPTION_PRESETS.slice(0, 20),
  secondsPerPreset = 1.0,
  cues = null,
  title = '',
  aspect = '9:16',
  fps = 30,
  brand = {},
  showCounter = true,
} = {}) {
  const B = { ...AIGENT_BRAND, ...brand };
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const secEach = Math.max(0.4, Number(secondsPerPreset) || 1.0);
  const duration = +(presets.length * secEach).toFixed(3);
  const computedTitle = title || `${presets.length} CAPTION EFFECTS IN ${Math.round(duration)} SECONDS`;

  const schedule = presets.map((p, idx) => {
    const cue = Array.isArray(cues) && cues[idx] ? cues[idx] : null;
    const words = cue?.words || (cue?.text ? String(cue.text).split(/\s+/) : DEFAULT_PHRASES[idx % DEFAULT_PHRASES.length]);
    return {
      index: idx + 1, total: presets.length, id: p.id, name: p.name, category: p.category,
      start: +(idx * secEach).toFixed(3), end: +((idx + 1) * secEach).toFixed(3), words,
    };
  });

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8" /><title>aigent-caption-showcase</title>
<style>
:root { --bg: ${B.bg}; --surface: ${B.surface}; --accent: ${B.accent}; --text: ${B.text}; --muted: ${B.muted}; --stroke: ${B.stroke}; --display: ${B.displayFont}; --body: ${B.bodyFont}; --mono: ${B.monoFont}; }
html, body { width: ${width}px; height: ${height}px; }
${STYLES_CSS}
</style></head>
<body>
<div class="stage" data-composition-id="aigent-caption-showcase" data-width="${width}" data-height="${height}" data-duration="${duration}" data-fps="${fps}">
  <div class="hud">
    <div class="title-tag">${escHtml(computedTitle)}</div>
    ${showCounter ? `<div class="counter-row"><span class="counter-num" id="cnum">01/${String(presets.length).padStart(2, '0')}</span><span class="counter-name" id="cname"></span></div>` : ''}
  </div>
  <div class="cap-zone"><div class="cap" id="cap"></div></div>
</div>
<script>
  const SCHEDULE = ${safeJson(schedule)};
  const cap = document.getElementById('cap'), cnum = document.getElementById('cnum'), cname = document.getElementById('cname');
  const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.render = function(t) {
    const item = SCHEDULE.find(x => t >= x.start && t < x.end) || SCHEDULE[SCHEDULE.length - 1];
    const local = Math.max(0, t - item.start), dur = Math.max(0.1, item.end - item.start);
    const prog = Math.min(1, local / dur), ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const inP = ease(local / 0.14);
    if (cnum) cnum.textContent = String(item.index).padStart(2, '0') + '/' + String(item.total).padStart(2, '0');
    if (cname) cname.textContent = item.name;
    const words = item.words, actIdx = Math.min(words.length - 1, Math.floor(prog * words.length));
    const joined = words.map((w, i) => i === actIdx ? '<span class="act">' + escH(w) + '</span>' : '<span class="' + (i < actIdx ? 'dim' : '') + '">' + escH(w) + '</span>').join(' ');
    cap.className = 'cap p-' + item.id; cap.style.filter = 'none'; cap.style.transform = item.id === 'kinetic-tilt' ? 'rotate(-2deg)' : 'none'; cap.style.opacity = String(inP);
    if (item.id === 'one-word-slam') { cap.innerHTML = '<span class="act">' + escH(words[actIdx]) + '</span>'; cap.style.transform = 'scale(' + (0.84 + 0.16 * ease((local % (dur / words.length)) / 0.10)).toFixed(3) + ')'; }
    else if (item.id === 'typewriter-mono') { const full = words.join(' '); const on = Math.floor(local * 6) % 2 === 0; cap.innerHTML = escH(full.slice(0, Math.max(1, Math.floor(full.length * Math.min(1, prog * 1.25))))) + '<span class="cur" style="opacity:' + (on ? 1 : 0.15) + '"></span>'; }
    else if (item.id === 'news-lower-third') { cap.innerHTML = '<div class="eyebrow">AIGENT STUDIO · PRESET ' + String(item.index).padStart(2, '0') + '</div><div class="main">' + joined + '</div>'; }
    else if (item.id === 'stacked-impact') { cap.innerHTML = words.map((w, i) => '<div class="' + (i === actIdx ? 'act' : '') + '">' + escH(w) + '</div>').join(''); }
    else if (item.id === 'terminal-prompt') { cap.innerHTML = '<span class="prompt">$</span>' + escH(words.join(' ').toLowerCase()); }
    else if (item.id === 'badge-counter') { cap.innerHTML = '<span class="pill">' + String(item.index).padStart(2, '0') + '</span><span class="txt">' + joined + '</span>'; }
    else if (item.id === 'redacted-reveal') { const wipe = Math.max(0, 1 - ease(local / 0.35)); cap.innerHTML = words.map((w, i) => i === actIdx ? '<span class="mask">' + escH(w) + '<span class="bar" style="transform:scaleX(' + wipe.toFixed(3) + ')"></span></span>' : escH(w)).join(' '); }
    else if (item.id === 'double-deck') { cap.innerHTML = '<div class="top">PRESET ' + String(item.index).padStart(2, '0') + ' · ' + escH(item.category) + '</div><div class="bot">' + joined + '</div>'; }
    else if (item.id === 'kinetic-slide-up') { cap.innerHTML = joined; cap.style.transform = 'translateY(' + ((1 - inP) * 28).toFixed(1) + 'px)'; }
    else if (item.id === 'focus-blur-in') { cap.innerHTML = joined; cap.style.filter = 'blur(' + ((1 - inP) * 10).toFixed(1) + 'px)'; }
    else if (item.id === 'stamp-drop') { cap.innerHTML = escH(words.join(' ')); cap.style.transform = 'scale(' + (1.14 - 0.14 * inP).toFixed(3) + ')'; }
    else { cap.innerHTML = joined; }
  };
  window.render(0.2); window.READY = true;
</script></body></html>`;

  return { name: 'aigent-caption-showcase', aspect, width, height, duration, fps, transparent: true, presets: presets.map(p => ({ id: p.id, name: p.name, category: p.category })), html };
}
