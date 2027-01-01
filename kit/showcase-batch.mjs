#!/usr/bin/env node
// In:  input clip, preset count/list, secondsPerPreset, title, aspect, out path
// Out: counter-labeled caption showcase MP4 and manifest rendered on Modal
// Batch-render one clip through N caption effect presets into a counter-labeled showcase Reel on Modal.
// Example: npm run showcase:batch -- --input clip.mp4 --count 20 --seconds 1.0 --out 20-captions.mp4
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  buildCaptionShowcaseOverlay,
  formatCaptionPresetMenu,
  pickCaptionPresets,
} from './hyperframes/caption-presets.mjs';
import { writePresetProject } from './hyperframes/brand-presets.mjs';
import { renderPresetOnModal, runModalJob } from './cloud/reel_modal_client.mjs';

export function buildShowcaseBatchPlan({
  input,
  presets = null,
  count = 20,
  secondsPerPreset = 1.0,
  title = '20 CAPTION EFFECTS IN 20 SECONDS',
  aspect = '9:16',
  fps = 30,
  brand = {},
  out = 'caption-showcase.mp4',
  workDir = null,
} = {}) {
  const picked = pickCaptionPresets({ presets, count });
  const overlay = buildCaptionShowcaseOverlay({
    presets: picked,
    secondsPerPreset,
    title,
    aspect,
    fps,
    brand,
  });
  const outPath = resolve(out);
  const dir = resolve(workDir || outPath.replace(/\.mp4$/i, '-work'));
  return {
    input: input ? resolve(input) : null,
    out: outPath,
    workDir: dir,
    aspect,
    fps,
    secondsPerPreset: Number(secondsPerPreset) || 1.0,
    totalDuration: overlay.duration,
    presets: picked,
    overlay,
  };
}

export function renderShowcaseBatch(options) {
  const plan = buildShowcaseBatchPlan(options);
  if (!plan.input || !existsSync(plan.input)) {
    throw new Error('Input clip not found: ' + plan.input);
  }

  // 1. Render transparent counter-labeled showcase overlay on Modal
  const htmlPath = writePresetProject(join(plan.workDir, 'overlay'), plan.overlay);
  const overlayMov = join(plan.workDir, 'caption-showcase-overlay.mov');
  renderPresetOnModal(htmlPath, plan.overlay, overlayMov);

  // 2. Trim input clip to exact showcase duration on Modal (keeping continuous speech audio)
  const clipTrimmed = join(plan.workDir, 'clip-base.mp4');
  runModalJob({
    op: 'trim',
    input: plan.input,
    out: clipTrimmed,
    plan: {
      removeSilences: false,
      rangeStart: 0,
      rangeEnd: plan.totalDuration,
    },
  });

  // 3. Composite overlay over clip & loudness-normalize (-14 LUFS) on Modal
  const assembled = runModalJob({
    op: 'assemble',
    segments: [{ path: clipTrimmed, overlayPath: overlayMov }],
    out: plan.out,
    opts: { width: plan.overlay.width, height: plan.overlay.height, fps: plan.overlay.fps },
  });

  const manifest = {
    ok: true,
    out: plan.out,
    bytes: assembled.bytes,
    aspect: plan.aspect,
    totalDuration: plan.totalDuration,
    presetCount: plan.presets.length,
    presets: plan.presets.map((p, i) => ({ number: i + 1, id: p.id, name: p.name, category: p.category })),
  };
  writeFileSync(join(plan.workDir, 'showcase-manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

function parseArgs(argv) {
  const flag = name => argv.includes('--' + name);
  const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def; };
  return {
    list: flag('list'),
    dryRun: flag('dry-run'),
    input: opt('input', null),
    presets: opt('presets', null),
    count: Number(opt('count', 20)),
    secondsPerPreset: Number(opt('seconds', 1)),
    title: opt('title', '20 CAPTION EFFECTS IN 20 SECONDS'),
    aspect: opt('aspect', '9:16'),
    out: opt('out', 'caption-showcase.mp4'),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.list) { console.log(formatCaptionPresetMenu()); process.exit(0); }
  if (opts.dryRun) {
    const plan = buildShowcaseBatchPlan(opts);
    console.log(JSON.stringify({ dryRun: true, out: plan.out, totalDuration: plan.totalDuration, presetCount: plan.presets.length, presets: plan.presets.map((p, i) => `${String(i + 1).padStart(2, '0')}. ${p.name} (${p.id})`) }, null, 2));
    process.exit(0);
  }
  console.log(JSON.stringify(renderShowcaseBatch(opts), null, 2));
}
