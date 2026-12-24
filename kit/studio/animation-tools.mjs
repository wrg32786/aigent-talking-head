// Turn a custom HyperFrames composition into one timed shot in Studio's regular talking-head edit.
// In: a live Studio session, an authored project and one start time on the approved transcript's draft.
// Out: word timings or the new shot, with its credit for the agent's storyboard. No final reel is approved here.
import { basename, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as engine from '../hyperframes/engine.mjs';
import * as cuts from './wide-cut.mjs';
import * as library from './broll.mjs';

const route = '/api/broll/animation';
const port = { type:'number' };
const clock = { type:'number', minimum:0 };
export function animationTools({ root, get, post, agent, hf = engine, add = library.add }) {
  return [
    { name:'get_animation_cues',
      description:'Plan animated B-roll from this talking-head draft. Read a minute of edited words, spoken times, existing shots, exact canvas and revision. Use next for longer videos. Compose the visual in hyperframes_compose, check stills and call place_animated_broll.',
      inputSchema:{ type:'object', properties:{ from:clock, port }, additionalProperties:false },
      direct:a => get(a, route + '?from=' + encodeURIComponent(a.from ?? 0)) },
    { name:'place_animated_broll',
      description:'Check and render a HyperFrames scene locally and place its whole duration over the speaker at a spoken time. Preserves the voice and other shots. Use get_animation_cues before each placement, and hyperframes_check with stills before placing. The usual storyboard review and final render still apply.',
      inputSchema:{ type:'object', properties:{
        name:{ type:'string', pattern:'^[a-z0-9][a-z0-9-]{0,47}$', description:'Name used in hyperframes_compose.' },
        at:clock, job:{type:'string'}, revision:{type:'string',description:'From get_animation_cues for this draft.'},
        why:{type:'string',minLength:1,maxLength:300,description:'What this animation explains.'},
        cleanPicture:{type:'boolean',description:'Set true only for a full-frame animation that carries its own text. Hide Studio captions, titles and stickers during this shot. The voice continues. Default false.'},
        replace:{type:'string',description:'Only for a requested revision. Exact clip ID of the existing animation at this same time.'}, port
      }, required:['name','at','job','revision','why'],additionalProperties:false },
      direct:async a => {
        const dir = root();
        if (basename(dirname(dirname(dir))) !== a.job) throw new Error('Reopen the intended job and refresh get_animation_cues.');
        const [scene] = cuts.check(dir,[{composition:a.name,at:0}]);
        const payload = { name:a.name, at:a.at, seconds:scene.end, w:scene.w, h:scene.h, job:a.job,
          revision:a.revision, why:a.why, cleanPicture:a.cleanPicture, replace:a.replace, by:agent() };
        const signature = () => createHash('sha256').update(readFileSync(hf.needDir(dir,a.name) + '/index.html')).digest('hex');
        const same = signature();
        await post(a, route, payload);
        const check = await hf.check(dir,a.name,{full:true});
        if (!check.ok || check.browserSkipped) throw new Error('Fix the scene before placing it. Run hyperframes_check with full and at for the details.');
        const result = await hf.render(dir,a.name,{format:'mp4',fps:24,quality:'delivery'},{where:'local'});
        if (root() !== dir || same !== signature()) throw new Error('The scene or video changed while rendering. Refresh the storyboard and check it again.');
        if (Math.abs(result.seconds - scene.end) > .05) throw new Error('The rendered duration differs from the scene. Check its timing before placing.');
        await post(a,route,payload);
        const clip = add(result.file,{source:'agent',title:a.name.replaceAll('-',' '),tags:['animation','hyperframes',a.name]});
        const shot = await post(a,route,{ ...payload,clip:clip.id });
        return { ...shot, file:result.file, why:a.why, next:'Check this shot and the return to the speaker in get_storyboard. Credit its source and why in studio_plan_video. Show the updated cut for approval before final export.' };
      } }
  ];
}
