// 24 distinct, editorial, non-AI-slop caption effect presets for AIgent Studio (HyperFrames HTML/CSS/JS).
// Every preset has a plain-English name and is fully brand-able via the `brand` object (defaults to AIgent Academy).
import { AIGENT_BRAND, ASPECTS, escapeHtml } from './brand-presets.mjs';

export const CAPTION_PRESETS = Object.freeze([
  { id: 'teal-underline', name: 'Teal Underline', category: 'Editorial', summary: 'Dark editorial bar with crisp teal bottom rule and active-word highlight' },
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
  { id: 'blueprint-callout', name: 'Blueprint Callout', category: 'Technical', summary: 'Thin 1px technical frame with corner ticks and monospace index' },
  { id: 'double-deck', name: 'Double Deck', category: 'Broadcast', summary: 'Uppercase context eyebrow stacked above bold active spoken line' },
  { id: 'focus-blur-in', name: 'Focus Blur In', category: 'Motion', summary: 'Subtle rack-focus sharpen from soft to razor-sharp on word onset' },
  { id: 'stamp-drop', name: 'Stamp Drop', category: 'Impact', summary: 'Solid editorial block stamp landing cleanly with zero cheesy bounce' },
]);

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function resolveCaptionPreset(query) {
  const q = norm(query);
  if (!q) return null;
  const exact = CAPTION_PRESETS.find(p => norm(p.id) === q || norm(p.name) === q);
  if (exact) return exact;
  return CAPTION_PRESETS.find(p => norm(p.id + ' ' + p.name + ' ' + p.category).includes(q)) || null;
}

export function pickCaptionPresets({ presets = null, count = 20 } = {}) {
  if (presets) {
    const list = (Array.isArray(presets) ? presets : String(presets).split(',')).map(x => x.trim()).filter(Boolean);
    const out = [...new Set(list.map(resolveCaptionPreset).filter(Boolean))];
    if (out.length) return out.slice(0, count || out.length);
  }
  return CAPTION_PRESETS.slice(0, Math.max(1, Number(count) || 20));
}

export function formatCaptionPresetMenu() {
  const lines = ['AIgent Studio Caption Effect Presets (' + CAPTION_PRESETS.length + ' total):', ''];
  CAPTION_PRESETS.forEach((p, idx) => {
    lines.push(`  ${String(idx + 1).padStart(2, '0')}. ${p.name} (${p.id}) [${p.category}] — ${p.summary}`);
  });
  return lines.join('\n');
}

