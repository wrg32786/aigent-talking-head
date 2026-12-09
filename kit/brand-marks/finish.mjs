// Prepare an explicitly requested brand finish for placement or a motion scene.
// In: owner mark lookup, style, job and Studio asset folders.
// Out: reusable PNG and brand placement.
import { createHash } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { raisedTile } from './raised.mjs';
import { fetchLogo } from '../logo-fetch.mjs';
import backend from '../cloud/backend.cjs';
import { dispatch } from '../cloud/stages.mjs';

export const finishes = Object.freeze({
  raised: 'A fast name drop that needs a contrasting raised tile.',
  extruded: 'The silhouette is distinctive enough to read as a freestanding bevelled object in raking light.',
  glass: 'A polished glass lens suits a quieter reveal and gives the mark a reflective rim.',
  badge: 'A stamped enamel badge with a metal rim gives a name drop visible depth.'
});

export async function finishMark(args, dir, library, {fetch = fetchLogo, render = dispatch, raised = raisedTile, env = process.env} = {}) {
  const {style} = args;
  if (!Object.hasOwn(finishes, style)) throw Error('Unknown brand finish');
  await mkdir(dir, {recursive:true});
  const temp = await mkdtemp(join(dir,'.brand-'));
  try {
    const mark = await fetch({...args,dir:temp});
    if (!mark.found || !mark.png || !mark.sure)
      return {found:false, source:mark.source, message:'Supply the official site, mark URL or owner repository for this finish.'};
    const original = mark.svg || mark.png;
    const originalHash = createHash('sha256').update(await readFile(original)).digest('hex').slice(0,20);
    const artwork = join(dir,'owner-'+mark.slug+'-'+originalHash+(mark.svg ? '.svg' : '.png'));
    await copyFile(original,join(temp,'owner-art'));
    await rename(join(temp,'owner-art'),artwork);
    const digest = createHash('sha256').update(await readFile(mark.png)).update('finish-v2:'+style).digest('hex').slice(0,20);
    const stem = 'brandmark-'+mark.slug+'-'+style+'-'+digest;
    const file = stem+'.png', png = join(dir,file);
    if (!(await stat(png).catch(() => null))?.size) {
      const result = join(temp,'finished.png');
      if (style === 'raised') await raised(mark.png,result);
      else {
        if (backend.pick('brandmark',env).name !== 'modal') throw Error('This finish needs the Modal brand-mark stage. The raised tile can run here.');
        await render('brandmark','modal',mark.png,result,{style},env);
      }
      if (!(await stat(result)).size) throw Error('The brand-mark renderer returned an empty picture');
      await rename(result,png);
    }
    await mkdir(library,{recursive:true});
    const copy = await mkdtemp(join(library,'.brand-'));
    try {
      await copyFile(png,join(copy,file));
      await rename(join(copy,file),join(library,file));
    } finally { await rm(copy,{recursive:true,force:true}); }
    return {found:true,name:mark.name,style,png,artwork,source:mark.source,method:mark.method,license:mark.license,
      brand:{word:mark.name,logo:file,markStyle:style},scene:{template:'logo-reveal',params:{logo:png,name:mark.name,tone:mark.tone}},
      next:'Inspect the mark on the intended background. To place it, include brand in studio_set_selections.brands with the other chosen marks.'};
  } finally { await rm(temp,{recursive:true,force:true}); }
}
