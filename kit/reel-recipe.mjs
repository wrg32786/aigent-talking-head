#!/usr/bin/env node
// In:  talking-head clip, optional B-roll, montage/restyle/trim/keyword options
// Out: assembled 5-step Instagram Reel MP4 and manifest rendered on Modal
// Feature 5: One-command "Reel Recipe" chaining all 5 viral Reel steps on Modal:
//   1. Hook montage (Lemo fast-cut styles + HyperFrames brand hook title overlay)
//   2. Talking-head clip (plain-English FFmpeg silence/dead-air trim + HyperFrames brand captions)
//   3. Screen B-roll (with HyperFrames brand step badge)
//   4. Raw-vs-finished side-by-side (Lemo BiRefNet GPU restyle + split-screen proof)
//   5. Branded CTA end card (comment keyword + Lemo CC BY 4.0 credit)
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderMontage } from './lemo/montage.mjs';
import { restyleClip } from './lemo/restyle.mjs';
import { LEMO_CREDIT } from './lemo/catalog.mjs';
import { trimClip, parseTrimInstruction } from './trim.mjs';
import {
  ASPECTS,
  captionTrackPreset,
  endCardPreset,
  hookTitlePreset,
  stepCardPreset,
  writePresetProject,
} from './hyperframes/brand-presets.mjs';
import { renderPresetOnModal, runModalJob } from './cloud/reel_modal_client.mjs';

export function buildReelRecipePlan(opts = {}) {
  const aspect = opts.aspect || '9:16';
  const dims = ASPECTS[aspect];
  if (!dims) throw new Error('Unsupported aspect "' + aspect + '". Use 9:16 or 4:5.');

  const talkingHead = opts.talkingHead ? resolve(opts.talkingHead) : null;
  const outDir = resolve(opts.outDir || 'reel-recipe-out');
  return {
    aspect,
    width: dims.width,
    height: dims.height,
    fps: Number(opts.fps) || 30,
    outDir,
    finalOut: resolve(opts.out || join(outDir, 'viral-reel-final.mp4')),
    hook: {
      styles: opts.montageStyles || 'diverse',
      count: Number(opts.montageCount) || 8,
      clipDuration: Number(opts.montageClipDuration) || 0.38,
      headline: opts.hookHeadline || `${Number(opts.montageCount) || 8} STYLES. 0 EDITING.`,
      kicker: opts.hookKicker || 'AIGENT STUDIO',
      filmsDir: opts.filmsDir || null,
    },
    talkingHead: {
      input: talkingHead,
      trimInstruction: opts.trimInstruction || 'tight viral pacing, keep from 0:00 to 0:08 and cut pauses over 0.3s',
      captions: opts.captions || [
        { start: 0.2, end: 2.4, text: 'I STOPPED EDITING MY VIDEOS', highlight: 'STOPPED EDITING' },
        { start: 2.5, end: 5.0, text: 'THREE FREE GITHUB REPOS DO IT NOW', highlight: 'THREE FREE' },
        { start: 5.1, end: 7.5, text: 'DROP ONE CLIP IN AND THIS COMES OUT', highlight: 'THIS COMES OUT' },
      ],
    },
    broll: {
      input: opts.broll ? resolve(opts.broll) : null,
      stepNumber: opts.brollStep || 'STEP 2',
      tool: opts.brollTool || 'HYPERFRAMES + LEMO',
      detail: opts.brollDetail || 'Captions, titles and style restyle in one command',
    },
    restyle: {
      input: opts.restyleInput ? resolve(opts.restyleInput) : talkingHead,
      style: opts.restyleStyle || '80s cel anime',
      startSeconds: Number(opts.restyleStart) || 1.0,
      maxSeconds: Number(opts.restyleDuration) || 3.5,
      layout: opts.sbsLayout || 'lr',
    },
    endCard: {
      keyword: (opts.keyword || 'VIDEO').toUpperCase(),
      headline: opts.endHeadline || 'GET THE FREE SETUP GUIDE',
      subline: opts.endSubline || 'Built with AIgent Studio',
      duration: Number(opts.endDuration) || 2.8,
    },
    credit: LEMO_CREDIT,
  };
}

