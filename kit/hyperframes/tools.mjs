// The plugged-in AI's HyperFrames tools: read the contract, write a composition and read it back, add a registry block, check it, render it.
// In:  where the open video keeps its compositions (root()), given by kit/mcp.mjs
// Out: tool definitions for kit/mcp.mjs; each result says how to place the clip and how to credit it on the storyboard
import { basename, dirname, join, resolve } from 'node:path';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as WC from '../studio/wide-cut.mjs';
import * as Audio from '../studio/cut-audio.mjs';
import { review } from '../studio/cut-reel.mjs';
import { createRequire } from 'node:module';
import { READ, REGISTRY, addBlock, check, clipSrc, cli, compose, cutout, list, needDir, onCloud, probeVideo, readText, render, snapshot, stillsArgs, toFrames } from './engine.mjs';

const require = createRequire(import.meta.url), H = require('./index.cjs'), E = require('../motion/engine.cjs');
const TOPICS = ['data-attributes', 'gsap', 'compositions', 'rendering', 'examples', 'troubleshooting'];
const SKILLS = 'https://github.com/heygen-com/hyperframes/tree/main/skills';
export const CONTRACT = [
  'For a canvas that preloads images or fonts, register the promise that loads and draws its first frame in window.__hf.buildReady[sceneId]. Check consecutive opening frames for a blank worker.',
  'For a full video with a continuous voice or approved mix, hyperframes_cut audioTracks uses one finished clock across scene changes. These replace individual scene audio, so include all wanted sound.',
  'The root element carries data-composition-id, data-start="0", data-duration (the clip length in seconds), data-width and data-height (1080 x 1920 for a 9:16 reel).',
  'Every timed element has class="clip", data-start and data-duration, and shows over [start, start + duration).',
  'Put every edge on the frame grid, ceil(t x fps) / fps, and give a cut and the insert that meets it the same number: an insert that ends at 28.88 over a cut at 28.895 (25 fps) shows one frame of the shot under it. A render lists such one-frame shots.',
  'Words behind the person: hyperframes_cutout makes the person in a clip a see-through .webm; stack the clip, the words, then the cutout with the clip\'s own timing. Never trace a person with clip-path shapes: they cannot follow hair or a cap brim.',
  'Each composition builds one paused GSAP timeline and registers it after its tweens: window.__timelines["<data-composition-id>"] = tl.',
  'Deterministic only: no Date.now(), unseeded Math.random(), timers, network fetches or repeat: -1. Every frame is a function of timeline time.',
  'Nothing from the internet: GSAP is the skeleton\'s script (gsap@3.15.0, which the engine serves from its own copy); a GSAP plugin (SplitText, MorphSVGPlugin, DrawSVGPlugin...) is named at the same gsap@3.15.0/dist/ address and Studio copies it into assets/gsap/; every other file goes in assets/. A scene that names another web address is refused, and Modal renders with the network closed. At most 120 seconds and 3840 pixels a side.',
  'Never tween display or visibility on a .clip (animate a child); animate transforms, not left, top, width or height.',
  'Media and fonts live in assets/ (paths without a leading /); a font other than the bundled ones needs @font-face to a file there.',
  'A Lottie animation (.lottie, or a Lottie .json, copied into assets/ with its licence) plays in the dotLottie player: in a <script type="module">, import { DotLottie } from "https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@0.83.2/dist/index.js", call DotLottie.setWasmUrl("https://cdn.jsdelivr.net/npm/@lottiefiles/dotlottie-web@0.83.2/dist/dotlottie-player.wasm") first, create it with autoplay: false, loop set and renderConfig: { autoResize: false, freezeOnOffscreen: false }, and push it to window.__hfLottie. Studio copies both files into assets/dotlottie-web/ and points the scene at them.',
  'Music sits about 10 dB under the voice, not 20 or more: with the voice at data-volume 0.8 to 1, one of the kit\'s beds goes at about 0.2 (at 0.07 it cannot be heard on a phone). Render and send_to_review bring the whole video to -14 LUFS and leave that balance as you set it.',
  'A sub-composition goes in compositions/<name>.html inside <template>, mounted from index.html with data-composition-src.',
  'For a see-through overlay leave html and body without a background and render webm or mov; an mp4 has no see-through, so give it a background color or the page shows white.',
];
export const SKELETON = `<!doctype html>
<html lang="en"><head><meta charset="UTF-8" /><meta name="viewport" content="width=1080, height=1920" />
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>html,body{margin:0;width:1080px;height:1920px;overflow:hidden}</style></head>
<body>
<div id="root" data-composition-id="main" data-start="0" data-duration="4" data-width="1080" data-height="1920">
  <!-- your timed elements: class="clip" data-start="..." data-duration="..." -->
</div>
<script>
  window.__timelines = window.__timelines || {};
  const tl = gsap.timeline({ paused: true });
  // your tweens on tl
  window.__timelines["main"] = tl;
</script>
</body></html>`;
const where = { type: 'string', enum: ['auto', 'modal', 'remote', 'local'], description: 'auto (default) renders on Modal when Studio\'s cloud is set up, else on this computer; modal or local insist.' };

