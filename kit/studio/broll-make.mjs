// Agent-made b-roll: cards drawn from words, rendered on this computer with headless Chrome to a short mp4.
//   chart     { title, bars: [{ label, value }], unit }          bars grow in
//   counter   { from, to, prefix, suffix, label }                a number counts up
//   quote     { text, author }                                   a pull quote
//   code      { code, lang, title }                              a code card
//   terminal  { lines: ["$ npm i", "added 12 packages"], title } lines type in
//   html      { html, css }                                      your own HTML and CSS scene (no scripts, no network)
//   kinetic   { words: [1 to 4], emphasis, style: stack | slam | type }   big key words, one after another
//   list      { title, items: [2 to 6], at: [seconds], numbered }         rows build one by one
//   icon      { icon, label, sub, strokeWidth }                  an icon draws on, the label pops (ids: kit/icons/map.json, or lucide:<name> from find_icon)
//   diagram   { nodes: [2 to 4], shape: chain | cycle | fork, icons }     boxes joined by arrows (icons take the same ids)
//   versus    { left: { label, value }, right: { label, value }, win }    two sides, a strike on the losing one
//   mockup    { frame: browser | phone | chat | search, title, lines, typed }   a drawn window
//   emoji     { emoji, count: 1 | 3 | burst }                    an emoji pops or bursts (ids: kit/emoji/map.json)
//   headline  { kicker, text, date }                             a news-style card, 9 words or fewer, in your own words
//   still     { file, move: push | pull | pan-left | pan-right } a slow move on a picture on this computer (ffmpeg, no Chrome)
// Every kind also takes seconds (1 to 8, default 3), aspect (9:16, 16:9, 1:1), theme (dark, light) and accent (#hex).
// Its colors and fonts are the reel's (kit/look.cjs paint); a card has none of its own. accent is for the one card that has to be different.
// The page runs with JavaScript off and every request blocked except data: URLs, so a scene cannot reach anything.
// Each frame sets every CSS animation to its time and takes a screenshot, so motion is exact at 24 fps.
import { mkdirSync, rmSync, readFileSync, existsSync, statSync, writeFileSync } from 'fs';
import { execFileSync, spawnSync } from 'child_process';
import { join, dirname, extname } from 'path';
import { fileURLToPath } from 'url';
import { tmpdir } from 'os';
import { randomBytes } from 'crypto';
import { createRequire } from 'module';
import { findChrome } from '../chrome.mjs';
import { pageWords } from '../scene-words.mjs';
import LK from '../look.cjs';
import RouteMap from '../route-map.cjs';

