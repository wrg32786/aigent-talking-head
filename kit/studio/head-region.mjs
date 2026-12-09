// Read the presenter's tracked geometry or sample selected frames of the current picture.
// In: open job, optional one-based source take, seconds on that timeline.
// Out: head and upper shoulder bounds in 1080 by 1920 pixels, with their measurement source.
import {existsSync,mkdtempSync,readFileSync,rmSync,readdirSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import Placing from '../placing.cjs';
import Head from '../head-front.cjs';
import {dispatch} from '../cloud/stages.mjs';
import {asRendered} from './as-rendered.mjs';
import {saved} from './board-preview.mjs';

export async function headRegion(dir, footage, {times,take}, run = dispatch) {
  if (!Array.isArray(times) || !times.length || times.length>24 || times.some(t=>!Number.isFinite(t)||t<0))
    throw Error('Supply 1 to 24 nonnegative times.');
  const build = join(dir,'build'), root = dirname(dirname(dir)), options = {times};
  const result = {frame:[1080,1920],box:'[left, top, right, bottom] pixels',clock:take ? 'source take '+take : 'draft'};
  let file, rows;
  if (take != null) {
    if (!Number.isInteger(take) || !footage?.[take-1]) throw Error('Choose a numbered take from the open video.');
    file = resolve(root,footage[take-1]);
  } else {
    const {cut,caps} = asRendered(build);
    if (!cut) return {...result,why:'Choose a source take before the first draft.'};
    const sig = Placing.pictureSig(cut,build,caps), face = Placing.kept(build,sig).face;
    const preview = saved(build) || saved(build,'6');
    if (face) {
      const zones = Placing.zones(face,cut);
      const indices = times.map(t=>Math.round(t*face.fps));
      options.zones = indices.map(i=>zones[i] || null);
      rows = indices.map((n,i)=>{
        const z = zones[n], raw = face.zones[n], measured = face.regions?.[n], head = Head.head(z);
        const project = b => b && b.map((v,k)=>Math.round(z[k%2]+(v-raw[k%2])*(z[2]-z[0])/(raw[2]-raw[0])));
        return {at:times[i],head:z && measured?.head ? project(measured.head) : head && [head.x0,head.y0,head.x1,head.y1],
          shoulders:z && measured ? project(measured.shoulders) : null,source:measured ? 'person mask' : 'face track'};
      });
      if (indices.every(n => !zones[n] || Object.hasOwn(face.regions || {},n))) return {...result,samples:rows};
    }
    const keep = join(build,'quick','keep');
    if (preview && existsSync(keep)) {
      const names = readdirSync(keep);
      const name = preview.picture || names.find(n=>/^all-[a-f0-9]+\.mp4$/.test(n));
      if (name) file = join(keep,basename(name));
    }
    if (!file && existsSync(join(build,'base.sig')) && readFileSync(join(build,'base.sig'),'utf8')===sig && !cut.inserts?.length) {
      if (cut.mask && face && existsSync(resolve(build,cut.mask))) {file=resolve(build,cut.mask);options.matte=true}
      else file=join(build,'base.mp4');
    }
  }
  if (!file || !existsSync(file)) return {...result,samples:rows || [],why:'No current picture for a mask measurement. Sample a source take or draft the current cut.'};
  const temp = mkdtempSync(join(tmpdir(),'head-region-')), out = join(temp,'regions.json');
  try {
    const backend = process.env.STUDIO_CLOUD === 'modal' ? 'modal' : 'local';
    const env = backend === 'local' && Placing.ready() ? {...process.env,PYTHON:Placing.FXPY} : process.env;
    await run('head_region',backend,file,out,options,env);
    return {...result,source:'person mask',samples:JSON.parse(readFileSync(out))};
  } catch {
    return {...result,samples:rows || [],why:'The person mask measurement failed. Check the selected processing backend and mask model.'};
  } finally {rmSync(temp,{recursive:true,force:true})}
}
