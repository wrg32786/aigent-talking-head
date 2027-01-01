#!/usr/bin/env node
// In:  input clip, plain-English Lemo style, aspect, sideBySide layout, out paths
// Out: BiRefNet-matted restyled MP4 and optional raw-vs-finished side-by-side MP4 on Modal GPU
// Feature 2: "Restyle my clip" with Lemo-Opuscar + raw-vs-finished side-by-side export.
// Runs on Modal GPU using BiRefNet 'best' portrait masking + Lemo style treatment + CC BY 4.0 credit.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { findFilmsDir, LEMO_CREDIT, resolveStyle } from './catalog.mjs';
import { ASPECTS } from '../hyperframes/brand-presets.mjs';
import { runModalJob } from '../cloud/reel_modal_client.mjs';

export function buildRestylePlan({
  input,
  style = '80s cel anime',
  aspect = '9:16',
  startSeconds = 0,
  maxSeconds = 5,
  fps = 24,
  sideBySide = true,
  layout = 'lr',
  filmsDir = null,
  out = 'restyled.mp4',
  sideBySideOut = null,
} = {}) {
  if (!input || !existsSync(input)) throw new Error('Input clip not found: ' + input);
  const dims = ASPECTS[aspect];
  if (!dims) throw new Error('Unsupported aspect "' + aspect + '". Choose 9:16 (1080x1920) or 4:5 (1080x1350).');

  const resolved = resolveStyle(style);
  if (!resolved) throw new Error('Could not match a Lemo style for "' + style + '". Try "80s cel anime", "blueprint", "chalkboard", "dark documentary", or "ascii crt".');

  const dir = findFilmsDir(filmsDir);
  const refPath = dir && join(dir, resolved.slug + '.mp4');
  const outPath = resolve(out);
  const sbsPath = sideBySide ? resolve(sideBySideOut || (/\.mp4$/i.test(outPath) ? outPath.replace(/\.mp4$/i, '-side-by-side.mp4') : outPath + '-side-by-side.mp4')) : null;

  return {
    op: 'restyle',
    input: resolve(input),
    refFilm: refPath && existsSync(refPath) ? refPath : null,
    out: outPath,
    sideBySideOut: sbsPath,
    style: resolved,
    opts: {
      styleSlug: resolved.slug,
      styleName: resolved.name,
      width: dims.width,
      height: dims.height,
      fps: Number(fps) || 24,
      startSeconds: Number(startSeconds) || 0,
      maxSeconds: Number(maxSeconds) || 5,
      sideBySide: Boolean(sideBySide),
      layout: layout === 'tb' ? 'tb' : 'lr',
      credit: LEMO_CREDIT,
    },
  };
}

export function restyleClip(options) {
  const plan = buildRestylePlan(options);
  const res = runModalJob(plan);
  return {
    ...res,
    style: { slug: plan.style.slug, name: plan.style.name, category: plan.style.category },
    credit: plan.opts.credit,
  };
}

function parseArgs(argv) {
  const flag = name => argv.includes('--' + name);
  const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def; };
  return {
    dryRun: flag('dry-run'),
    sideBySide: !flag('no-side-by-side'),
    input: opt('input', null),
    style: opt('style', '80s cel anime'),
    aspect: opt('aspect', '9:16'),
    startSeconds: Number(opt('start', 0)),
    maxSeconds: Number(opt('duration', 5)),
    layout: opt('layout', 'lr'),
    out: opt('out', 'restyled.mp4'),
    sideBySideOut: opt('sbs-out', null),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.dryRun) {
    const plan = buildRestylePlan(opts);
    console.log(JSON.stringify({ dryRun: true, style: plan.style, opts: plan.opts, out: plan.out, sideBySideOut: plan.sideBySideOut }, null, 2));
    process.exit(0);
  }
  console.log(JSON.stringify(restyleClip(opts), null, 2));
}
