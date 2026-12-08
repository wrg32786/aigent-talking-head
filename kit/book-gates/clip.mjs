// Plans an independently exported Studio clip before drafting, then gates its own build.
// In: the parent session, subjob name and extracted clip with its timed transcript
// Out: a clip-specific plan on disk or a nonzero pre-render result with located reasons
import {readFileSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import * as C from '../studio/core.mjs';
import * as Notes from '../studio/notes.mjs';
import {linesOf as spokenLines} from '../studio/storyboard.mjs';
import {plan} from '../studio/beat-plan.mjs';
import Planning from './planning.cjs';
import {reviseDraft} from './revise.mjs';
import {requireBooks} from './studio.mjs';
import {freezeForRender} from './prediction.mjs';

export function clipSteps(engine, file, name, args, output, cta) {
  const step = 'kit/book-gates/clip.mjs';
  return [[step,['plan',name,file,...(cta ? [cta] : [])]], [engine,[file,'--as-is','--name',name,'--force','--draft','--json',...args]],
    ...(cta ? [['kit/studio/cut-run.mjs',['cta','--name',name,'--text',cta]]] : []),
    [step,['review',name]], [engine,['--rebuild','--name',name,'--json','--studio-book-gate','--studio-book-review',...(output ? ['--export',output] : [])]]];
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [action,job,file,cta] = process.argv.slice(2), s = {...C.load(),job};
  try {
    if (action === 'plan') {
      if (cta) s.endCard = cta;
      const list = JSON.parse(readFileSync(join(dirname(file),'clips.json'),'utf8')).clips;
      const clip = list.find(c => basename(c.file) === basename(file));
      if (!clip) throw new Error('The selected clip needs its transcript.');
      const beats = spokenLines(clip.words.map(([start,end,word]) => ({start,end,word})))
        .map((b,i) => ({n:i+1,start:b.start,end:b.end,said:b.words.map(w=>w.word).join(' ')}));
      if (beats.length) plan(s,beats,{},false);
      else { const p = {beats:[]}; Planning.compose(p,s); Notes.setPlan(job,p); }
    } else if (action === 'review') { reviseDraft(s); requireBooks(job); }
    else if (action === 'check') freezeForRender(job,requireBooks);
    else throw new Error('Unknown book gate step.');
  } catch (e) { console.error(e.message);process.exitCode=1; }
}