// Several clips in one call, one after another (one clip already spreads over the cloud's GPUs), every clip checked before any matte
// starts. Each cutout is timed into cutout-times.json, so an estimate is this machine's own pace; estimate: true runs nothing. The VSL run
// cut one clip a call and was told about 2 minutes for a clip that took 7 to 9
// shortcut: the record is per video (root is the job's own folder), so each video's first estimate uses PACE; keep one record for the
// whole install if those first estimates are often wrong
export const PACE = 1.6; // s a frame, start-up included, before anything was timed: a 3 s clip at 25 fps took about 2 minutes
const ONE_CALL = 3000; // s: an estimate past this warns, under a 60-minute tool wait
export async function cutouts(root, name, clips, { quality = 'best', estimate = false, env = process.env, matte, pick } = {}) { // matte and pick left out: cutout()'s own
  const dir = needDir(root, name);
  if (!Array.isArray(clips) || clips.length < 1 || clips.length > 8) throw new Error('clips: 1 to 8 videos in this composition\'s assets/');
  const twice = clips.find((c, i) => clips.indexOf(c) !== i); if (twice) throw new Error('clips: ' + twice + ' twice');
  if (!['best', 'video'].includes(quality)) throw new Error('quality: best or video');
  const srcs = clips.map(c => clipSrc(dir, name, c)), log = join(root, 'cutout-times.json');
  let past = []; try { past = JSON.parse(readFileSync(log, 'utf8')).filter(t => t?.frames > 0 && t.seconds > 0); } catch { /* none timed yet */ }
  if (estimate) {
    const mine = past.filter(t => t.quality === quality), frames = mine.reduce((n, t) => n + t.frames, 0), seconds = mine.reduce((n, t) => n + t.seconds, 0), pace = frames ? seconds / frames : PACE;
    const each = [];
    for (const [i, clip] of clips.entries()) { const f = (await probeVideo(srcs[i])).frames; each.push({ clip, frames: f, estimate_s: Math.round(f * pace) }); }
    const total = each.reduce((n, c) => n + c.estimate_s, 0);
    return { cutouts: each, estimate_s: total, basis: frames ? `${mine.length} ${quality} cutouts timed for this video: ${frames} frames in ${Math.round(seconds)} s, ${+pace.toFixed(2)} s a frame`
      : `no cutout timed for this video yet: ${PACE} s a frame, start-up included (a 3 s clip took about 2 minutes)`,
      // an agent app stops waiting for one tool call at its own limit (Codex: tool_timeout_sec), and the work is lost with the call
      ...(total > ONE_CALL ? { warning: `About ${Math.round(total / 60)} minutes in one call: the agent app may stop waiting for one tool call before it ends (in Codex, tool_timeout_sec). Keep each call under ${ONE_CALL / 60} minutes: split the clips over more calls.` } : {}) };
  }
  onCloud(pick, env);
  const done = [], start = Date.now();
  for (const clip of clips) {
    const t = Date.now();
    try {
      const r = await cutout(root, name, clip, { quality, env, matte, pick }), s = (Date.now() - t) / 1000;
      done.push({ ...r, took_s: Math.round(s) });
      past.push({ quality, frames: r.frames, seconds: Math.round(s * 10) / 10, at: new Date().toISOString() });
      try { writeFileSync(log, JSON.stringify(past.slice(-20)) + '\n'); } catch { /* only the next estimate's record; the cutout is saved */ }
    } catch (e) { done.push({ clip, error: e.message }); }
  }
  if (done.every(d => d.error)) throw new Error(done.map(d => d.clip + ': ' + d.error).join(' | '));
  return { cutouts: done, took_s: Math.round((Date.now() - start) / 1000) };
}

