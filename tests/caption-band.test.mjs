import assert from 'node:assert/strict';
import scene from '../kit/caption-scene-color.cjs';
const caps = {flips:[{mode:0,text:'clear letters',start:0,end:2,shadow:'strong',contrast:1,contrastRead:1.3}]};
const cut = {segs:[{file:'clip',in:0,out:2}]};
assert.equal(scene.backingRow({},caps).ok,false);
function apply(clear) {
  const jobs = scene.plan(caps,cut,{inks:['#ffffff'],own:false,y:1400}, reads =>
    reads.map(r => [clear && r.rect[1] < 1300 ? 5 : 1.2,1]));
  scene.apply(caps,jobs);
}
apply(true);
assert.equal(caps.flips[0].contrastY,1304);
assert.equal(caps.flips[0].shadow,undefined);
apply(false);
assert.equal(caps.flips[0].contrastY,undefined);
assert.equal(caps.flips[0].shadow,'minimal');
assert.equal(scene.backingRow({},caps).ok,true);