export function runReelRecipe(opts = {}) {
  const plan = buildReelRecipePlan(opts);
  if (!plan.talkingHead.input || !existsSync(plan.talkingHead.input)) {
    throw new Error('Talking-head clip is required (--talking-head <path>).');
  }
  mkdirSync(plan.outDir, { recursive: true });
  const segments = [];
  const artifacts = {};

  function renderPreset(preset, filename) {
    const htmlPath = writePresetProject(join(plan.outDir, 'cards', preset.name), preset);
    return renderPresetOnModal(htmlPath, preset, join(plan.outDir, filename));
  }

  // Step 1: Hook montage + HyperFrames hook title overlay
  const montageOut = join(plan.outDir, '01-hook-montage.mp4');
  artifacts.montage = renderMontage({
    styles: plan.hook.styles,
    count: plan.hook.count,
    aspect: plan.aspect,
    clipDuration: plan.hook.clipDuration,
    fps: plan.fps,
    showLabels: true,
    filmsDir: plan.hook.filmsDir,
    out: montageOut,
  });

  const hookDuration = +(plan.hook.count * plan.hook.clipDuration).toFixed(2);
  const hookOverlay = renderPreset(
    hookTitlePreset({
      headline: plan.hook.headline,
      kicker: plan.hook.kicker,
      aspect: plan.aspect,
      duration: hookDuration,
      fps: plan.fps,
      transparent: true,
    }),
    '01-hook-title-overlay.mov',
  );
  artifacts.hookOverlay = hookOverlay;
  segments.push({ path: montageOut, overlayPath: hookOverlay });

  // Step 2: Talking-head clip (plain-English FFmpeg trim + HyperFrames captions overlay)
  const trimmedOut = join(plan.outDir, '02-talking-head-trimmed.mp4');
  const trimRes = trimClip({
    input: plan.talkingHead.input,
    instruction: plan.talkingHead.trimInstruction,
    out: trimmedOut,
  });
  artifacts.trim = trimRes;

  const capOverlay = renderPreset(
    captionTrackPreset({
      cues: plan.talkingHead.captions,
      aspect: plan.aspect,
      duration: Math.max(1.0, trimRes.trimmedDuration),
      fps: plan.fps,
      transparent: true,
    }),
    '02-captions-overlay.mov',
  );
  artifacts.captionOverlay = capOverlay;
  segments.push({ path: trimmedOut, overlayPath: capOverlay });

  // Step 3 (optional): Screen B-roll + HyperFrames step badge
  if (plan.broll.input && existsSync(plan.broll.input)) {
    const brollTrimmed = join(plan.outDir, '03-broll-trimmed.mp4');
    const brollRes = trimClip({
      input: plan.broll.input,
      instruction: 'keep from 0:00 to 0:03, keep silences',
      out: brollTrimmed,
    });
    const stepOverlay = renderPreset(
      stepCardPreset({
        stepNumber: plan.broll.stepNumber,
        tool: plan.broll.tool,
        detail: plan.broll.detail,
        aspect: plan.aspect,
        duration: Math.max(1.0, brollRes.trimmedDuration),
        fps: plan.fps,
        transparent: true,
      }),
      '03-step-badge-overlay.mov',
    );
    artifacts.broll = { video: brollTrimmed, overlay: stepOverlay };
    segments.push({ path: brollTrimmed, overlayPath: stepOverlay });
  }

  // Step 4: Lemo GPU restyle (BiRefNet best) + Raw-vs-Finished side-by-side
  const restyleOut = join(plan.outDir, '04-restyled.mp4');
  const sbsOut = join(plan.outDir, '04-raw-vs-finished.mp4');
  artifacts.restyle = restyleClip({
    ...plan.restyle,
    aspect: plan.aspect,
    sideBySide: true,
    filmsDir: plan.hook.filmsDir,
    out: restyleOut,
    sideBySideOut: sbsOut,
  });
  segments.push({ path: sbsOut });

  // Step 5: Branded HyperFrames CTA End Card with Comment Keyword
  const endCardOut = renderPreset(
    endCardPreset({
      ...plan.endCard,
      aspect: plan.aspect,
      fps: plan.fps,
    }),
    '05-end-card.mp4',
  );
  artifacts.endCard = endCardOut;
  segments.push({ path: endCardOut });

  // Final Assembly on Modal (-14 LUFS)
  const finalRes = runModalJob({
    op: 'assemble',
    segments,
    out: plan.finalOut,
    opts: { width: plan.width, height: plan.height, fps: plan.fps },
  });

  const manifest = {
    ok: true,
    finalOut: plan.finalOut,
    bytes: finalRes.bytes,
    aspect: plan.aspect,
    keyword: plan.endCard.keyword,
    credit: plan.credit,
    artifacts,
  };
  writeFileSync(join(plan.outDir, 'recipe-manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

function parseArgs(argv) {
  const opt = name => {
    const i = argv.indexOf('--' + name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    dryRun: argv.includes('--dry-run'),
    talkingHead: opt('talking-head'),
    broll: opt('broll'),
    restyleStyle: opt('restyle-style'),
    montageStyles: opt('montage-styles'),
    montageCount: opt('montage-count'),
    hookHeadline: opt('hook-headline'),
    trimInstruction: opt('trim'),
    keyword: opt('keyword'),
    aspect: opt('aspect'),
    outDir: opt('out-dir'),
    out: opt('out'),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.dryRun) {
    const plan = buildReelRecipePlan(opts);
    console.log(JSON.stringify({ dryRun: true, trimPlan: parseTrimInstruction(plan.talkingHead.trimInstruction), plan }, null, 2));
    process.exit(0);
  }
  console.log(JSON.stringify(runReelRecipe(opts), null, 2));
}