// Builds a single deterministic HyperFrames HTML overlay that cycles through N caption presets
// with a crisp top counter badge ("01/20 · TEAL UNDERLINE") for counter-labeled showcase Reels.
export function buildCaptionShowcaseOverlay({
  presets = CAPTION_PRESETS.slice(0, 20),
  secondsPerPreset = 1.0,
  cues = null,
  title = '20 CAPTION EFFECTS IN 20 SECONDS',
  aspect = '9:16',
  fps = 30,
  brand = {},
  showCounter = true,
} = {}) {
  const B = { ...AIGENT_BRAND, ...brand };
  const { width, height } = ASPECTS[aspect] || ASPECTS['9:16'];
  const secEach = Math.max(0.4, Number(secondsPerPreset) || 1.0);
  const duration = +(presets.length * secEach).toFixed(3);

  const defaultPhrases = [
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

  const schedule = presets.map((p, idx) => {
    const start = +(idx * secEach).toFixed(3);
    const end = +((idx + 1) * secEach).toFixed(3);
    const cue = Array.isArray(cues) && cues[idx] ? cues[idx] : null;
    const words = cue?.words || (cue?.text ? String(cue.text).split(/\s+/) : defaultPhrases[idx % defaultPhrases.length]);
    return {
      index: idx + 1,
      total: presets.length,
      id: p.id,
      name: p.name,
      category: p.category,
      start,
      end,
      words,
    };
  });

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>aigent-caption-showcase</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Anton&family=DM+Serif+Display:ital@0;1&family=Hanken+Grotesk:wght@400;600;700;800&family=JetBrains+Mono:wght@500;700&family=Sofia+Sans+Extra+Condensed:wght@700;800;900&display=swap');
  :root {
    --bg: ${B.bg};
    --surface: ${B.surface};
    --accent: ${B.accent};
    --text: ${B.text};
    --muted: ${B.muted};
    --stroke: ${B.stroke};
    --display: ${B.displayFont};
    --body: ${B.bodyFont};
    --mono: ${B.monoFont};
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${width}px; height: ${height}px; overflow: hidden; background: transparent; color: var(--text); font-family: var(--body); -webkit-font-smoothing: antialiased; }
  .stage { position: relative; width: ${width}px; height: ${height}px; overflow: hidden; }

  /* Top counter & title bar inside IG Reels safe zone */
  .hud {
    position: absolute; left: 56px; right: 56px; top: 148px;
    display: flex; flex-direction: column; gap: 14px; align-items: flex-start;
  }
  .title-tag {
    background: rgba(11, 9, 7, 0.88);
    border-left: 8px solid var(--accent);
    padding: 12px 22px;
    font-family: var(--display); font-size: 52px; font-weight: 900;
    letter-spacing: 0.01em; text-transform: uppercase; color: var(--text);
  }
  .counter-row {
    display: flex; align-items: center; gap: 14px;
    background: rgba(11, 9, 7, 0.90);
    border: 2px solid var(--stroke);
    padding: 10px 20px;
  }
  .counter-num {
    background: var(--accent); color: var(--bg);
    font-family: var(--mono); font-size: 28px; font-weight: 700;
    padding: 4px 12px; letter-spacing: 0.04em;
  }
  .counter-name {
    font-family: var(--mono); font-size: 26px; font-weight: 700;
    color: var(--text); text-transform: uppercase; letter-spacing: 0.06em;
  }

  /* Caption zone (IG Reels lower-middle safe zone) */
  .cap-zone {
    position: absolute; left: 64px; right: 64px; bottom: ${Math.round(height * 0.21)}px;
    display: flex; justify-content: center; align-items: center; min-height: 220px; text-align: center;
  }
  .cap { transition: none; max-width: 940px; }

  /* 24 distinct non-AI-slop preset styles */
  .p-teal-underline {
    background: rgba(11,9,7,0.90); border-bottom: 6px solid var(--accent); padding: 20px 34px;
    font-family: var(--display); font-size: 76px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.01em;
  }
  .p-teal-underline .act { color: var(--accent); }

  .p-one-word-slam {
    font-family: var(--display); font-size: 138px; font-weight: 900; text-transform: uppercase;
    color: var(--text); text-shadow: 0 8px 28px rgba(0,0,0,0.85); line-height: 0.92;
  }
  .p-one-word-slam .act { color: var(--accent); }

  .p-highlighter-swipe {
    background: rgba(11,9,7,0.82); padding: 18px 28px;
    font-family: var(--display); font-size: 74px; font-weight: 800; text-transform: uppercase;
  }
  .p-highlighter-swipe .act { background: var(--accent); color: var(--bg); padding: 2px 14px; }

  .p-editorial-serif {
    background: rgba(11,9,7,0.86); border-top: 2px solid var(--stroke); border-bottom: 2px solid var(--stroke);
    padding: 20px 36px; font-family: "DM Serif Display", Georgia, serif; font-style: italic; font-size: 64px; color: var(--text);
  }
  .p-editorial-serif .act { font-style: normal; font-family: var(--display); color: var(--accent); font-size: 72px; letter-spacing: 0.02em; }

  .p-typewriter-mono {
    background: rgba(11,9,7,0.94); border: 2px solid var(--stroke); padding: 20px 30px;
    font-family: var(--mono); font-size: 42px; font-weight: 700; color: var(--text); text-align: left;
  }
  .p-typewriter-mono .cur { display: inline-block; width: 16px; height: 42px; background: var(--accent); vertical-align: middle; margin-left: 8px; }

  .p-split-two-tone {
    font-family: var(--display); font-size: 84px; font-weight: 900; text-transform: uppercase;
    text-shadow: 0 6px 22px rgba(0,0,0,0.9);
  }
  .p-split-two-tone .dim { color: rgba(241,232,220,0.42); }
  .p-split-two-tone .act { color: #ffffff; }

  .p-news-lower-third {
    background: rgba(11,9,7,0.93); border-left: 12px solid var(--accent); padding: 18px 30px; text-align: left; width: 880px;
  }
  .p-news-lower-third .eyebrow { font-family: var(--mono); font-size: 22px; color: var(--accent); letter-spacing: 0.14em; margin-bottom: 6px; }
  .p-news-lower-third .main { font-family: var(--display); font-size: 68px; font-weight: 900; text-transform: uppercase; }

  .p-boxed-karaoke {
    font-family: var(--display); font-size: 76px; font-weight: 900; text-transform: uppercase;
    display: flex; gap: 14px; flex-wrap: wrap; justify-content: center;
  }
  .p-boxed-karaoke span { background: rgba(11,9,7,0.86); padding: 8px 18px; }
  .p-boxed-karaoke .act { background: var(--accent); color: var(--bg); }

  .p-whisper-minimal {
    font-family: var(--body); font-size: 46px; font-weight: 600; letter-spacing: 0.18em;
    text-transform: uppercase; color: var(--text); text-shadow: 0 4px 18px rgba(0,0,0,0.95);
  }
  .p-whisper-minimal .act { color: var(--accent); }

  .p-kinetic-slide-up {
    overflow: hidden; background: rgba(11,9,7,0.88); padding: 18px 34px;
    font-family: var(--display); font-size: 80px; font-weight: 900; text-transform: uppercase;
  }
  .p-kinetic-slide-up .act { color: var(--accent); }

  .p-outlined-heavy {
    font-family: var(--display); font-size: 98px; font-weight: 900; text-transform: uppercase;
    color: transparent; -webkit-text-stroke: 3px var(--text); text-shadow: 0 6px 20px rgba(0,0,0,0.6);
  }
  .p-outlined-heavy .act { color: var(--accent); -webkit-text-stroke: 0px; }

  .p-stacked-impact {
    background: rgba(11,9,7,0.88); padding: 18px 32px; display: flex; flex-direction: column; line-height: 0.94;
    font-family: var(--display); font-size: 62px; font-weight: 900; text-transform: uppercase;
  }
  .p-stacked-impact .act { font-size: 108px; color: var(--accent); }

  .p-terminal-prompt {
    background: #0b0907; border: 2px solid var(--accent); padding: 18px 28px;
    font-family: var(--mono); font-size: 38px; font-weight: 700; color: var(--text);
  }
  .p-terminal-prompt .prompt { color: var(--accent); margin-right: 12px; }

  .p-chalk-caption {
    background: rgba(24, 30, 26, 0.92); border: 2px dashed rgba(241,232,220,0.35); padding: 20px 34px;
    font-family: var(--display); font-size: 74px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase;
  }
  .p-chalk-caption .act { color: var(--accent); }

  .p-cinema-subtitles {
    font-family: var(--body); font-size: 48px; font-weight: 600; color: #f6efe4;
    text-shadow: 0 3px 10px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,1);
    letter-spacing: 0.01em;
  }

  .p-badge-counter {
    display: flex; align-items: center; gap: 18px; background: rgba(11,9,7,0.92); padding: 16px 28px;
    border: 2px solid var(--stroke);
  }
  .p-badge-counter .pill { background: var(--accent); color: var(--bg); font-family: var(--mono); font-size: 30px; font-weight: 700; padding: 8px 14px; }
  .p-badge-counter .txt { font-family: var(--display); font-size: 68px; font-weight: 900; text-transform: uppercase; }

  .p-redacted-reveal {
    background: rgba(11,9,7,0.90); padding: 18px 32px;
    font-family: var(--display); font-size: 76px; font-weight: 900; text-transform: uppercase;
  }
  .p-redacted-reveal .mask { display: inline-block; position: relative; padding: 0 10px; color: var(--accent); }
  .p-redacted-reveal .bar { position: absolute; inset: 0; background: var(--accent); transform-origin: right center; }

  .p-side-rail-quote {
    border-left: 10px solid var(--accent); padding: 8px 0 8px 26px; text-align: left;
    background: rgba(11,9,7,0.84); padding-right: 28px;
    font-family: var(--body); font-size: 50px; font-weight: 700; line-height: 1.15;
  }
  .p-side-rail-quote .act { color: var(--accent); }

  .p-kinetic-tilt {
    transform: rotate(-2deg); background: rgba(11,9,7,0.92); border: 3px solid var(--accent); padding: 18px 34px;
    font-family: var(--display); font-size: 78px; font-weight: 900; text-transform: uppercase;
  }
  .p-kinetic-tilt .act { color: var(--accent); }

  .p-tape-label {
    background: var(--text); color: var(--bg); padding: 16px 32px;
    font-family: var(--display); font-size: 74px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.03em;
    box-shadow: 0 10px 26px rgba(0,0,0,0.65);
  }
  .p-tape-label .act { background: var(--bg); color: var(--accent); padding: 0 12px; }

  .p-blueprint-callout {
    background: rgba(14, 34, 58, 0.90); border: 2px solid var(--accent); padding: 20px 30px;
    font-family: var(--mono); font-size: 40px; font-weight: 700; color: #eef7ff; text-transform: uppercase;
  }
  .p-blueprint-callout .act { color: var(--accent); }

  .p-double-deck {
    background: rgba(11,9,7,0.90); padding: 18px 34px; display: flex; flex-direction: column; gap: 6px;
  }
  .p-double-deck .top { font-family: var(--mono); font-size: 24px; color: var(--muted); letter-spacing: 0.14em; text-transform: uppercase; }
  .p-double-deck .bot { font-family: var(--display); font-size: 76px; font-weight: 900; text-transform: uppercase; color: var(--text); }
  .p-double-deck .act { color: var(--accent); }

  .p-focus-blur-in {
    font-family: var(--display); font-size: 86px; font-weight: 900; text-transform: uppercase;
    text-shadow: 0 6px 24px rgba(0,0,0,0.9);
  }
  .p-focus-blur-in .act { color: var(--accent); }

  .p-stamp-drop {
    background: var(--accent); color: var(--bg); padding: 18px 36px;
    font-family: var(--display); font-size: 84px; font-weight: 900; text-transform: uppercase;
    box-shadow: 0 12px 30px rgba(0,0,0,0.7);
  }
</style>
</head>
<body>
<div class="stage" data-composition-id="aigent-caption-showcase" data-width="${width}" data-height="${height}" data-duration="${duration}" data-fps="${fps}">
  <div class="hud">
    ${title ? `<div class="title-tag">${escapeHtml(title)}</div>` : ''}
    ${showCounter ? `<div class="counter-row"><span class="counter-num" id="cnum">01/${String(presets.length).padStart(2, '0')}</span><span class="counter-name" id="cname"></span></div>` : ''}
  </div>
  <div class="cap-zone"><div class="cap" id="cap"></div></div>
</div>
<script>
  const SCHEDULE = ${JSON.stringify(schedule)};
  const cap = document.getElementById('cap');
  const cnum = document.getElementById('cnum');
  const cname = document.getElementById('cname');
  const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  window.render = function(t) {
    const item = SCHEDULE.find(x => t >= x.start && t < x.end) || SCHEDULE[SCHEDULE.length - 1];
    const local = Math.max(0, t - item.start);
    const dur = Math.max(0.1, item.end - item.start);
    const prog = Math.min(1, local / dur);
    const ease = x => 1 - Math.pow(1 - Math.max(0, Math.min(1, x)), 3);
    const inP = ease(local / 0.14);

    const number = String(item.index).padStart(2, '0');
    if (cnum) cnum.textContent = number + '/' + String(item.total).padStart(2, '0');
    if (cname) cname.textContent = item.name;

    const words = item.words;
    const actIdx = Math.min(words.length - 1, Math.floor(prog * words.length));
    const joined = words.map((w, i) => i === actIdx ? '<span class="act">' + escH(w) + '</span>' : '<span class="' + (i < actIdx ? 'dim' : '') + '">' + escH(w) + '</span>').join(' ');

    cap.className = 'cap p-' + item.id;
    cap.style.filter = 'none';
    cap.style.transform = 'none';
    cap.style.opacity = String(inP);

    if (item.id === 'one-word-slam') {
      cap.innerHTML = '<span class="act">' + escH(words[actIdx]) + '</span>';
      const sc = 0.84 + 0.16 * ease((local % (dur / words.length)) / 0.10);
      cap.style.transform = 'scale(' + sc.toFixed(3) + ')';
    } else if (item.id === 'typewriter-mono') {
      const full = words.join(' ');
      const chars = Math.max(1, Math.floor(full.length * Math.min(1, prog * 1.25)));
      cap.innerHTML = escH(full.slice(0, chars)) + '<span class="cur"></span>';
    } else if (item.id === 'news-lower-third') {
      cap.innerHTML = '<div class="eyebrow">AIGENT STUDIO · PRESET ' + number + '</div><div class="main">' + joined + '</div>';
    } else if (item.id === 'stacked-impact') {
      cap.innerHTML = words.map((w, i) => '<div class="' + (i === actIdx ? 'act' : '') + '">' + escH(w) + '</div>').join('');
    } else if (item.id === 'terminal-prompt') {
      cap.innerHTML = '<span class="prompt">$</span>' + escH(words.join(' ').toLowerCase());
    } else if (item.id === 'badge-counter') {
      cap.innerHTML = '<span class="pill">' + number + '</span><span class="txt">' + joined + '</span>';
    } else if (item.id === 'redacted-reveal') {
      const wipe = Math.max(0, 1 - ease(local / 0.35));
      cap.innerHTML = words.map((w, i) => i === actIdx ? '<span class="mask">' + escH(w) + '<span class="bar" style="transform:scaleX(' + wipe.toFixed(3) + ')"></span></span>' : escH(w)).join(' ');
    } else if (item.id === 'double-deck') {
      cap.innerHTML = '<div class="top">PRESET ' + number + ' · ' + escH(item.category) + '</div><div class="bot">' + joined + '</div>';
    } else if (item.id === 'kinetic-slide-up') {
      cap.innerHTML = joined;
      cap.style.transform = 'translateY(' + ((1 - inP) * 28).toFixed(1) + 'px)';
    } else if (item.id === 'focus-blur-in') {
      cap.innerHTML = joined;
      cap.style.filter = 'blur(' + ((1 - inP) * 10).toFixed(1) + 'px)';
    } else if (item.id === 'stamp-drop') {
      cap.innerHTML = escH(words.join(' '));
      cap.style.transform = 'scale(' + (1.14 - 0.14 * inP).toFixed(3) + ')';
    } else {
      cap.innerHTML = joined;
    }
  };
  window.render(0.2);
  window.READY = true;
</script>
</body>
</html>`;

  return {
    name: 'aigent-caption-showcase',
    aspect,
    width,
    height,
    duration,
    fps,
    transparent: true,
    presets: presets.map(p => ({ id: p.id, name: p.name, category: p.category })),
    html,
  };
}
