#!/usr/bin/env node
// In:  style query/count, aspect (9:16|4:5), clipDuration, filmsDir, out path
// Out: vertical Lemo style montage MP4 rendered on Modal with CC BY 4.0 credit
// Feature 1: Lemo-Opuscar fast-cut vertical style montage (1080x1920 or 1080x1350) with CC BY 4.0 credit.
// All heavy video rendering executes on Modal via kit/cloud/modal_reel_tools.py.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findFilmsDir, formatStyleMenu, LEMO_CREDIT, pickStyles } from './catalog.mjs';
import { ASPECTS } from '../hyperframes/brand-presets.mjs';
import { runModalJob } from '../cloud/reel_modal_client.mjs';

export function buildMontagePlan({
  styles = 'diverse',
  count = 8,
  aspect = '9:16',
  clipDuration = 0.5,
  fps = 30,
  headline = '',
  showLabels = true,
  filmsDir = null,
  out = 'montage.mp4',
} = {}) {
  const dir = findFilmsDir(filmsDir);
  if (!dir) {
    throw new Error('Could not find Lemo-Opuscar films directory. Pass --films-dir or set LEMO_FILMS_DIR.');
  }
  const dims = ASPECTS[aspect];
  if (!dims) throw new Error('Unsupported aspect "' + aspect + '". Choose 9:16 (1080x1920) or 4:5 (1080x1350).');

  const picked = pickStyles({ query: styles, count, filmsDir: dir });
  const clips = picked.map(s => {
    const p = join(dir, s.slug + '.mp4');
    if (!existsSync(p)) throw new Error('Missing Lemo film: ' + p);
    return { slug: s.slug, name: s.name, category: s.category, path: p };
  });

  return {
    op: 'montage',
    out: resolve(out),
    clips,
    opts: {
      width: dims.width,
      height: dims.height,
      fps: Number(fps) || 30,
      clipDuration: Number(clipDuration) || 0.5,
      headline: String(headline || ''),
      showLabels: Boolean(showLabels),
      credit: LEMO_CREDIT,
    },
  };
}

export function renderMontage(options) {
  const plan = buildMontagePlan(options);
  const res = runModalJob(plan);
  return {
    ...res,
    styles: plan.clips.map(c => ({ slug: c.slug, name: c.name })),
    aspect: options.aspect || '9:16',
    credit: plan.opts.credit,
  };
}

function parseArgs(argv) {
  const flag = name => argv.includes('--' + name);
  const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def; };
  return {
    list: flag('list'),
    dryRun: flag('dry-run'),
    styles: opt('styles', 'diverse'),
    count: Number(opt('count', 8)),
    aspect: opt('aspect', '9:16'),
    clipDuration: Number(opt('clip-duration', 0.5)),
    headline: opt('headline', ''),
    filmsDir: opt('films-dir', null),
    out: opt('out', 'montage.mp4'),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.list) { console.log(formatStyleMenu(30)); process.exit(0); }
  if (opts.dryRun) {
    const plan = buildMontagePlan(opts);
    console.log(JSON.stringify({ dryRun: true, styles: plan.clips.map(c => c.name), opts: plan.opts, out: plan.out }, null, 2));
    process.exit(0);
  }
  console.log(JSON.stringify(renderMontage(opts), null, 2));
}
