// In:  plain-English style query, count, optional filmsDir
// Out: matched Lemo-Opuscar style objects and CC BY 4.0 credit metadata
// Plain-English Lemo-Opuscar style catalog and picker.
// Credit: Lemo-Opuscar by Lemomo (LemoLab), CC BY 4.0 (https://github.com/lemomo-ai/lemo-opuscar).
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(readFileSync(join(HERE, 'styles.json'), 'utf8'));

export const LEMO_CREDIT = DATA.credit;
export const LEMO_SHORT_CREDIT = 'Lemo-Opuscar by Lemomo (LemoLab) · CC BY 4.0';
export const ALL_STYLES = DATA.styles;

export const DEFAULT_FILMS_DIRS = [
  process.env.LEMO_FILMS_DIR,
  '/workspace/stop-dragging-rebuild/repos/lemo-opuscar-films',
  join(HERE, '..', '..', 'local', 'lemo-opuscar-films'),
].filter(Boolean);

// Flagship visual styles that read best in fast vertical Instagram Reels
export const FEATURED_REEL_SLUGS = [
  'cel-anime-80s',
  'blueprint',
  'chalkboard',
  'ascii-crt',
  'art-deco',
  'comic-history',
  'dark-documentary',
  'engraving',
  'bauhaus-shapes',
  'circuit-board',
  'colored-pencil',
  'firefly-pointillism',
  'glass-product',
  'double-exposure',
  'crayon-world',
  'data-physical',
];

export function findFilmsDir(override) {
  const candidates = override ? [override, ...DEFAULT_FILMS_DIRS] : DEFAULT_FILMS_DIRS;
  return candidates.find(existsSync) ?? null;
}

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function resolveStyle(query) {
  const q = norm(query);
  if (!q) return null;
  const exact = ALL_STYLES.find(s => norm(s.slug) === q || norm(s.name) === q);
  if (exact) return exact;

  const tokens = q.split(' ');
  let best = null;
  let bestScore = 0;
  for (const s of ALL_STYLES) {
    const hay = norm([s.slug, s.name, s.category, s.summary, ...s.uses].join(' '));
    const name = norm(s.name);
    const slug = norm(s.slug);
    let score = name.includes(q) || slug.includes(q) ? 6 : 0;
    for (const t of tokens) {
      if (slug.includes(t) || name.includes(t)) score += 3;
      else if (hay.includes(t)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

export function pickStyles({ query = 'diverse', count = 8, filmsDir = null } = {}) {
  const n = Math.max(1, Math.min(Number(count) || 8, ALL_STYLES.length));
  const hasFilm = s => !filmsDir || existsSync(join(filmsDir, s.slug + '.mp4'));
  const available = ALL_STYLES.filter(hasFilm);
  if (!available.length) throw new Error('No Lemo style films found in ' + filmsDir);

  if (Array.isArray(query) || (typeof query === 'string' && query.includes(','))) {
    const items = (Array.isArray(query) ? query : query.split(',')).map(x => x.trim()).filter(Boolean);
    const matches = items.map(resolveStyle).filter(s => s && available.includes(s));
    const picked = [...new Set(matches)];
    if (picked.length) return picked.slice(0, n);
  }

  const q = norm(typeof query === 'string' ? query : 'diverse');
  if (['', 'diverse', 'mix', 'auto', 'featured', 'viral'].includes(q)) {
    const bySlug = new Map(available.map(s => [s.slug, s]));
    const featured = FEATURED_REEL_SLUGS.map(slug => bySlug.get(slug)).filter(Boolean);
    return [...new Set([...featured, ...available])].slice(0, Math.ceil(n));
  }

  // Category or plain-English keyword match
  const tokens = q.split(' ');
  const scored = available
    .map(s => {
      const hay = norm([s.slug, s.name, s.category, s.summary, ...s.uses].join(' '));
      const name = norm(s.name);
      const slug = norm(s.slug);
      const category = norm(s.category);
      let score = 0;
      for (const t of tokens) {
        if (name.includes(t) || slug.includes(t)) score += 4;
        else if (category.includes(t)) score += 3;
        else if (hay.includes(t)) score += 1;
      }
      return { s, score };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score);

  if (scored.length >= n) return scored.slice(0, n).map(x => x.s);
  const chosen = scored.map(x => x.s);
  return [...new Set([...chosen, ...available])].slice(0, Math.ceil(n));
}

export function formatStyleMenu(limit = 20) {
  const cats = new Map();
  for (const s of ALL_STYLES) {
    if (!cats.has(s.category)) cats.set(s.category, []);
    cats.get(s.category).push(s);
  }
  const lines = ['Lemo-Opuscar Styles (' + ALL_STYLES.length + ' total) — ' + LEMO_CREDIT, ''];
  let shown = 0;
  for (const [cat, items] of cats) {
    lines.push(cat + ':');
    for (const s of items) {
      if (shown >= limit) break;
      lines.push('  - ' + s.name + ' (' + s.slug + '): ' + s.uses.slice(0, 3).join(', '));
      shown++;
    }
    if (shown >= limit) break;
  }
  if (shown < ALL_STYLES.length) {
    lines.push('...and ' + (ALL_STYLES.length - shown) + ' more. Ask in plain English (e.g. "80s anime", "blueprint", "chalkboard", "documentary", or "diverse").');
  }
  return lines.join('\n');
}
