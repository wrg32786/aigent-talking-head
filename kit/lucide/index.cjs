// Lucide icons (ISC) as a library the plugged-in AI picks from: search by name or tag, then draw any icon at any size, color and stroke width.
// The drawings, names and tags come from the lucide-static package (npm install). Nothing here picks an icon; it only finds, draws and credits.
// In:  a search phrase, an icon name, and drawing options { size, color, strokeWidth, fill, absoluteStrokeWidth }
// Out: search() ranked { name, tags, score }, svg() the drawing as text, credit() the storyboard line "Lucide: <name>", exists(), names(), version()
const fs = require('fs');
const path = require('path');

const SOURCE = 'https://lucide.dev/icons/';
const LIMITS = { size: [8, 4096], strokeWidth: [0.25, 4] };
let cache;

function load() {
  if (cache) return cache;
  let root;
  try { root = path.dirname(require.resolve('lucide-static/package.json')); }
  catch { throw new Error('The Lucide icons are not installed. Run npm install in the kit folder (it adds the lucide-static package).'); }
  const tags = JSON.parse(fs.readFileSync(path.join(root, 'tags.json'), 'utf8'));
  const files = new Set(fs.readdirSync(path.join(root, 'icons')).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)));
  const names = Object.keys(tags).filter(n => files.has(n)).sort(); // the current names; older aliases still draw, but are not offered
  const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
  cache = { root, tags, names, set: files, version };
  return cache;
}

const names = () => load().names.slice();
const exists = name => typeof name === 'string' && load().set.has(name);
const version = () => load().version;
const credit = name => 'Lucide: ' + name;

const stem = word => word.replace(/(?:es|s)$/, '');
const words = text => String(text || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

// every word of the phrase should hit the name or a tag (when none has all of them, the closest partial matches come back, marked partial);
// an exact name wins, then name words, then name parts, then tags
function search(query, { limit = 24, offset = 0 } = {}) {
  const { names: all, tags } = load(), want = words(query);
  const scored = all.map(name => {
    const parts = name.split('-'), own = tags[name] || [], tagText = own.join(' ').toLowerCase(), tagWords = words(tagText);
    let score = 0, matched = 0;
    for (const w of want) {
      const s = stem(w);
      const hit = name === w ? 100 : parts.includes(w) ? 40 : parts.some(p => stem(p) === s) ? 30 : name.includes(w) ? 6
        : tagWords.includes(w) ? 12 : tagWords.some(t => stem(t) === s) ? 9 : tagText.includes(w) ? 4 : 0;
      if (hit) { score += hit; matched++; }
    }
    return matched && { name, tags: own.slice(0, 8), score, matched };
  }).filter(Boolean);
  const full = scored.filter(r => r.matched === want.length), rows = (full.length ? full : scored)
    .sort((a, b) => b.matched - a.matched || b.score - a.score || a.name.length - b.name.length || (a.name < b.name ? -1 : 1));
  const items = rows.slice(offset, offset + limit).map(({ matched, ...row }) => row);
  return { total: rows.length, ...(full.length || !rows.length ? {} : { partial: true }), items, next: offset + items.length < rows.length ? offset + items.length : null };
}

function number(value, [lo, hi], what, fallback) {
  if (value == null) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n < lo || n > hi) throw new Error(what + ' must be a number from ' + lo + ' to ' + hi);
  return n;
}
function paint(value, what, fallback) {
  if (value == null) return fallback;
  if (typeof value !== 'string' || !/^(?:#[0-9a-f]{3,8}|(?:rgba?|hsla?)\([\d\s.,%/-]+\)|[a-z]+)$/i.test(value.trim())) throw new Error(what + ' must be a CSS color such as #ffffff, rgb(255,255,255) or currentColor');
  return value.trim();
}

// the icon as an SVG string; stroke width is in the icon's own 24 unit grid unless absoluteStrokeWidth keeps it the same in pixels at any size
function svg(name, options = {}) {
  if (!exists(name)) throw new Error('No Lucide icon called "' + String(name).slice(0, 40) + '". Search the library with find_icon.');
  const size = number(options.size, LIMITS.size, 'size', 24), stroke = number(options.strokeWidth, LIMITS.strokeWidth, 'strokeWidth', 2);
  const color = paint(options.color, 'color', 'currentColor'), fill = paint(options.fill, 'fill', 'none');
  const raw = fs.readFileSync(path.join(load().root, 'icons', name + '.svg'), 'utf8');
  const inner = raw.slice(raw.indexOf('>', raw.indexOf('<svg')) + 1, raw.lastIndexOf('</svg>')).replace(/\s*\n\s*/g, '');
  const width = options.absoluteStrokeWidth ? +(stroke * 24 / size).toFixed(3) : stroke;
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="' + fill + '" stroke="' + color
    + '" stroke-width="' + width + '" stroke-linecap="round" stroke-linejoin="round" data-lucide="' + name + '">' + inner + '</svg>';
}

module.exports = { names, exists, version, search, svg, credit, SOURCE };
