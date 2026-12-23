// A continuing portrait preview that lifts out of the editor and settles into a phone.
// In: the open composition root, its media roots, the screen, reel, preview box, timing and approved look.
// Out: one editable HyperFrames composition plus times to check. No render, approval or cut changes.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { compose, probeVideo, validateAssets } from './engine.mjs';
import H from './index.cjs';

const seconds = { type: 'number', minimum: 0, maximum: 120 };
const pixel = { type: 'integer', minimum: 0 };
const colour = { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' };
const properties = {
  name: { type: 'string', description: 'A fresh composition name. Existing work is never replaced.' },
  screen: { type: 'string', description: 'Editor screenshot (.png, .jpg) or locked camera screen recording (.mp4), with the preview visible.' },
  reel: { type: 'string', description: 'The finished 9:16 MP4 from this job. Its sound plays once.' },
  x: { ...pixel, description: 'Left of the preview picture in the original screen file, in pixels.' },
  y: { ...pixel, description: 'Top of the preview picture in original pixels.' },
  width: { ...pixel, minimum: 1 }, height: { ...pixel, minimum: 1 },
  background: { ...colour, description: 'Background from the approved look.' },
  accent: { ...colour, description: 'Accent from the approved look.' },
  duration: { ...seconds, minimum: 2, description: 'Scene length in seconds at 25 fps. Trim the media to start together.' },
  lift: { ...seconds, description: 'When the reel leaves the preview, in seconds.' },
  returnAt: { ...seconds, description: 'Optional start of the return to the editor. Each move takes 0.8 s.' },
};

const FPS = 25, MOVE = 20, HOLD = 10;
function frame(t, key) {
  const n = Math.round(t * FPS);
  if (!Number.isFinite(t) || t < 0 || t > 120 || Math.abs(t * FPS - n) > 1e-6)
    throw new Error(key + ': choose a time on the 25 fps grid (steps of 0.04 seconds).');
  return n;
}

function validate(a) {
  if (!H.okName(a.name)) throw new Error('Choose a short lower case name with letters, numbers and dashes.');
  for (const key of ['background', 'accent']) {
    if (typeof a[key] !== 'string' || !/^#[0-9a-f]{6}$/i.test(a[key])) throw new Error(key + ': supply a six-digit hex colour from the look.');
  }
  for (const key of ['x', 'y', 'width', 'height']) {
    if (!Number.isSafeInteger(a[key]) || a[key] < properties[key].minimum) throw new Error(key + ': supply original pixel coordinates.');
  }
  const end = frame(a.duration, 'duration'), lift = frame(a.lift, 'lift');
  const back = a.returnAt === undefined ? end : frame(a.returnAt, 'returnAt');
  if (end < 2 * FPS || back < lift + MOVE + HOLD || (a.returnAt !== undefined && back + MOVE > end))
    throw new Error('Allow 2–120 seconds overall, 0.8 seconds per move and 0.4 seconds to see the phone.');
  if (typeof a.screen !== 'string' || !/\.(png|jpe?g|mp4)$/i.test(a.screen) || typeof a.reel !== 'string' || !/\.mp4$/i.test(a.reel))
    throw new Error('Use a PNG, JPEG or MP4 screen and a portrait MP4 reel.');
}

function checkMedia(a, screen, reel, moving) {
  if (!(screen.w > 0 && screen.h > 0) || a.x + a.width > screen.w || a.y + a.height > screen.h)
    throw new Error('The preview must sit completely inside the screen. Measure the source image in pixels.');
  if (Math.abs(a.width - a.height * 9 / 16) > 1 || !(reel.h > 0 && Math.abs(reel.w - reel.h * 9 / 16) <= 1))
    throw new Error('Use a 9:16 reel and measure just the picture, leaving out the player controls and bars.');
  for (const [key, m] of [['reel', reel], ...(moving ? [['screen', screen]] : [])]) {
    if (!(m.seconds >= a.duration - 0.001 && m.frames >= Math.ceil(a.duration * m.fps - 0.001)))
      throw new Error(key + ': use a constant frame rate clip covering the entire scene, or reduce duration.');
  }
}

function scene(a, screen, plate, moving, sound) {
  // The editor and the rectangle use one "contain" fit, even with a non-16:9 capture.
  const fit = Math.min(1920 / screen.w, 1080 / screen.h);
  const start = {
    x: (a.x + a.width / 2 - screen.w / 2) * fit,
    y: (a.y + a.height / 2 - screen.h / 2) * fit,
    scaleX: a.width * fit / 522, scaleY: a.height * fit / 928,
    rotationY: 0, rotationZ: 0,
  };
  const at = a.lift, move = MOVE / FPS, leave = a.returnAt ?? a.duration;
  const timing = 'class="clip" data-start="0" data-duration="' + a.duration + '"';
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=1920, height=1080">
<script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
<style>
html,body,#stage{margin:0;width:1920px;height:1080px;overflow:hidden}
#stage{position:relative;perspective:2400px;background:${a.background}}
#light{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 54%,${a.accent}55,transparent 63%)}
#editor{position:absolute;inset:0;width:100%;height:100%;object-fit:contain}
#phone{position:absolute;left:699px;top:76px;width:522px;height:928px;transform-style:preserve-3d}
#rim{position:absolute;inset:-16px;border-radius:72px;opacity:0;transform:translateZ(-2px);
  background:linear-gradient(130deg,white,${a.background} 16%,${a.accent} 48%,white 72%,${a.background});
  box-shadow:0 30px 60px rgb(0 0 0 / .45),inset 0 0 0 2px rgb(255 255 255 / .55)}
#rim:after{content:"";position:absolute;inset:4px;border-radius:69px;background:black}
#glass{position:absolute;inset:0;overflow:hidden}
#picture{display:block;width:100%;height:100%}
#shine{position:absolute;inset:0;opacity:0;background:linear-gradient(112deg,transparent 39%,rgb(255 255 255 / .13) 49%,transparent 50%) 100% 0/350% 100%}
</style></head><body>
<div id="stage" data-composition-id="main" data-width="1920" data-height="1080" data-start="0" data-duration="${a.duration}">
  <div id="light"></div>
  ${moving ? '<video id="editor" ' + timing + ' data-track-index="0" muted data-volume="0" playsinline src="' + plate + '"></video>' : '<img id="editor" src="' + plate + '" alt="">'}
  <div id="phone">
    <div id="rim"></div>
    <div id="glass">
      <video id="picture" ${timing} data-track-index="1" ${sound ? 'data-has-audio="true" data-volume="1"' : 'muted'} playsinline src="assets/reel.mp4"></video>
      <div id="shine"></div>
    </div>
  </div>
</div>
<script>
  window.__timelines = window.__timelines || {};
  const tl = gsap.timeline({paused:true});
  const dock = ${JSON.stringify(start)};
  tl.set("#phone",dock,0);
  tl.to("#editor",{opacity:0,duration:0.36,ease:"power2.out"},${at});
  tl.to("#phone",{x:0,y:0,scaleX:1,scaleY:1,rotationY:-12,rotationZ:-2.5,duration:${move},ease:"power3.inOut"},${at});
  tl.to("#rim",{opacity:1,duration:0.24},${at});
  tl.to("#glass",{borderRadius:57,duration:0.42},${at});
  tl.to("#shine",{backgroundPosition:"0% 0%",opacity:1,duration:0.78,ease:"sine.inOut"},${at + .16});
  tl.to("#phone",{rotationY:8,rotationZ:1.5,ease:"sine.inOut",duration:${leave - at - move}},${at + move});
  ${a.returnAt === undefined ? '' : `tl.to("#phone",{...dock,duration:${move},ease:"power3.inOut"},${leave});
  tl.to("#glass",{borderRadius:0,duration:0.4},${leave + .36});
  tl.to("#rim",{opacity:0,duration:0.22},${leave + .54});
  tl.to("#editor",{opacity:1,duration:0.38},${leave + .42});`}
  tl.to("#light",{scale:1.18,duration:${a.duration},ease:"sine.inOut"},0);
  window.__timelines["main"] = tl;
</script></body></html>`;
}

async function reveal(root, media, a) {
  validate(a);
  const ext = extname(a.screen).toLowerCase(), moving = ext === '.mp4';
  const assets = [{from: resolve(a.screen), to: 'assets/editor' + ext}, {from: resolve(a.reel), to: 'assets/reel.mp4'}];
  validateAssets(assets, media);
  const [screen, reel] = await Promise.all(assets.map(f => probeVideo(f.from)));
  checkMedia(a, screen, reel, moving);
  const {stdout} = await promisify(execFile)('ffprobe', ['-v','error','-select_streams','a:0',
    '-show_entries','stream=codec_type','-of','csv=p=0',assets[1].from], {timeout: 10000});
  const html = scene(a, screen, assets[0].to, moving, stdout.trim() === 'audio');
  if (existsSync(join(root, a.name))) throw new Error('Choose a new composition name. This one already exists.');
  const result = compose(root, {name: a.name, html, assets}, {media});
  const checks = [0, a.lift + .4, a.lift + .8, ...(a.returnAt === undefined ? [] : [a.returnAt + .4]), a.duration - .04];
  return {...result, check: {name: a.name, full: true, at: checks.map(t => +t.toFixed(2))},
    next: 'Use hyperframes_check with check above. Review the fit and motion before rendering at 25 fps. No cut was changed.'};
}

export function phoneTool({root, media}) {
  return {
    name: 'hyperframes_phone_reveal',
    description: 'Make a 1920x1080 product showcase scene. One playing portrait reel lifts out of a fixed editor preview into a phone and can return. Supply local media from the open job, the preview box in original screen pixels and the approved look. See the product-showcase skill. Writes a new composition only.',
    inputSchema: {type: 'object', properties, required: Object.keys(properties).filter(key => key !== 'returnAt'), additionalProperties: false},
    direct: async a => reveal(root(), await media(), a),
  };
}