// media: the folders and files Studio takes this video's media from; an asset is copied only from there
export function tools({ root, media = () => [] }) {
  return [
    { name: 'hyperframes_guide', description: 'HyperFrames (HeyGen, Apache-2.0): write a motion scene, B-roll card or overlay as HTML, CSS and GSAP, and the real hyperframes engine renders it frame by frame to video. Returns the render contract, a blank skeleton, whether the engine is installed here and on which machine renders run, the official skills and docs, your compositions so far and how to credit one. topic reads one page of the CLI\'s own docs (' + TOPICS.join(', ') + '). Studio designs nothing: the scene is yours.',
      inputSchema: { type: 'object', properties: { topic: { type: 'string', enum: TOPICS } }, additionalProperties: false },
      direct: async a => {
        if (a.topic != null && !TOPICS.includes(a.topic)) throw new Error('topic: one of ' + TOPICS.join(', '));
        const engine = H.status();
        const out = { engine: { installed: engine.installed, pinned: H.PIN.version, from: engine.from || null, fix: engine.fix },
          renders: 'hyperframes_render runs on Modal when Studio\'s cloud is set up (STUDIO_CLOUD=modal, npm run cloud:setup), else on this computer when the engine is installed. hyperframes_check and its stills run on this computer.',
          contract: CONTRACT, skeleton: SKELETON, formats: Object.fromEntries(Object.entries(H.FORMATS).map(([k, v]) => [k, v.use])),
          skills: SKILLS + ' (the hyperframes skill holds the contract and the work loop; hyperframes-registry has ready-made blocks, and hyperframes_add puts one in a composition)',
          registry: REGISTRY,
          docs: 'https://hyperframes.heygen.com/llms.txt', compositions: list(root()),
          credit: 'Credit a placed clip on the storyboard with source "hyperframes:<name>" (shown as "HyperFrames: <name>").' };
        if (a.topic) {
          if (!engine.installed) out.topic = { topic: a.topic, error: engine.fix };
          else { const r = await cli(['docs', a.topic], { timeout: 30e3 }); out.topic = { topic: a.topic, text: (r.stdout || r.stderr).slice(0, 12000) }; }
        }
        return out;
      } },
    { name: 'hyperframes_compose', description: 'Write or replace one HyperFrames composition for the open video: name, the root HTML (index.html), optional files (sub-compositions under compositions/, css or js under assets/) and assets (copies into assets/ of this video\'s own media: its footage and job folder, the Vault, brand logos, the kit\'s fonts, music and sounds). Returns its folder and homework notes from the render contract (hints, never a block). Then hyperframes_check, then hyperframes_render.',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Lower case letters, digits and dashes, such as "offer-intro". The same name replaces it.' },
        html: { type: 'string', description: 'The root composition, a whole HTML page (see hyperframes_guide skeleton).' },
        files: { type: 'array', maxItems: 40, items: { type: 'object', properties: { path: { type: 'string' }, text: { type: 'string' } }, required: ['path', 'text'], additionalProperties: false } },
        assets: { type: 'array', maxItems: 40, items: { type: 'object', properties: { from: { type: 'string', description: 'A file from this video\'s media: its footage or job folder, the Vault, a brand logo, or the kit\'s fonts, music and sounds. Anything else is refused.' }, to: { type: 'string', description: 'Where it goes, such as assets/logo.png.' }, licence: { type: 'string', description: 'Needed for a Lottie animation (.lottie, or a Lottie .json): where it came from and its licence, such as "LottieFiles, Lottie Simple License, by <creator>, <link>" or "made by us". Recorded in the composition\'s blocks.json.' } }, required: ['from', 'to'], additionalProperties: false } } },
        required: ['name', 'html'], additionalProperties: false },
      direct: async a => ({ ...compose(root(), a, { media: await media() }), next: 'Run hyperframes_check (add at: [seconds] for stills to Read), then hyperframes_render.' }) },
    { name: 'hyperframes_check', description: 'Check a HyperFrames composition with the engine\'s own linter (errors carry a Fix line). full runs the engine\'s whole check in headless Chrome (runtime, layout, motion and contrast). at (seconds) or frames writes stills to Read before you render. Runs on this computer and needs the engine installed (hyperframes_guide says how).',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, full: { type: 'boolean' }, at: { type: 'array', items: { type: 'number', minimum: 0 }, maxItems: 24 }, frames: { type: 'integer', minimum: 1, maximum: 24 } }, required: ['name'], additionalProperties: false },
      direct: async a => {
        if (a.at != null || a.frames != null) stillsArgs(a); // refused before the engine runs
        const out = { result: await check(root(), a.name, { full: a.full }) };
        if (a.at?.length || a.frames) out.stills = await snapshot(root(), a.name, { at: a.at, frames: a.frames });
        return out;
      } },
    { name: 'hyperframes_render', description: 'Render a HyperFrames composition to video with the real engine: mp4 for a full-frame B-roll clip or motion scene, webm or mov for a see-through overlay, gif for a small loop. Size comes from the composition (resolution supersamples it); fps, quality (draft, looks, delivery), start and end are optional. Renders on Modal when Studio\'s cloud is set up, else on this computer. Place the file with add_broll { file, title, beat, place } or as an overlay; track renders it see-through into a motion track as a frame layer instead and returns the layer for build_scene. Credit the placement with source "hyperframes:<name>".',
      inputSchema: { type: 'object', properties: { name: { type: 'string' }, format: { type: 'string', enum: Object.keys(H.FORMATS) }, fps: { type: 'number', minimum: 1, maximum: 120 },
        quality: { type: 'string', enum: H.QUALITY }, resolution: { type: 'string', enum: H.RESOLUTIONS }, start: { type: 'number', minimum: 0 }, end: { type: 'number', exclusiveMinimum: 0 }, where,
        track: { type: 'string', description: 'A motion track (motion_new_track): render see-through into its frames/<name>/ for a scene layer.' } }, required: ['name'], additionalProperties: false },
      direct: async a => {
        if (a.track) {
          const t = E.load(a.track);
          if (!t) throw new Error('No motion track called "' + a.track + '" (motion_new_track starts one).');
          const done = await render(root(), a.name, { ...a, format: 'mov' }, { where: a.where });
          const meta = await toFrames(done.file, join(E.trackDir(t.name), 'frames', a.name), { fps: a.fps });
          return { ...done, layer: { kind: 'frames', name: a.name, count: meta.count, fps: meta.fps, x: 0, y: 0, w: meta.w, h: meta.h, at: 0 },
            next: 'Add layer to a scene\'s layers in build_scene, then credit the placement with source "' + done.source + '".' };
        }
        const done = await render(root(), a.name, a, { where: a.where });
        return { ...done, next: done.alpha ? 'A see-through overlay: place it over the picture, then credit the placement with source "' + done.source + '".'
          : 'Place it with add_broll { file, title, beat, place }, then credit the B-roll placement with source "' + done.source + '".' };
      } },
    { name: 'hyperframes_add', description: 'Add a ready-made block or component from the official HyperFrames registry (at the engine\'s own version) to a composition written with hyperframes_compose: its files land in that composition, GSAP plugins it names are copied into assets/gsap/, and its licences go into the composition\'s blocks.json. Refused when anything in it loads from the internet, when a licence file it brings is not clearly permissive (MIT, Apache-2.0, BSD, ISC, OFL, CC0, the GSAP Standard License), when a font, model, picture, video or sound in it has no licence file covering it, or when one of its files would replace a different file already in the composition. Returns the snippet that mounts it from index.html. Needs the engine on this computer (npm run hyperframes:setup) and the network to the registry.',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'The composition to add it to.' },
        block: { type: 'string', description: 'A registry item name, such as "grain-overlay" or "data-chart" (the catalog: https://hyperframes.heygen.com/catalog).' } }, required: ['name', 'block'], additionalProperties: false },
      direct: async a => addBlock(root(), a.name, a.block) },
    { name: 'hyperframes_cutout', description: 'Cut the person out of a video in a composition\'s assets/, for words behind the head: writes assets/<clip>-cutout.webm (VP9 with alpha, the clip\'s own size, frame rate and frame count) beside it. best is BiRefNet-portrait on every frame (the finest hair and cap edge); video is SAM 2.1 tracking with ViTMatte edges, quicker. The matte runs on the cloud GPU when Studio\'s cloud is on (best at 1920x1080: about 1.3 s of GPU a frame, about 45 cents a minute of video), and the edge clean-up here. It is slow: about ' + PACE + ' s a frame here, start-up included, so a 3 s clip took about 2 minutes and a 10 s clip at 25 fps is about 7. Before you start, call it with estimate: true and tell the person how long; the estimate comes from the cutouts already timed for this video and runs nothing. clips (up to 8) cuts several in one call, one after another; one that fails does not stop the others, and each says how long it took. A call must end inside your agent app\'s wait for one tool call, or the work is lost with it: in Codex that is tool_timeout_sec in ~/.codex/config.toml (npm run studio:connect -- codex sets 3600; a setup made earlier has 300, under one 10 s clip). The estimate warns past 50 minutes. Then stack the clip, the words, and the cutout on a higher data-track-index with the clip\'s own data-start, data-duration and data-media-start.',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'The composition the clip is in.' },
        clip: { type: 'string', description: 'The video, as the page names it: assets/p1.mp4.' }, clips: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'string' }, description: 'Several videos instead of clip, cut one after another.' },
        quality: { type: 'string', enum: ['best', 'video'], description: 'best (default) or video.' }, estimate: { type: 'boolean', description: 'Say how long it would take, and run nothing.' } }, required: ['name'], additionalProperties: false },
      direct: async a => {
        if (a.clip != null && a.clips != null) throw new Error('clip or clips, not both');
        if (a.clip == null && a.clips == null) throw new Error('clip or clips: the video in the composition\'s assets/, or up to 8 of them');
        const r = await cutouts(root(), a.name, a.clips ?? [a.clip], { quality: a.quality || 'best', estimate: a.estimate });
        return a.clip != null && !a.estimate ? { ...r.cutouts[0], took_s: r.took_s } : r;
      } },
    { name: 'hyperframes_cut', description: 'Say which HyperFrames compositions make this video\'s cut, in order, and the second of the video each one starts at (a 16:9 cut in two parts: [{ composition: "pressure", at: 0 }, { composition: "relief", at: 70.315 }]). The storyboard then shows each card\'s pictures from the newest render of the part playing then, in the cut\'s own frame, so the person sees the cut as rendered and not a 9:16 draft. Render each part with hyperframes_render first; a part changed after its render is said on the board. To hold the voice across cuts, supply audioTracks from jobs/<job>/assets/ on the finished clock. They replace every scene soundtrack. Without audioTracks, keep scene sound. parts: [] goes back to the draft\'s own pictures.',
      inputSchema: { type: 'object', properties: { audioTracks: Audio.schema, parts: { type: 'array', maxItems: 20, items: { type: 'object', properties: { composition: { type: 'string' }, at: { type: 'number', minimum: 0 } }, required: ['composition', 'at'], additionalProperties: false } } }, required: ['parts'], additionalProperties: false },
      direct: async a => {
        const r = root(), f = join(r, 'cut.json');
        if (!a.parts.length && a.audioTracks!==undefined) throw Error('Set the pictures before adding continuous audio.');
        if (!a.parts.length) { rmSync(f, { force: true }); return { parts: [], next: 'The storyboard shows the draft\'s own pictures again.' }; }
        const parts = WC.check(r, a.parts);
        const sound = a.audioTracks === undefined ? {} : { audioTracks: Audio.tracks(dirname(dirname(r)),a.audioTracks,parts.at(-1).end,true) };
        writeFileSync(f, JSON.stringify({ parts: parts.map(({ composition, at }) => ({ composition, at })), ...sound }, null, 1) + '\n');
        return { parts, ...sound, frame: [parts[0].w, parts[0].h], next: 'The storyboard draws its pictures from the newest render of each part (get_storyboard). A part with no render yet: hyperframes_render it.' };
      } },
    { name: 'hyperframes_read', description: 'Read back a composition written with hyperframes_compose, by you or an earlier session, to change it instead of writing it again from memory: file is index.html (default) or one of its text files (a sub-composition, css, js, json or svg; the answer lists them), from line offset (default 1), limit lines (default ' + READ.lines + ', at most ' + READ.most + '; about ' + READ.chars.toLocaleString('en-US') + ' characters an answer). next_offset says where to read on when there is more. Media is never read here: look at a composition with hyperframes_check at: [seconds].',
      inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'The composition.' }, file: { type: 'string', description: 'index.html (default), or a path the answer lists, such as compositions/intro.html.' },
        offset: { type: 'integer', minimum: 1, description: 'The first line, from 1.' }, limit: { type: 'integer', minimum: 1, maximum: READ.most, description: 'How many lines.' } }, required: ['name'], additionalProperties: false },
      direct: async a => ({ ...readText(root(), a.name, a), next: 'Change it with hyperframes_compose under the same name: send index.html and the files you change; the others stay.' }) },
    { name: 'send_to_review', description: 'Send the video as it stands to be looked at, for example on the person\'s phone: jobs/<job>/review-out/vN/ with video.mp4 (the HyperFrames cut\'s parts joined into one file, or with no cut the newest finished reel; at most 1280 wide, under 30 MB, at delivery loudness), poster.jpg and review.json (title, version, date, length, what changed, your question). Each send is a new version. It makes no reel and changes nothing else. Say in the chat what changed and what you want to know.',
      inputSchema: { type: 'object', properties: { title: { type: 'string', maxLength: 120, description: 'What this video is, in a few words.' }, changes: { type: 'array', maxItems: 12, items: { type: 'string', maxLength: 200 }, description: 'What changed since the last send, one short line each.' },
        question: { type: 'string', maxLength: 400, description: 'The one thing you want to know back.' } }, additionalProperties: false },
      direct: async a => { const jd = resolve(root(), '..', '..'); if (basename(dirname(jd)) !== 'jobs') throw new Error('Open a video first: there is none to send.'); return review(jd, a); } },
  ];
}
