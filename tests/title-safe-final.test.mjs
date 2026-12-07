import assert from 'node:assert/strict';
import safe from '../kit/title-safe.cjs';
import areas from '../kit/safe-areas/index.cjs';
const r=areas.rect(), c=r.column, grid=areas.frame().gridCrop;
// The plan moved a settled title above the top bar and a different one past the right edge.
const words=[[.368,.099,.183,.048],[.057,.211,.842,.109]].map((box,i)=>({box,kind:'title',at:2+i,w:'word'+i}));
assert.equal(safe.judge({words},r,c,grid).at.length,2);
for(const word of words){
  const [x,y,w,h]=word.box,b={x0:x*1080,y0:y*1920,x1:(x+w)*1080,y1:(y+h)*1920};
  const k=safe.fit([b],r,c);
  const fixed=[(k.cx+(b.x0-k.cx)*k.s+k.dx)/1080,(k.cy+(b.y0-k.cy)*k.s+k.dy)/1920,w*k.s,h*k.s];
  assert.deepEqual(safe.flags([{...word,box:fixed}],r,c,grid,.01),[]);
}
const later={...words[0],time:2.25};
assert.equal(safe.judge({words:[],titleSafe:safe.flags([later],r,c,grid)},r,c,grid).at[0].at,2.25);

// The entrance clamps in device coordinates, including the quarter-scale judging canvas.
const frame = safe.entrance(r,grid,2,null,1920,.25,12,c);
assert.equal(frame.x1,12+r.x1/4);
assert.equal(frame.column.x0,12+c.x0/4);
const inside = (await import('../kit/entrance.cjs')).default.inside;
let transform;
const matrix={a:1,b:0,c:0,d:1,e:260,f:300,transformPoint:({x,y})=>({x:260+x,y:300+y})};
inside({getTransform:()=>matrix,measureText:()=>({actualBoundingBoxLeft:0,actualBoundingBoxRight:30,actualBoundingBoxAscent:15,actualBoundingBoxDescent:0}),setTransform:(...m)=>{transform=m}},'ink',0,0,frame,safe.fit);
assert.ok(transform[4]+30<=frame.column.x0);

const heavy={box:{x:100,y:200,w:280,h:90},d:[{m:[.5,0,0,.5,0,0],ink:[[16]]}]};
assert.deepEqual(safe.inkBox(heavy),{x0:96,x1:384,y0:196,y1:294});
