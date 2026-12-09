// The two MCP tools for the Lucide icon library: find_icon searches it, make_icon draws one icon and gets it ready to place.
// In:  where to keep artwork for the open video, and the video's brand library folder (both given by the caller)
// Out: tool definitions for kit/mcp.mjs; find_icon can also return a sheet picture of the matches to look at
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { styles, makeIcon } from './finish.mjs';
import { renderSheet } from './render.mjs';

const L = createRequire(import.meta.url)('./index.cjs');
const draw = {
  size: { type: 'integer', minimum: 8, maximum: 4096, description: 'Pixels on a side.' },
  color: { type: 'string', description: 'A CSS color for the lines (#ffffff, rgb(...), currentColor). The brand or reel colors are yours to choose.' },
  strokeWidth: { type: 'number', minimum: 0.25, maximum: 4, description: 'Line weight on the 24 unit grid. Lucide draws at 2; 1 to 1.5 reads light, 2.5 to 3 reads bold.' },
  fill: { type: 'string', description: 'A CSS color to fill the shapes with, or none (the default).' },
};

export function tools({ dir, library }) {
  return [
    { name: 'find_icon', description: 'Search the Lucide icon library (' + L.names().length + ' icons, ISC license) by name or tag, for B-roll cards, overlays and brand cards. Words you would say, such as "money", "growth", "mail" or "lock", find icons by their tags. Set sheet to get one picture of the matches with their names, so you can compare silhouettes before you choose. Lucide has no brand logos: use fetch_logo for a product or company.',
      inputSchema: { type: 'object', properties: { q: { type: 'string', description: 'Words to search, such as "growth chart".' },
        names: { type: 'array', items: { type: 'string' }, maxItems: 60, description: 'Skip the search and draw exactly these icons on the sheet.' },
        limit: { type: 'integer', minimum: 1, maximum: 100 }, offset: { type: 'integer', minimum: 0 }, sheet: { type: 'boolean', description: 'Also draw the matches on a labelled sheet and return its path to read.' },
        columns: { type: 'integer', minimum: 1, maximum: 12 }, background: { type: 'string', description: 'Sheet background, a CSS color.' }, ...draw }, additionalProperties: false },
      direct: async a => {
        if (!a.q && !a.names?.length) throw new Error('Give q to search, or names to draw.');
        const found = a.names?.length ? { total: a.names.length, items: a.names.map(name => ({ name, tags: [] })), next: null } : L.search(a.q, { limit: a.limit ?? 24, offset: a.offset ?? 0 });
        const missing = (a.names || []).filter(n => !L.exists(n));
        if (missing.length) throw new Error('No Lucide icon called ' + missing.join(', '));
        const out = { ...found, credit: 'On the storyboard, credit a chosen icon with source "lucide:<name>" (shown as "Lucide: <name>").' };
        if (a.sheet && found.items.length) {
          const names = found.items.map(i => i.name), options = { size: a.size ?? 96, color: a.color, strokeWidth: a.strokeWidth, background: a.background, columns: a.columns ?? 6 };
          const file = join(dir('icons'), 'sheet-' + createHash('sha256').update(JSON.stringify([names, options])).digest('hex').slice(0, 12) + '.png');
          out.sheet = await renderSheet(names, file, Object.fromEntries(Object.entries(options).filter(([, v]) => v != null)));
        }
        return out;
      } },
    { name: 'make_icon', description: 'Draw one Lucide icon and get it ready to place: a PNG and SVG at any size, color and stroke width, plus its credit. style plain keeps it as drawn; raised sets it on a contrasting tile, and extruded, glass or badge give it the same finishes brand marks get (those three render on Modal). The returned brand goes in studio_set_selections.brands so it lands on the word. In B-roll cards (add_broll kind icon, diagram icons) and motion scenes ({{icon:lucide:<name>}}) a Lucide icon is named lucide:<name> and needs no file. Credit every use on the storyboard placement with source "lucide:<name>".',
      inputSchema: { type: 'object', properties: { icon: { type: 'string', description: 'The exact Lucide name from find_icon, such as "rocket".' },
        word: { type: 'string', description: 'The spoken word it lands on (defaults to the icon name).' }, padding: { type: 'number', minimum: 0, maximum: 0.4, description: 'Clear space on each side as a share of the picture (default 0.12).' },
        style: { type: 'string', enum: Object.keys(styles), description: Object.entries(styles).map(([k, v]) => k + ': ' + v).join(' ') }, ...draw }, required: ['icon'], additionalProperties: false },
      direct: a => makeIcon(a, dir('icons'), library()) },
  ];
}
