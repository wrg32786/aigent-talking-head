import assert from 'node:assert/strict';
import metric from '../kit/stem-weight.cjs';
import brush from '../kit/brush-check.cjs';
function bar(width){
  const w=64,h=100,data=new Uint8Array(w*h*4);
  for(let y=10;y<90;y++) for(let x=10;x<10+width;x++) data[4*(y*w+x)+3]=255;
  return metric.pixels(data,w,h);
}
assert.ok(bar(16)>bar(8)*1.7);
const line=(w,font,y)=>({kind:'title',stack:true,el:'title',alpha:1,w,font,start:0,box:{x:10,y,w:130,h:100,px:100}});
function flags(weight){
  const b=brush.start({fps:12,accent:'accent',stemRatio:1,stem:q=>q.font==='accent'?weight:24,stroke:()=>22});
  for(let i=0;i<8;i++) b.frame(i,i/12,[line('base','hero',0),line('accent','accent',104)]);
  return b.end().filter(f=>f.what.includes('reference proportion'));
}
assert.equal(flags(16).length,1);
assert.equal(flags(20).length,0);
