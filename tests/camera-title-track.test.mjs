// In: a sparse face track and a push which peaks between face samples.
// Out: crown and eyes in the zoomed frame at the peak, with no drift before or after the effect.
import assert from 'node:assert/strict';
import camera from '../kit/camera-plan/index.cjs';
const base = {fps:8,zones:Array(8).fill([400,700,680,960,620])};
const motion = {fps:24,frames:{5:[1.2,-.1,-.1],6:[1.6,-.30,-.30],7:[1.3,-.15,-.15]}};
const out = camera.project(base,motion);
assert.equal(out.fps,24);
assert.deepEqual(out.zones[4],base.zones[0]);
assert.deepEqual(out.zones[6],[316,544,764,960,416]);
assert.deepEqual(out.zones[8],base.zones[0]);
assert.equal(Math.min(...out.zones.slice(4,9).map(z=>z[4])),416);
assert.equal(base.zones[2][4],620);
assert.equal(camera.project(base,{frames:{}}),base);
for (const push of [.4,-.4]) {
  const cut = {segs:[{in:0,out:2,zoom:1.1,push,punchY:1,head:[.5,.7]}]};
  camera.room(cut,[{a:0,b:2,titled:true,where:'above'}]);
  assert.ok(cut.segs[0].zoom*(1+Math.abs(cut.segs[0].push || 0))<=1.3);
}
const {default:pile} = await import('../kit/pile-phrase.cjs');
const during = out.zones.slice(4,9);
const head = {x0:Math.min(...during.map(z=>z[0])),x1:Math.max(...during.map(z=>z[2])),
  y1:Math.max(...during.map(z=>z[3])),crown:Math.min(...during.map(z=>z[4]))};
const tokens = [{e:{},txt:'a'},{e:{},key:true,txt:'turn'}];
assert.ok(pile.place(tokens,{head,safe:{x0:50,x1:1000,y0:100,y1:1500},behind:false,blocked:[],
  measure:(k,s)=>({w:k.txt.length*s*.5,asc:s*.75,desc:s*.1}),sizeOf:k=>k.key?180:65,tracking:()=>0}));
assert.ok(tokens.every(k=>during.every(z=>k.box[3]<z[4])), 'the whole pile clears even the closest frame');