const require = createRequire(import.meta.url), INK = require('../text-ink.cjs'), N = require('../names.cjs'), LUCIDE = require('../lucide/index.cjs');
export const KINDS = ['chart', 'counter', 'quote', 'code', 'terminal', 'html', 'kinetic', 'list', 'icon', 'diagram', 'versus', 'mockup', 'emoji', 'headline', 'still', 'map'];
const KIT = join(dirname(fileURLToPath(import.meta.url)), '..');
const bad = m => Object.assign(new Error(m), { code: 400 });
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (v, d) => (Number.isFinite(+v) ? +v : d);
const SIZES = { '9:16': [540, 960], '16:9': [960, 540], '1:1': [720, 720] };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// a bundled drawing by id: kit/icons (Tabler Icons, MIT) or kit/emoji (Fluent Emoji, MIT)
function svgOf(dir, id, { strokeWidth } = {}) {
  const lucide = dir === 'icons' && /^lucide:/.test(String(id));
  if (lucide) { // a Lucide icon (ISC) by name: it has no file in the kit, it comes from the lucide-static package
    const name = id.slice(7);
    if (!LUCIDE.exists(name)) throw bad(`icon: Lucide has no icon called "${name.slice(0, 30)}" (find_icon searches them)`);
    try { return LUCIDE.svg(name, { strokeWidth }).replace(/ xmlns="[^"]*"/, ''); } catch (e) { throw bad('icon: ' + e.message); }
  }
  const what = dir === 'icons' ? 'icon' : 'emoji', f = join(KIT, dir, `${id}.svg`);
  if (!/^[a-z0-9-]+$/.test(String(id || '')) || !existsSync(f)) throw bad(`${what}: no ${what} called "${String(id).slice(0, 30)}" (the ids are in kit/${dir}/map.json)`);
  const svg = readFileSync(f, 'utf8').trim();
  return dir === 'icons' ? svg.replace(/ xmlns="[^"]*"/, '') : svg; // an icon goes in inline; an emoji is a data: picture and needs its namespace
}
// 2 to 6 short lines from an array (or text, one a line)
function rows(v, lo, hi, what) {
  const a = (Array.isArray(v) ? v : String(v || '').split('\n')).map(x => String(x == null ? '' : x).trim()).filter(Boolean);
  if (a.length < lo || a.length > hi) throw bad(what); return a;
}
const MOVES = ['push', 'pull', 'pan-left', 'pan-right'], STILL_EXT = { '.jpg': 'jpeg', '.jpeg': 'jpeg', '.png': 'png', '.webp': 'webp' };
function stillOf(s) {
  const file = String(s.file || ''), ext = STILL_EXT[extname(file).toLowerCase()];
  if (!ext || !existsSync(file) || !statSync(file).isFile()) throw bad('still: file (a jpg, png or webp picture on this computer)');
  if (statSync(file).size > 25e6) throw bad('still: the picture is over 25 MB');
  if (s.move != null && !MOVES.includes(s.move)) throw bad(`still: move: ${MOVES.join(', ')}`);
  return { file, ext, move: s.move || 'push' };
}
// a still into a short clip with a slow move, so a picture can sit in the lane like video
export function stillClip(file, out, { seconds = 4, move = 'push', aspect = '9:16' } = {}) {
  const [w, h] = aspect === '16:9' ? [1920, 1080] : aspect === '1:1' ? [1080, 1080] : [1080, 1920], n = Math.round(seconds * 24);
  const z = move === 'pull' ? `1.08-0.08*on/${n}` : move === 'push' ? `1+0.08*on/${n}` : '1.08';
  const x = move === 'pan-right' ? `(iw-iw/zoom)*on/${n}` : move === 'pan-left' ? `(iw-iw/zoom)*(1-on/${n})` : 'iw/2-(iw/zoom/2)';
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-loop', '1', '-framerate', '24', '-t', String(seconds), '-i', file, '-vf', `scale=${Math.round(w * 1.1)}:${Math.round(h * 1.1)}:force_original_aspect_ratio=increase,crop=${Math.round(w * 1.1)}:${Math.round(h * 1.1)},zoompan=z='${z}':x='${x}':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=24,format=yuv420p`, '-c:v', 'libx264', '-crf', '20', '-an', out], { stdio: 'ignore' });
  if (r.status !== 0) throw Object.assign(new Error('could not turn the picture into a clip (ffmpeg)'), { code: 500 }); return out;
}

export function titleOf(spec) {
  const s = spec || {};
  if (s.kind === 'map') return 'Route: ' + (s.stops || []).map(p => p.label).join(' to ');
  if (s.kind === 'chart') return `Chart: ${s.title || (s.bars || []).map(b => b.label).join(', ')}`.slice(0, 70);
  if (s.kind === 'counter') return `Counter: ${s.prefix || ''}${s.to}${s.suffix || ''} ${s.label || ''}`.trim().slice(0, 70);
  if (s.kind === 'quote') return `Quote: ${String(s.text || '').slice(0, 50)}`;
  if (s.kind === 'code') return `Code: ${s.title || s.lang || 'snippet'}`;
  if (s.kind === 'terminal') return `Terminal: ${String((s.lines || [])[0] || '').slice(0, 50)}`;
  const t = { kinetic: () => `Key words: ${[].concat(s.words || []).join(' ')}`, list: () => `List: ${s.title || [].concat(s.items || []).join(', ')}`, icon: () => `Icon: ${s.label || s.icon}`, diagram: () => `Diagram: ${[].concat(s.nodes || []).join(' to ')}`,
    versus: () => `Versus: ${(s.left || {}).label || s.left} vs ${(s.right || {}).label || s.right}`, mockup: () => `Mockup: ${s.title || [].concat(s.lines || [])[0] || s.frame}`, emoji: () => `Emoji: ${s.emoji}`, headline: () => `Headline: ${s.text}`, still: () => 'Picture with a slow move' }[s.kind];
  if (t) return String(t()).slice(0, 70);
  return 'HTML scene';
}
// the reel's own faces, inside the page (it loads nothing): the big words in one, the rest in the other
const facesCss = f => (f && f.hero ? [['big', f.hero], ['rest', f.small || f.hero]].map(([n, x]) => `@font-face{font-family:look-${n};src:url(data:font/ttf;base64,${readFileSync(x.file).toString('base64')});font-weight:100 900${x.width ? `;font-stretch:${x.width}%` : ''}${x.size ? `;size-adjust:${x.size}%` : ''}}`).join('') + 'body{font-family:look-rest,sans-serif}h1,.k,.n,.hl,.lb,.vc b,blockquote{font-family:look-big,sans-serif}' : '');
// paint: the colors and fonts of the reel (kit/look.cjs paint), plain ones when there is none yet
// names: the names of the video as the person writes them (kit/studio/names.mjs). Where a card sets words in capitals they stay as they are
export function html(spec, paint = LK.paint(), names = []) {
  const s = spec || {}; if (!KINDS.includes(s.kind)) throw bad(`kind: ${KINDS.join(', ')}`);
  const P = paint.cards[s.theme === 'light' ? 'light' : 'dark'], W = paint.cards.dark /* a code window is dark on both */, { fg, bg, muted } = P;
  const own = /^#[0-9a-f]{3,8}$/i.test(String(s.accent || '')) ? s.accent : null, accent = own || P.accent, ink = LK.inkOn(accent), faces = facesCss(paint.faces);
  const secs = Math.max(1, Math.min(8, num(s.seconds, 3)));
  let body = '', css = '';
  if (s.kind === 'chart') {
    const bars = (Array.isArray(s.bars) ? s.bars : []).slice(0, 8).map(b => ({ label: String(b.label || '').slice(0, 24), value: num(b.value, 0) }));
    if (!bars.length) throw bad('chart: bars: [{ label, value }]');
    const max = Math.max(...bars.map(b => Math.abs(b.value)), 1e-9), unit = esc(s.unit || '');
    body = `<h1>${esc(s.title || '')}</h1><div class="bars">${bars.map((b, i) => `<div class="row"><span class="l">${esc(b.label)}</span><span class="track"><i style="--w:${(Math.abs(b.value) / max * 100).toFixed(1)}%;animation-delay:${(0.15 + i * 0.12).toFixed(2)}s"></i></span><b style="animation-delay:${(0.5 + i * 0.12).toFixed(2)}s">${esc(b.value)}${unit}</b></div>`).join('')}</div>`;
    css = `h1{font-size:6vmin;margin:0 0 6vmin}.bars{display:flex;flex-direction:column;gap:4.4vmin;width:100%}.row{display:grid;grid-template-columns:28% 1fr auto;align-items:center;gap:3vmin;font-size:4.2vmin}.l{color:${muted}}
      .track{height:5vmin;background:${P.track};border-radius:1vmin;overflow:hidden}.track i{display:block;height:100%;width:var(--w);background:${accent};border-radius:1vmin;transform-origin:left;transform:scaleX(0);animation:grow .8s cubic-bezier(.2,.8,.2,1) forwards}
      b{opacity:0;animation:in .4s ease forwards}@keyframes grow{to{transform:scaleX(1)}}@keyframes in{to{opacity:1}}`;
  } else if (s.kind === 'counter') {
    const from = Math.round(num(s.from, 0)), to = Math.round(num(s.to, NaN)); if (!Number.isFinite(to)) throw bad('counter: to (a whole number)');
    body = `<div class="n"><span class="p">${esc(s.prefix || '')}</span><span class="c"></span><span class="p">${esc(s.suffix || '')}</span></div><div class="lab">${esc(s.label || '')}</div>`;
    css = `@property --n{syntax:'<integer>';initial-value:0;inherits:false}.c{--n:${from};counter-reset:n var(--n);animation:count ${Math.max(0.6, secs * 0.6).toFixed(2)}s cubic-bezier(.2,.7,.2,1) .15s forwards}.c::after{content:counter(n)}
      @keyframes count{from{--n:${from}}to{--n:${to}}}.n{font-size:${String(Math.abs(to)).length > 6 ? 13 : 18}vmin;font-weight:800;color:${accent};letter-spacing:-.02em;font-variant-numeric:tabular-nums}.lab{font-size:5vmin;color:${muted};margin-top:2vmin;text-align:center}`;
  } else if (s.kind === 'quote') {
    if (!String(s.text || '').trim()) throw bad('quote: text');
    body = `<blockquote>${esc(String(s.text).slice(0, 220))}</blockquote>${s.author ? `<cite>${esc(s.author)}</cite>` : ''}`;
    css = `blockquote{font-size:${String(s.text).length > 120 ? 5.4 : 7}vmin;line-height:1.25;margin:0;font-weight:700;border-left:1.4vmin solid ${accent};padding-left:4vmin;opacity:0;transform:translateY(3vmin);animation:up .7s ease forwards .1s}
      cite{display:block;margin-top:5vmin;font-size:4vmin;color:${muted};font-style:normal;opacity:0;animation:up .6s ease forwards .6s}@keyframes up{to{opacity:1;transform:none}}`;
  } else if (s.kind === 'code') {
    if (!String(s.code || '').trim()) throw bad('code: code');
    const lines = String(s.code).split('\n').slice(0, 16);
    body = `<div class="win"><div class="bar"><i></i><i></i><i></i><span>${esc(s.title || s.lang || '')}</span></div><pre>${lines.map((l, i) => `<div class="ln" style="animation-delay:${(0.1 + i * 0.08).toFixed(2)}s"><em>${i + 1}</em>${esc(l) || ' '}</div>`).join('')}</pre></div>`;
    css = `.win{width:100%;background:${W.code};border-radius:2vmin;overflow:hidden;box-shadow:0 2vmin 6vmin #0008}.bar{display:flex;gap:1.4vmin;align-items:center;padding:2.4vmin 3vmin;background:${W.bar}}.bar i{width:2.2vmin;height:2.2vmin;border-radius:50%;background:${W.dots[0]}}.bar i:nth-child(2){background:${W.dots[1]}}.bar i:nth-child(3){background:${W.dots[2]}}
      .bar span{margin-left:2vmin;color:${W.muted};font:3vmin ui-monospace,monospace}pre{margin:0;padding:3vmin;font:4vmin/1.45 'JetBrains Mono',ui-monospace,Menlo,monospace;color:${W.codeText};white-space:pre-wrap;word-break:break-word}.ln{opacity:0;animation:in .25s ease forwards}.ln em{color:${W.nums};font-style:normal;display:inline-block;width:6vmin}@keyframes in{to{opacity:1}}`;
  } else if (s.kind === 'terminal') {
    const lines = (Array.isArray(s.lines) ? s.lines : String(s.lines || '').split('\n')).map(String).filter(Boolean).slice(0, 12); if (!lines.length) throw bad('terminal: lines');
    const fs = Math.min(4.4, 76 / (0.62 * Math.max(...lines.map(l => l.length)))).toFixed(2); let t = 0.2; const per = Math.max(0.25, (secs * 0.7) / lines.length);
    body = `<div class="win"><div class="bar"><span>${esc(s.title || 'terminal')}</span></div><div class="tx">${lines.map(l => { const cmd = /^\s*[$>#]/.test(l), d = t; t += cmd ? per * 1.2 : per * 0.5;
      return `<div class="ln${cmd ? ' cmd' : ''}" style="--c:${Math.max(1, l.length)};animation-delay:${d.toFixed(2)}s;animation-duration:${cmd ? (per).toFixed(2) : '0.05'}s">${esc(l)}</div>`; }).join('')}</div></div>`;
    css = `.win{width:100%;background:${W.term};border:.3vmin solid ${W.line};border-radius:2vmin;overflow:hidden}.bar{padding:2vmin 3vmin;background:${W.panel};color:${W.muted};font:3vmin ui-monospace,monospace}.tx{padding:3vmin;font:${fs}vmin/1.5 'JetBrains Mono',ui-monospace,Menlo,monospace;color:${W.termText}}
      .ln{white-space:pre;overflow:hidden;width:0;animation-name:type;animation-fill-mode:forwards;animation-timing-function:steps(var(--c))}.cmd{color:${own || W.accent}}@keyframes type{to{width:calc(var(--c) * 1ch)}}`;
  } else if (s.kind !== 'html') {
    ({ body, css } = drawn(s, { P, accent, ink, secs, names }));
  } else {
    if (!String(s.html || '').trim()) throw bad('html: html (and css)');
    if (/<script|javascript:|\son\w+\s*=/i.test(String(s.html))) throw bad('html: no scripts (the scene renders with JavaScript off)');
    return `<!doctype html><html><head><meta charset="utf-8"><style>${INK.css}html,body{margin:0;width:100%;height:100%;background:${bg};color:${fg};font-family:${P.font};overflow:hidden}${faces}${String(s.css || '').replace(/<\/style/gi, '')}</style></head><body>${String(s.html).slice(0, 20000)}</body></html>`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><style>${INK.css}html,body{margin:0;width:100%;height:100%;background:${bg};color:${fg};font-family:${P.font};overflow:hidden}
    body{display:flex;flex-direction:column;justify-content:center;align-items:center;padding:0 8vmin;box-sizing:border-box}${css}${faces}</style></head><body>${body}</body></html>`;
}
// The animated built-ins of the B-roll brain (kit/brain.cjs): HTML and CSS only, every word escaped, no script and
// nothing loaded from anywhere (bundled drawings go in inline or as data: URLs). Returns { body, css }.
function drawn(s, { P, accent, ink, secs, names = [] }) {
  if (s.kind === 'map') return RouteMap.draw(s.stops, accent, esc);
  const caps = t => N.html(t, N.list(names), esc); // words the card sets in capitals
  const { fg, muted, panel, line } = P, KF = '@keyframes in{to{opacity:1}}@keyframes pop{to{opacity:1;transform:none}}@keyframes growx{to{transform:scaleX(1)}}@keyframes wipe{to{clip-path:inset(0)}}';
  const d = x => `animation-delay:${(+x).toFixed(2)}s`;
  if (s.kind === 'kinetic') {
    const words = rows(Array.isArray(s.words) ? s.words : String(s.words || '').split(/\s+/), 1, 4, 'kinetic: words (1 to 4 key words)').map(w => w.slice(0, 18));
    if (s.style != null && !['stack', 'slam', 'type'].includes(s.style)) throw bad('kinetic: style: stack, slam or type');
    const style = s.style || 'stack', em = Number.isInteger(s.emphasis) && words[s.emphasis] ? s.emphasis : words.reduce((b, w, i) => (w.length > words[b].length ? i : b), 0);
    const fs = Math.min(24, 80 / (0.68 * Math.max(...words.map(w => w.length)))).toFixed(1), step = Math.min(0.45, secs * 0.5 / words.length);
    return { body: `<div class="k ${style}">${words.map((w, i) => `<div class="w${i === em ? ' em' : ''}" style="--c:${w.length};${d(0.1 + i * step)}">${caps(w)}</div>`).join('')}</div>`,
      css: `.k{display:flex;flex-direction:column;align-items:center;gap:1.4vmin;font-size:${fs}vmin;font-weight:900;line-height:1;text-transform:uppercase;letter-spacing:-.02em}.em{color:${accent}}
      .stack .w{opacity:0;transform:translateY(60%);animation:pop .45s cubic-bezier(.2,.9,.2,1.2) forwards}.slam .w{opacity:0;transform:scale(2.6);animation:pop .28s cubic-bezier(.3,0,.2,1) forwards}
      .type .w{clip-path:inset(0 100% 0 0);animation:wipe .4s steps(var(--c)) forwards}${KF}` };
  }
  if (s.kind === 'list') {
    const items = rows(s.items, 2, 6, 'list: items (2 to 6)').map(x => x.slice(0, 60)), n = items.length;
    const at = items.map((_, i) => clamp(Array.isArray(s.at) && Number.isFinite(+s.at[i]) ? +s.at[i] : 0.2 + i * secs * 0.7 / n, 0, secs - 0.4));
    return { body: `${s.title ? `<h1>${esc(String(s.title).slice(0, 60))}</h1>` : ''}<div class="li">${items.map((x, i) => `<div class="r" style="${d(at[i])}"><b>${s.numbered ? i + 1 : ''}</b><span>${esc(x)}</span></div>`).join('')}</div>`,
      css: `h1{font-size:6vmin;margin:0 0 5vmin;align-self:flex-start}.li{display:flex;flex-direction:column;gap:3.4vmin;width:100%}.r{display:flex;align-items:center;gap:3.5vmin;font-size:${n > 4 ? 5 : 6}vmin;font-weight:700;opacity:0;transform:translateX(-8vmin);animation:pop .45s cubic-bezier(.2,.8,.2,1) forwards}
      .r b{flex:none;width:8vmin;height:8vmin;border-radius:2vmin;background:${accent};color:${ink};display:grid;place-items:center;font-size:4.6vmin}.r b:empty{width:3.2vmin;height:3.2vmin;border-radius:50%}${KF}` };
  }
  if (s.kind === 'icon') {
    const svg = svgOf('icons', s.icon, { strokeWidth: s.strokeWidth }), label = String(s.label || '').trim(); if (!label) throw bad('icon: label');
    return { body: `<div class="ic">${svg}</div><div class="lb">${esc(label.slice(0, 40))}</div>${s.sub ? `<div class="sb">${esc(String(s.sub).slice(0, 60))}</div>` : ''}`,
      css: `.ic{width:40vmin;height:40vmin;color:${accent}}.ic svg{width:100%;height:100%}.ic path{stroke-dasharray:120;stroke-dashoffset:120;animation:draw 1.1s ease-out .1s forwards}
      .lb{font-size:9vmin;font-weight:800;margin-top:4vmin;text-align:center;opacity:0;transform:scale(.6);animation:pop .4s cubic-bezier(.2,.9,.2,1.4) .7s forwards}.sb{font-size:4.6vmin;color:${muted};margin-top:2vmin;text-align:center;opacity:0;animation:in .4s ease 1.1s forwards}@keyframes draw{to{stroke-dashoffset:0}}${KF}${/^lucide:/.test(s.icon) ? '.ic :is(circle,rect,line,polyline,polygon,ellipse){stroke-dasharray:120;stroke-dashoffset:120;animation:draw 1.1s ease-out .1s forwards}' : ''}` };
  }
  if (s.kind === 'diagram') {
    const nodes = rows(s.nodes, 2, 4, 'diagram: nodes (2 to 4 labels)').map(x => x.slice(0, 32)), shape = s.shape || 'chain', icons = Array.isArray(s.icons) ? s.icons : [];
    if (!['chain', 'cycle', 'fork'].includes(shape)) throw bad('diagram: shape: chain, cycle or fork');
    const step = Math.min(0.7, secs * 0.75 / nodes.length);
    const box = i => `<div class="nd" style="${d(0.1 + i * step)}">${icons[i] ? svgOf('icons', icons[i]) : ''}<span>${esc(nodes[i])}</span></div>`, arrow = i => `<i class="ar" style="${d(0.1 + i * step - step * 0.45)}"></i>`;
    const body = shape === 'fork' ? `<div class="dg fork">${box(0)}<div class="fr">${nodes.slice(1).map((_, k) => `<div class="fc">${arrow(k + 1)}${box(k + 1)}</div>`).join('')}</div></div>`
      : `<div class="dg ${shape}">${nodes.map((_, i) => (i ? arrow(i) : '') + box(i)).join('')}${shape === 'cycle' ? `<i class="bk" style="${d(0.1 + nodes.length * step - step * 0.45)}"></i>` : ''}</div>`;
    return { body, css: `.dg{position:relative;display:flex;flex-direction:column;align-items:center;width:100%;box-sizing:border-box}.cycle{padding-right:11vmin}
      .nd{display:flex;align-items:center;justify-content:center;gap:2vmin;min-width:46vmin;max-width:100%;box-sizing:border-box;padding:3.4vmin 4vmin;border:.6vmin solid ${accent};border-radius:2.4vmin;background:${panel};font-size:5.4vmin;font-weight:700;text-align:center;opacity:0;transform:scale(.8);animation:pop .4s cubic-bezier(.2,.9,.2,1.3) forwards}.nd svg{width:7vmin;height:7vmin;flex:none;color:${accent}}
      .ar{display:block;width:.8vmin;height:6vmin;background:${muted};margin:1vmin 0 3.4vmin;position:relative;transform-origin:top;transform:scaleY(0);animation:pop .3s ease-out forwards}.ar::after{content:'';position:absolute;left:50%;bottom:-2.2vmin;margin-left:-1.8vmin;border:1.8vmin solid transparent;border-top:2.4vmin solid ${muted};border-bottom:0}
      .bk{position:absolute;right:1vmin;top:6vmin;bottom:6vmin;width:7vmin;border:.8vmin solid ${muted};border-left:0;border-radius:0 5vmin 5vmin 0;opacity:0;animation:in .4s ease forwards}.bk::after{content:'';position:absolute;left:-2.4vmin;top:-2.2vmin;border:1.8vmin solid transparent;border-right:2.4vmin solid ${muted};border-left:0}
      .fr{display:flex;gap:3vmin;width:100%;justify-content:center}.fc{display:flex;flex-direction:column;align-items:center;flex:1;min-width:0}.fork .fc .nd{min-width:0;width:100%;font-size:4.2vmin;padding:3vmin 2vmin}${KF}` };
  }
  if (s.kind === 'versus') {
    const side = (v, what) => { const o = v && typeof v === 'object' ? v : { label: v }; if (!String(o.label || '').trim()) throw bad(`versus: ${what}: { label, value }`); return { label: String(o.label).slice(0, 28), value: o.value == null ? '' : String(o.value).slice(0, 12) }; };
    const L = side(s.left, 'left'), R = side(s.right, 'right'); if (s.win != null && !['left', 'right'].includes(s.win)) throw bad('versus: win: left, right or null');
    const col = (o, k) => `<div class="vc ${k}${s.win ? (s.win === k ? ' win' : ' lose') : ''}">${o.value ? `<b>${esc(o.value)}</b>` : ''}<span>${esc(o.label)}</span></div>`;
    return { body: `<div class="vs">${col(L, 'left')}<em>VS</em>${col(R, 'right')}</div>`,
      css: `.vs{display:flex;flex-direction:column;align-items:stretch;width:100%}.vc{position:relative;padding:7vmin 4vmin;border-radius:3vmin;background:${panel};border:.6vmin solid ${line};text-align:center;opacity:0;animation:pop .5s cubic-bezier(.2,.9,.2,1.1) forwards}.left{transform:translateX(-30vmin)}.right{transform:translateX(30vmin);animation-delay:.15s}
      .vc b{display:block;font-size:13vmin;font-weight:900;color:${accent};line-height:1.1}.vc span{font-size:6.4vmin;font-weight:800}
      em{align-self:center;z-index:1;margin:-3vmin 0;width:13vmin;height:13vmin;border-radius:50%;background:${accent};color:${ink};display:grid;place-items:center;font-size:5vmin;font-weight:900;font-style:normal;transform:scale(0);animation:pop .35s cubic-bezier(.2,.9,.2,1.5) .45s forwards}
      .win::before{content:'';position:absolute;inset:-.6vmin;border:1vmin solid ${accent};border-radius:3vmin;opacity:0;animation:in .4s ease 1.1s forwards}.lose::after{content:'';position:absolute;left:10%;right:10%;top:50%;height:1vmin;border-radius:1vmin;background:${P.lose};transform:scaleX(0);transform-origin:left;animation:growx .4s ease-out 1.1s forwards}
      .lose span,.lose b{animation:dim .4s ease 1.1s forwards}@keyframes dim{to{opacity:.45}}${KF}` };
  }
  if (s.kind === 'mockup') {
    if (!['browser', 'phone', 'chat', 'search'].includes(s.frame)) throw bad('mockup: frame: browser, phone, chat or search');
    const lines = rows(s.lines, 1, 6, 'mockup: lines (1 to 6)').map(x => x.slice(0, 70)), title = esc(String(s.title || '').slice(0, 40)), per = Math.min(0.7, secs * 0.7 / lines.length);
    const row = (x, i, cls = '') => `<div class="ln ${s.typed ? 'ty' : 'fd'} ${cls}" style="--c:${x.length};${d(0.25 + i * per)};animation-duration:${(per * 0.8).toFixed(2)}s">${esc(x)}</div>`;
    const body = s.frame === 'browser' ? `<div class="win"><div class="bar"><i></i><i></i><i></i><span>${title}</span></div><div class="pg">${lines.map((x, i) => row(x, i, i ? '' : 'h')).join('')}</div></div>`
      : s.frame === 'phone' ? `<div class="ph"><u></u>${title ? `<div class="tt">${title}</div>` : ''}${lines.map((x, i) => row(x, i, 'pr')).join('')}</div>`
      : s.frame === 'chat' ? `<div class="ct">${title ? `<div class="tt">${title}</div>` : ''}${lines.map((x, i) => `<div class="bb${i % 2 ? ' me' : ''}" style="${d(0.25 + i * per)}">${esc(x)}</div>`).join('')}</div>`
      : `<div class="sr"><div class="sb">${svgOf('icons', 'search')}${row(lines[0], 0)}</div>${lines.slice(1).map((x, i) => `<div class="rs" style="${d(0.25 + (i + 1) * per)}">${esc(x)}<u></u></div>`).join('')}</div>`;
    return { body, css: `.win{width:100%;background:${panel};border:.3vmin solid ${line};border-radius:2.4vmin;overflow:hidden;box-shadow:0 2vmin 6vmin #0005}.bar{display:flex;gap:1.4vmin;align-items:center;padding:2.4vmin 3vmin;background:${P.bar}}.bar i{width:2.2vmin;height:2.2vmin;border-radius:50%;background:${P.dots[0]}}.bar i:nth-child(2){background:${P.dots[1]}}.bar i:nth-child(3){background:${P.dots[2]}}
      .bar span{flex:1;margin-left:2vmin;padding:1vmin 2.4vmin;border-radius:5vmin;background:${P.field};color:${muted};font-size:3vmin}.pg{padding:5vmin 4vmin 6vmin;display:flex;flex-direction:column;align-items:flex-start;gap:3vmin}
      .ln{font-size:4.6vmin;font-weight:600;max-width:100%}.ln.h{font-size:6.6vmin;font-weight:800}.ty{clip-path:inset(0 100% 0 0);animation-name:wipe;animation-fill-mode:forwards;animation-timing-function:steps(var(--c))}.fd{opacity:0;animation-name:in;animation-fill-mode:forwards}
      .ph{width:62vmin;min-height:104vmin;box-sizing:border-box;padding:9vmin 4vmin 5vmin;border:1.2vmin solid ${P.edge};border-radius:8vmin;background:${panel};display:flex;flex-direction:column;gap:2.6vmin;position:relative}.ph>u{position:absolute;top:2.4vmin;left:50%;width:18vmin;height:3vmin;margin-left:-9vmin;border-radius:3vmin;background:${P.edge}}
      .tt{font-size:5.4vmin;font-weight:800;margin-bottom:1.5vmin}.pr{padding:3vmin;border-radius:2.4vmin;background:${P.row};font-size:4.2vmin}
      .ct{width:100%;display:flex;flex-direction:column;gap:2.6vmin}.bb{align-self:flex-start;max-width:78%;padding:3vmin 4vmin;border-radius:5vmin 5vmin 5vmin 1.2vmin;background:${P.bubble};font-size:4.8vmin;font-weight:600;opacity:0;transform:scale(.7);transform-origin:left bottom;animation:pop .32s cubic-bezier(.2,.9,.2,1.4) forwards}.bb.me{align-self:flex-end;background:${accent};color:${ink};border-radius:5vmin 5vmin 1.2vmin 5vmin;transform-origin:right bottom}
      .sr{width:100%;display:flex;flex-direction:column;gap:3.4vmin}.sb{display:flex;align-items:center;gap:2.6vmin;padding:3.2vmin 4vmin;border-radius:8vmin;background:${panel};border:.5vmin solid ${accent};box-shadow:0 1.5vmin 5vmin #0004}.sb svg{width:6vmin;height:6vmin;flex:none;color:${muted}}.sb .ln{font-size:5.4vmin}
      .rs{padding:0 4vmin;font-size:4.6vmin;font-weight:700;opacity:0;transform:translateY(2vmin);animation:pop .35s ease forwards}.rs u{display:block;height:1.6vmin;width:70%;margin-top:1.6vmin;border-radius:1vmin;background:${line}}${KF}` };
  }
  if (s.kind === 'emoji') {
    const src = `data:image/svg+xml;base64,${Buffer.from(svgOf('emoji', s.emoji)).toString('base64')}`, count = s.count == null ? 1 : s.count;
    if (![1, 3, 'burst'].includes(count)) throw bad('emoji: count: 1, 3 or burst');
    const body = count === 'burst' ? `<div class="eb">${Array.from({ length: 10 }, (_, i) => { const a = (i * 36 + 18) * Math.PI / 180, r = 30 + (i % 3) * 9;
      return `<img class="fl" alt="" src="${src}" style="--x:${(Math.cos(a) * r).toFixed(1)}vmin;--y:${(Math.sin(a) * r * 1.3).toFixed(1)}vmin;--s:${(0.4 + (i % 4) * 0.1).toFixed(2)};${d(0.12 + (i % 5) * 0.04)}">`; }).join('')}<img class="mid" alt="" src="${src}"></div>`
      : `<div class="er">${Array.from({ length: count }, (_, i) => `<img class="mid" alt="" src="${src}" style="width:${count === 1 ? 52 : 26}vmin;${d(0.05 + i * 0.18)}">`).join('')}</div>`;
    return { body, css: `.eb{position:relative;width:48vmin;height:48vmin}.eb img{position:absolute;inset:0;width:100%;height:100%}.er{display:flex;gap:3vmin}.mid{opacity:0;transform:scale(.2) rotate(-18deg);animation:pop .5s cubic-bezier(.2,.9,.2,1.6) forwards}
      .fl{opacity:0;transform:scale(.2);animation:fly .9s cubic-bezier(.1,.7,.2,1) forwards}@keyframes fly{20%{opacity:1}to{opacity:1;transform:translate(var(--x),var(--y)) scale(var(--s))}}${KF}` };
  }
  if (s.kind === 'headline') {
    const text = String(s.text || '').trim(), wc = text.split(/\s+/).filter(Boolean).length; if (!wc || wc > 9) throw bad('headline: text (9 words or fewer, in your own words)');
    return { body: `${s.kicker ? `<div class="kk">${caps(String(s.kicker).slice(0, 24))}</div>` : ''}<div class="hl">${esc(text.slice(0, 120))}</div><i class="rl"></i>${s.date ? `<div class="dt">${caps(String(s.date).slice(0, 30))}</div>` : ''}`,
      css: `body{align-items:flex-start}.kk{background:${accent};color:${ink};font-size:4vmin;font-weight:800;letter-spacing:.12em;text-transform:uppercase;padding:1.4vmin 3vmin;margin-bottom:4vmin;transform:translateY(-6vmin);opacity:0;animation:pop .35s cubic-bezier(.2,.9,.2,1.3) .05s forwards}
      .hl{font-family:${P.serif};font-size:${text.length > 50 ? 8.4 : 10.5}vmin;font-weight:700;line-height:1.08;clip-path:inset(0 100% 0 0);animation:wipe .7s cubic-bezier(.3,0,.2,1) .3s forwards}
      .rl{display:block;width:100%;height:.8vmin;background:${fg};margin-top:4.5vmin;transform-origin:left;transform:scaleX(0);animation:growx .6s ease-out .7s forwards}.dt{font-size:3.8vmin;color:${muted};margin-top:2.6vmin;letter-spacing:.06em;text-transform:uppercase;opacity:0;animation:in .4s ease 1.1s forwards}${KF}` };
  }
  // still: the page is only the look of it; make() turns the picture into a clip with ffmpeg
  const st = stillOf(s), a = { push: ['scale(1)', 'scale(1.08)'], pull: ['scale(1.08)', 'scale(1)'], 'pan-left': ['scale(1.08) translateX(3.5%)', 'scale(1.08) translateX(-3.5%)'], 'pan-right': ['scale(1.08) translateX(-3.5%)', 'scale(1.08) translateX(3.5%)'] }[st.move];
  return { body: `<img class="st" alt="" src="data:image/${st.ext};base64,${readFileSync(st.file).toString('base64')}">`, css: `body{padding:0}.st{width:100%;height:100%;object-fit:cover;animation:kb ${secs}s linear both}@keyframes kb{from{transform:${a[0]}}to{transform:${a[1]}}}` };
}
// render a card to mp4; resolves { file, seconds }
export async function make(spec, { out, paint = LK.paint(), names = [] } = {}) {
  if (spec && spec.kind === 'still') { const st = stillOf(spec), seconds = Math.max(1, Math.min(8, num(spec.seconds, 3))); return { file: stillClip(st.file, out || join(tmpdir(), `card-${randomBytes(4).toString('hex')}.mp4`), { seconds, move: st.move, aspect: spec.aspect }), seconds }; }
  const page0 = html(spec, paint, names), secs = Math.max(1, Math.min(8, num(spec.seconds, 3))), [w, h] = SIZES[spec.aspect] || SIZES['9:16'];
  const { chromium } = require('playwright-core');
  const dir = join(tmpdir(), 'studio-card-' + randomBytes(4).toString('hex')); mkdirSync(dir, { recursive: true });
  const file = out || join(tmpdir(), `card-${randomBytes(4).toString('hex')}.mp4`);
  // Studio stops when it is told to: Playwright's own SIGTERM handler only closes its browsers, so a Studio stopped while it drew a card ran on with no parent
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-first-run', '--disable-extensions'], handleSIGTERM: false, handleSIGHUP: false });
  try {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, javaScriptEnabled: false, serviceWorkers: 'block', acceptDownloads: false, offline: true });
    await ctx.route('**/*', r => (/^(data|about):/.test(r.request().url()) ? r.continue() : r.abort()));
    const page = await ctx.newPage();
    await page.setContent(page0, { waitUntil: 'load' });
    // a face of the reel is there before the first frame, and one that runs wider than ours is set smaller, so no word leaves the card. A scene of your own
    // has the size you gave it
    if (paint.faces && paint.faces.hero) await page.evaluate(async fit => { await document.fonts.ready; if (!fit) return; for (const a of document.getAnimations()) { a.pause(); a.currentTime = 1e5; } const w = Math.max(...[...document.querySelectorAll('body *')].map(e => e.scrollWidth)); if (w > innerWidth * 0.92) document.body.style.zoom = innerWidth * 0.92 / w; }, spec.kind !== 'html');
    const n = Math.round(secs * 24);
    for (let i = 0; i < n; i++) {
      await page.evaluate(ms => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; } }, (i * 1000) / 24);
      await page.screenshot({ path: join(dir, `${String(i).padStart(4, '0')}.jpg`), type: 'jpeg', quality: 90 });
    }
  } finally { await browser.close(); }
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '24', '-i', join(dir, '%04d.jpg'), '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p', '-c:v', 'libx264', '-crf', '19', '-an', file]);
  rmSync(dir, { recursive: true, force: true });
  return { file, seconds: secs };
}
// A scene over your video (kit/scenes.cjs, overlay.html mode 39): the same renderer as a card, on a clear background,
// to transparent PNG frames. jobs: [{ page, w, h, seconds, dir }] (page: a whole HTML document); one Chrome for all.
// Each frame sets every CSS animation to its time, so motion is exact at fps. Resolves the frame files per job.
export async function sceneFrames(jobs, { fps = 24 } = {}) {
  if (!jobs.length) return [];
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-first-run', '--disable-extensions'], handleSIGTERM: false, handleSIGHUP: false });
  const out = [];
  try {
    for (const j of jobs) {
      const w = Math.max(16, Math.round(j.w)), h = Math.max(16, Math.round(j.h));
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, javaScriptEnabled: false, serviceWorkers: 'block', acceptDownloads: false, offline: true });
      try {
        await ctx.route('**/*', r => (/^(data|about):/.test(r.request().url()) ? r.continue() : r.abort()));
        const page = await ctx.newPage();
        await page.setContent(j.page, { waitUntil: 'load' });
        mkdirSync(j.dir, { recursive: true });
        const n = Math.max(1, Math.round(Math.max(0.4, Math.min(8, +j.seconds || 2)) * fps)), files = [], sets = [], at = [];
        for (let i = 0; i < n; i++) {
          await page.evaluate(ms => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; } }, (i * 1000) / fps);
          const f = join(j.dir, `${String(i).padStart(4, '0')}.png`);
          await page.screenshot({ path: f, type: 'png', omitBackground: true });
          files.push(f);
          const words = JSON.stringify(await page.evaluate(pageWords)), k = sets.indexOf(words); at.push(k < 0 ? sets.push(words) - 1 : k);
        }
        writeFileSync(join(j.dir, 'words.json'), `{"at":${JSON.stringify(at)},"sets":[${sets.join()}]}`); // its words, frame by frame, for the text check (at: which set each frame has)
        out.push(files);
      } finally { await ctx.close(); }
    }
  } finally { await browser.close(); }
  return out;
}
// one still of a scene (the menu tile): the frame at 60% of it, on a dark ground
export async function sceneStill(pageHtml, { w, h, seconds, file }) {
  const { chromium } = require('playwright-core');
  const browser = await chromium.launch({ executablePath: findChrome(), headless: true, args: ['--no-first-run', '--disable-extensions'], handleSIGTERM: false, handleSIGHUP: false });
  try {
    const sc = Math.min(1, 480 / Math.max(w, h)), ctx = await browser.newContext({ viewport: { width: Math.max(16, Math.round(w)), height: Math.max(16, Math.round(h)) }, deviceScaleFactor: sc, javaScriptEnabled: false, offline: true });
    await ctx.route('**/*', r => (/^(data|about):/.test(r.request().url()) ? r.continue() : r.abort()));
    const page = await ctx.newPage();
    await page.setContent(pageHtml.replace('<style>', '<style>html,body{background:#1a1d24!important}'), { waitUntil: 'load' });
    await page.evaluate(ms => { for (const a of document.getAnimations()) { a.pause(); a.currentTime = ms; } }, Math.round((+seconds || 2) * 600));
    await page.screenshot({ path: file, type: 'png' });
  } finally { await browser.close(); }
  return file;
}
