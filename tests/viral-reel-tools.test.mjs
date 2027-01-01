import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const DEMO_REEL = join(dirname(fileURLToPath(import.meta.url)), '..', 'kit', 'example', 'demo-reel', 'demo-reel.mp4');
import { pickStyles, resolveStyle, formatStyleMenu, LEMO_CREDIT } from '../kit/lemo/catalog.mjs';
import { buildMontagePlan } from '../kit/lemo/montage.mjs';
import { buildRestylePlan } from '../kit/lemo/restyle.mjs';
import { parseTrimInstruction } from '../kit/trim.mjs';
import { AIGENT_BRAND, hookTitlePreset, captionTrackPreset, stepCardPreset, endCardPreset } from '../kit/hyperframes/brand-presets.mjs';
import { buildReelRecipePlan } from '../kit/reel-recipe.mjs';

test('Lemo catalog resolves plain-English style queries and carries CC BY 4.0 credit', () => {
  assert.match(LEMO_CREDIT, /Lemo-Opuscar by Lemomo \(LemoLab\)/);
  assert.match(LEMO_CREDIT, /CC BY 4\.0/);

  const anime = resolveStyle('80s cel anime');
  assert.equal(anime.slug, 'cel-anime-80s');

  const bp = resolveStyle('blueprint');
  assert.equal(bp.slug, 'blueprint');

  const diverse = pickStyles({ query: 'diverse', count: 8 });
  assert.equal(diverse.length, 8);
  assert.equal(new Set(diverse.map(s => s.slug)).size, 8);

  const menu = formatStyleMenu(5);
  assert.match(menu, /Lemo-Opuscar/);
});

test('Montage plan supports 9:16 (1080x1920) and 4:5 (1080x1350) with mandatory credit', () => {
  const p916 = buildMontagePlan({ styles: 'diverse', count: 6, aspect: '9:16', out: '/tmp/m916.mp4' });
  assert.equal(p916.opts.width, 1080);
  assert.equal(p916.opts.height, 1920);
  assert.equal(p916.clips.length, 6);
  assert.equal(p916.opts.credit, LEMO_CREDIT);

  const p45 = buildMontagePlan({ styles: '80s anime, blueprint, chalkboard', count: 3, aspect: '4:5', out: '/tmp/m45.mp4' });
  assert.equal(p45.opts.width, 1080);
  assert.equal(p45.opts.height, 1350);
  assert.equal(p45.clips.length, 3);
});

test('Restyle plan resolves plain-English style and side-by-side output', () => {
  const plan = buildRestylePlan({
    input: DEMO_REEL,
    style: 'chalkboard',
    aspect: '9:16',
    sideBySide: true,
    out: '/tmp/styled.mp4',
  });
  assert.equal(plan.style.slug, 'chalkboard');
  assert.equal(plan.opts.sideBySide, true);
  assert.match(plan.sideBySideOut, /styled-side-by-side\.mp4$/);
  assert.equal(plan.opts.credit, LEMO_CREDIT);
});

