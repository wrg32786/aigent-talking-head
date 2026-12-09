// Turn one chosen Lucide icon into a placeable mark: a plain PNG, or the same raised tile, extruded, glass or badge finish brands get.
// In:  { icon, word, size, color, strokeWidth, fill, padding, style } plus the folders for artwork and for the video's brand library
// Out: { png, svg, credit, source, brand, scene, next }; brand goes in studio_set_selections.brands, source and credit go on the storyboard placement
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { finishes, finishMark } from '../brand-marks/finish.mjs';
import { renderPngs } from './render.mjs';

const L = createRequire(import.meta.url)('./index.cjs');
export const styles = Object.freeze({ plain: 'The icon as drawn, a transparent PNG. Studio sets it on its own tile when it lands on a word.', ...finishes });
const DRAW = ['size', 'color', 'strokeWidth', 'fill', 'padding'];

// the icon as a clean PNG in dir, in the shape the brand finishers take from a logo finder
async function drawn(args, dir) {
  if (!L.exists(args.icon)) throw new Error('No Lucide icon called "' + String(args.icon).slice(0, 40) + '". Search the library with find_icon.');
  const options = { size: 512, padding: 0.12, ...Object.fromEntries(DRAW.filter(k => args[k] != null).map(k => [k, args[k]])) };
  const svg = L.svg(args.icon, options), png = join(dir, 'icon.png'), vector = join(dir, 'icon.svg');
  await renderPngs([{ name: args.icon, file: png, ...options }]);
  await writeFile(vector, svg);
  return { found: true, sure: true, name: args.word || args.icon, slug: 'lucide-' + args.icon, png, svg: vector, source: L.SOURCE + args.icon, method: 'lucide-static ' + L.version(), license: 'ISC' };
}

export async function makeIcon(args, dir, library, deps = {}) {
  const style = args.style || 'plain';
  if (!Object.hasOwn(styles, style)) throw new Error('Unknown icon finish "' + style + '". Choose ' + Object.keys(styles).join(', ') + '.');
  const draw = deps.draw || drawn, credit = L.credit(args.icon), source = 'lucide:' + args.icon;
  const note = { credit, source, page: L.SOURCE + args.icon, license: 'ISC (Lucide)', next: 'Look at the PNG on the intended background. Place it with brand in studio_set_selections.brands, then credit the placement: kind "brand card", id the word, source "' + source + '".' };
  if (style !== 'plain') {
    const done = await finishMark({ ...args, name: args.word || args.icon, style }, dir, library, { ...deps, fetch: ({ dir: temp }) => draw(args, temp) });
    return { ...done, icon: args.icon, ...note };
  }
  await mkdir(dir, { recursive: true });
  const temp = await mkdtemp(join(dir, '.icon-'));
  try {
    const mark = await draw(args, temp), bytes = await readFile(mark.png);
    const stem = 'icon-lucide-' + args.icon + '-' + createHash('sha256').update(bytes).digest('hex').slice(0, 12);
    const png = join(dir, stem + '.png'), svg = join(dir, stem + '.svg');
    await rename(mark.png, png); await rename(mark.svg, svg);
    await mkdir(library, { recursive: true });
    await copyFile(png, join(library, stem + '.png'));
    return { found: true, icon: args.icon, name: mark.name, style, png, svg, method: mark.method,
      brand: { word: mark.name, logo: stem + '.png' }, scene: { template: 'logo-reveal', params: { logo: png, name: '' } }, ...note };
  } finally { await rm(temp, { recursive: true, force: true }); }
}
