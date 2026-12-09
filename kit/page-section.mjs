// Locate and capture an editor-selected section in an already open, logged-out phone page.
// In: Playwright page, document CSS box / selector / text anchors, screenshot masks and timing.
// Out: a section JPEG or an encoded viewport move, plus the measured anchor and landing boxes.
import { mkdtemp, open, rm, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import backend from './cloud/backend.cjs';
import { dispatch } from './cloud/stages.mjs';

const FPS = 24;
const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const boxOf = ({x,y,width,height}) => ({x,y,width,height});

// Report alternatives so the editor can distinguish an inline price from a sticky CTA.
async function locations(locator, includeButton = false) {
  return locator.evaluateAll((nodes, expand) => nodes.map(node => {
    const el = (expand && node.closest('button,a,[role=button]')) || node;
    const r = el.getBoundingClientRect();
    return {text:(el.innerText || '').trim().slice(0,100), x:r.x+scrollX, y:r.y+scrollY, width:r.width, height:r.height};
  }).filter(b => b.width && b.height).slice(0,8), includeButton);
}

async function locate(page, {selector, anchors = [], target_box}) {
  if (!Array.isArray(anchors) || anchors.length>12 || anchors.some(a=>typeof a!=='string' || !a.trim()))
    throw Error('Give up to 12 nonempty text anchors.');
  const bounds = await page.evaluate(() => ({width:document.scrollingElement.scrollWidth, height:document.scrollingElement.scrollHeight}));
  const root = selector ? page.locator(selector).locator('visible=true').first() : page;
  const parts = [];
  if (selector) {
    const [box] = await locations(root);
    if (!box) throw Error('No visible element matched '+selector);
    parts.push(box);
  }
  const matches = [];
  for (const anchor of anchors) {
    const boxes = await locations(page.getByText(anchor,{exact:false}).locator('visible=true'), true);
    matches.push({anchor,boxes});
    if (boxes.length && !selector) parts.push(boxes[0]);
  }
  if (!target_box && !parts.length) throw Error('No visible target. Give a document box, CSS selector or text on the page: '+anchors.join(', '));
  let box = target_box;
  if (!box) {
    const margin = selector ? 0 : 10;
    const x = Math.max(0, Math.floor(Math.min(...parts.map(b=>b.x)) - margin));
    const y = Math.max(0, Math.floor(Math.min(...parts.map(b=>b.y)) - margin));
    const right = Math.min(bounds.width, Math.ceil(Math.max(...parts.map(b=>b.x+b.width)) + margin));
    const bottom = Math.min(bounds.height, Math.ceil(Math.max(...parts.map(b=>b.y+b.height)) + margin));
    box = {x,y,width:right-x,height:bottom-y};
  }
  const {x,y,width,height} = box;
  if (![x,y,width,height].every(Number.isInteger) || x<0 || y<0 || width<1 || height<1 || x+width>bounds.width || y+height>bounds.height)
    throw Error('Target box must fit the document in CSS pixels.');
  return {target:boxOf(box),matches,bounds};
}

const scroll = (page,y) => page.evaluate(async y => {
  window.scrollTo({top:y,left:0,behavior:'instant'});
  await new Promise(r => requestAnimationFrame(()=>requestAnimationFrame(r)));
  return scrollY;
},y);

function timing(duration, hold) {
  if (![duration,hold].every(Number.isFinite) || duration<0.25 || duration>12 || hold<0 || hold>6)
    throw Error('Choose 0.25–12 seconds of motion and 0–6 seconds of end hold.');
  const {name,why} = backend.pick('page_motion');
  if (name === 'local') {
    const mode = String(process.env.STUDIO_CLOUD || backend.saved(process.env).backend || 'auto').toLowerCase();
    if (!['off','local','false','0','no'].includes(mode)) throw Error(why+'. Use cloud off explicitly for a short local capture.');
    if (duration + hold > 6) throw Error('The local page motion limit is 6 seconds including the hold.');
  }
  return {worker:name, frames:Math.round(FPS*duration), holdFrames:Math.round(FPS*hold)};
}

export async function captureSection(page, out, options, masked = {}) {
  const {mode, duration=3, hold=1} = options;
  if (!['still','scroll','zoom'].includes(mode)) throw Error('Choose still, scroll or zoom.');
  const clock = mode === 'still' ? null : timing(duration,hold);
  const view = page.viewportSize(), dpr = await page.evaluate(()=>devicePixelRatio);
  await scroll(page,0);
  await page.evaluate(()=>document.fonts.ready);
  const initial = await locate(page,options);
  // Wake lazy content at the landing before measuring it on the original layout again.
  await scroll(page,initial.target.y);
  await page.waitForTimeout(250);
  await scroll(page,0);
  let {target,matches,bounds} = await locate(page,options);
  const result = {mode,target,matches,units:'document CSS pixels',viewport:view,dpr};
  const capture = {type:'jpeg',quality:95, ...masked};
  if (mode === 'still') {
    if (target.width*target.height*dpr*dpr > 24000000) throw Error('Choose a smaller section (up to 24 megapixels).');
    // A fullPage screenshot can expose an offscreen fixed footer right across the
    // text below the fold. Frame the section inside a real, taller viewport.
    const height = Math.max(view.height, target.height + 240);
    try {
      if (height !== view.height) {
        await page.setViewportSize({...view,height});
        ({target,matches,bounds} = await locate(page,options));
      }
      const y = await scroll(page,Math.max(0,target.y-120));
      if (target.height > height || target.y-y < 0 || target.y-y+target.height > height)
        throw Error('The section reflowed outside the capture. Choose a smaller selector or document box.');
      await page.screenshot({...capture,clip:{...target,y:target.y-y},path:out});
      return {...result,target,matches,viewport:{...view,height}};
    } finally { if (height !== view.height) await page.setViewportSize(view); }
  }
  const {worker,frames,holdFrames} = clock;
  const landingY = () => Math.round(clamp(target.y+(target.height-view.height)/2,0,bounds.height-view.height));
  const tmp = await mkdtemp(join(dirname(out),'.page-motion-'));
  try {
    const input = join(tmp,'pixels.mjpg'), dest = join(tmp,'clip.mp4');
    const opts = {mode,frames,holdFrames};
    if (mode === 'scroll') {
      const end = landingY();
      const stream = await open(input,'wx');
      try {
        for (let i=0;i<frames;i++) {
          const t = i/(frames-1);
          await scroll(page,Math.round(end*t*t*(3-2*t)));
          await stream.writeFile(await page.screenshot(capture));
        }
      } finally { await stream.close(); }
      result.landing = {x:0,y:end,...view};
    } else {
      // Use a taller source to leave room for a real pan even when the final
      // section spans the full page width. CSS pixels map to three source pixels.
      const captureHeight = view.height*1.5+240;
      let clip;
      try {
        await page.setViewportSize({...view,height:captureHeight});
        ({target,matches,bounds} = await locate(page,options));
        const end = landingY();
        const top = Math.max(0,end-Math.round(view.height/2));
        clip = {x:0,y:top,width:view.width,height:view.height+end-top};
        const offset = await scroll(page,Math.max(0,top-120));
        await writeFile(input,await page.screenshot({...capture,clip:{...clip,y:top-offset}}));
        Object.assign(result,{target,matches,sourceBox:clip,viewport:{...view,height:captureHeight}});
      } finally { await page.setViewportSize(view); }
      const z = Math.max(1,Math.min(4,view.width/target.width,view.height/target.height));
      const width=view.width/z, height=view.height/z;
      const x=clamp(target.x+target.width/2-width/2,0,clip.width-width);
      const y=clamp(target.y+(target.height-height)/2-clip.y,0,clip.height-height);
      Object.assign(opts,{zoom:z,sourceHeight:clip.height*dpr,
        x:clip.width===width?0:x/(clip.width-width),y:clip.height===height?0:y/(clip.height-height)});
      result.landing = {x,y:y+clip.y,width,height};
      if (z===1 && !y) result.framing = 'The target fills the starting viewport. Choose a tighter target for a visible zoom.';
    }
    await dispatch('page_motion',worker,input,dest,opts);
    await rename(dest,out);
    return {...result,worker,seconds:(frames+holdFrames)/FPS,hold:holdFrames/FPS};
  } finally { await rm(tmp,{recursive:true,force:true}); }
}
