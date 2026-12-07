// Replay the selected text-only reference and the later split of a decorated seam.
import assert from 'node:assert/strict';
import look from '../kit/look.cjs';
import reference from '../kit/ref-look.cjs';
import {plainCutRow} from '../kit/studio/judge.mjs';
const held = {own:['cut'],log:[{t:2,name:'torn-paper'}]};
const only = reference.transitionPick(held,['cut']);
assert.deepEqual(only,['cut']);
assert.deepEqual(reference.transitionPick({log:[{name:'cut'}]},null),['cut']);
const segs = [{in:0,out:1},{in:1,out:2,recut:true,transition:'torn-paper'}];
reference.planCuts({segs,log:held.log,only});
assert.equal(segs[1].transition,'cut');
segs[1].transition='torn-paper';
assert.equal(look.cutsOf({segs,locks:{transitions:only}}, {})[1],null);
assert.equal(plainCutRow([{at:1,transition:'cut',ink:[23]}]).ok,false);
assert.equal(plainCutRow([{at:1,transition:'cut',ink:[]}]).ok,true);
import placing from '../kit/placing.cjs';
import rules from '../kit/rules.cjs';
const decorated = {segs:segs.map(s=>({...s,file:'camera.mp4'}))};
assert.notEqual(placing.pictureSig(decorated,'.',{}),placing.pictureSig({...decorated,locks:{transitions:only}},'.',{}));
const pinned = {segs:[segs[0],{...segs[1],transition:'cut',wordWas:{transition:'torn-paper'}}]};
const captions = {flips:[{mode:7,start:0,end:1,text:'CHANGE',exit:'polaroid'}]};
assert.equal(rules.resolveTitles(captions,pinned)[0].exit,null);
assert.equal(look.cutsOf(pinned,captions)[1],null);
const old = [{in:0,out:2},{in:2,out:3,recut:true,cadenceCut:true,transition:'torn-paper',transitionDur:.183}];
reference.planCuts({segs:old,log:held.log,only});
assert.equal(old[1].transition,'cut');
assert.equal(old[1].transitionDur,undefined);
import {execFileSync} from 'node:child_process';
import {existsSync} from 'node:fs';
const python = process.env.PYTHON || new URL('../.venv/bin/python',import.meta.url).pathname;
if (existsSync(python)) execFileSync(python,['-c',`
import numpy as np, sys
sys.path.insert(0,'kit')
from judge_frames import seam_ink
near={n:np.full((160,90),47. if n<25 else 115.,dtype=np.float32) for n in range(13,34)}
assert not seam_ink(near,25)
for x in range(90):
    y=60+x%4
    near[26][y:y+3,x]=245.
assert seam_ink(near,25)==[26]
`],{stdio:['ignore','inherit','inherit']});