test('HyperFrames brand presets use Will brand colors (#0b0907, #65f4df) and condensed headlines', () => {
  assert.equal(AIGENT_BRAND.bg, '#0b0907');
  assert.equal(AIGENT_BRAND.accent, '#65f4df');

  const hook = hookTitlePreset({ headline: '16 STYLES. 0 EDITING.' });
  assert.equal(hook.width, 1080);
  assert.equal(hook.height, 1920);
  assert.match(hook.html, /#65f4df/);
  assert.match(hook.html, /Sofia Sans Extra Condensed/);
  assert.match(hook.html, /16/);

  const cap = captionTrackPreset({ cues: [{ start: 0, end: 2, text: 'THREE FREE REPOS', highlight: 'THREE FREE' }] });
  assert.match(cap.html, /THREE FREE REPOS/);
  assert.match(cap.html, /#65f4df/);

  const step = stepCardPreset({ stepNumber: 'STEP 1', tool: 'FFMPEG TRIM' });
  assert.match(step.html, /FFMPEG TRIM/);

  const end = endCardPreset({ keyword: 'VIDEO' });
  assert.equal(end.transparent, false);
  assert.match(end.html, /COMMENT/);
  assert.match(end.html, /VIDEO/);
  assert.match(end.html, /Lemo-Opuscar by Lemomo \(LemoLab\)/);
});

test('Plain-English trim instruction parser handles viral pacing, gentle cleanup, head/tail trims, and ranges', () => {
  const tight = parseTrimInstruction('tight viral pacing, remove pauses over 0.28s');
  assert.equal(tight.minSilence, 0.28);
  assert.equal(tight.pad, 0.05);
  assert.equal(tight.removeSilences, true);

  const gentle = parseTrimInstruction('gentle cleanup, keep natural breaths');
  assert.equal(gentle.minSilence, 0.6);
  assert.equal(gentle.pad, 0.14);

  const range = parseTrimInstruction('keep from 0:03 to 0:18 and trim first 1.5s, trim last 2s');
  assert.equal(range.rangeStart, 3);
  assert.equal(range.rangeEnd, 18);
  assert.equal(range.trimStart, 1.5);
  assert.equal(range.trimEnd, 2);
});

test('Reel recipe plan chains all 5 steps with defaults', () => {
  const plan = buildReelRecipePlan({
    talkingHead: DEMO_REEL,
    keyword: 'video',
    outDir: '/tmp/recipe-test',
  });
  assert.equal(plan.aspect, '9:16');
  assert.equal(plan.endCard.keyword, 'VIDEO');
  assert.equal(plan.hook.count, 8);
  assert.equal(plan.credit, LEMO_CREDIT);
});

import { CAPTION_PRESETS, resolveCaptionPreset, pickCaptionPresets, buildCaptionShowcaseOverlay } from '../kit/hyperframes/caption-presets.mjs';
import { buildShowcaseBatchPlan } from '../kit/showcase-batch.mjs';

test('Studio ships at least 20 distinct, plain-English, brand-able caption effect presets', () => {
  assert.ok(CAPTION_PRESETS.length >= 20, 'Expected >= 20 caption presets, got ' + CAPTION_PRESETS.length);
  assert.equal(new Set(CAPTION_PRESETS.map(p => p.id)).size, CAPTION_PRESETS.length);
  assert.equal(new Set(CAPTION_PRESETS.map(p => p.name)).size, CAPTION_PRESETS.length);

  assert.equal(resolveCaptionPreset('Teal Underline').id, 'teal-underline');
  assert.equal(resolveCaptionPreset('one word slam').id, 'one-word-slam');

  const twenty = pickCaptionPresets({ count: 20 });
  assert.equal(twenty.length, 20);

  const customBrand = buildCaptionShowcaseOverlay({
    presets: twenty,
    secondsPerPreset: 1.0,
    brand: { accent: '#ff5500' },
  });
  assert.equal(customBrand.duration, 20);
  assert.match(customBrand.html, /#ff5500/);
  assert.match(customBrand.html, /01\/20/);
});

test('Showcase batch plan schedules 20 presets in 20 seconds', () => {
  const plan = buildShowcaseBatchPlan({
    input: DEMO_REEL,
    count: 20,
    secondsPerPreset: 1.0,
    out: '/tmp/20-captions.mp4',
  });
  assert.equal(plan.totalDuration, 20);
  assert.equal(plan.presets.length, 20);
  assert.equal(plan.overlay.transparent, true);
});

test('Showcase batch derives dynamic title when --title is omitted', () => {
  const plan = buildShowcaseBatchPlan({ input: DEMO_REEL, count: 3, secondsPerPreset: 2, out: '/tmp/3-captions.mp4' });
  assert.equal(plan.totalDuration, 6);
  assert.match(plan.overlay.html, /3 CAPTION EFFECTS IN 6 SECONDS/);
});
