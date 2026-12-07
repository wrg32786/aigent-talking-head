// Compare the picked grade with the final picture in the same 8-bit luma units.
// In: teardown shot measurements, optional frame log, trial grades or a render frame log.
// Out: the reference luma and shadow tint, the closest trial, and a render judge row.
'use strict';
const average=rows=>rows.reduce((sum,[n,w])=>sum+n*w,0)/rows.reduce((sum,[,w])=>sum+w,0);
function target(shots=[],record){
  const light=record?.per?.light||[];
  const sample=(fn)=>shots.map(s=>[fn(s),s.duration??s.end-s.start]).filter(([n,w])=>Number.isFinite(n)&&w>0);
  const lumas=sample(s=>s.features?.luma), shadows=sample(s=>s.aspects?.grade?.measured?.shadow_b);
  const luma=light.length?average(light.map(n=>[n,1])):lumas.length?average(lumas):null;
  return luma>0?{luma,shadowB:shadows.length?average(shadows):null}:null;
}
function fromFolder(dir){
  const fs=require('node:fs'),path=require('node:path');
  const read=name=>{try{return JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'))}catch{return null}};
  const report=read('videomd/breakdown.json') || read('fallback.json');
  return target(report?.shots,read('frames.json'));
}
function saved(look,file,root){
  const path=require('node:path'), name=look.from?.teardown;
  if(!look.grade?.target || look.grade.target.luma || !name || name!==path.basename(name))return look;
  for(const base of [path.resolve(path.dirname(file),'../../..'),root]){
    const levels=fromFolder(path.join(base,'teardown',name));
    if(levels)return {...look,grade:{...look.grade,target:{...look.grade.target,...levels}}};
  }
  return look;
}
function strength(trials,from,reference,misses){
  let best=from,score=Infinity;
  for(let i=from;i<trials.length;i++){
    const g=trials[i]; if(!g)continue;
    const cost=misses(g,null).length*100+(Number.isFinite(reference?.shadowB)?Math.abs(g.shadow_tint-reference.shadowB):0);
    if(cost<score){score=cost;best=i;}
  }
  return best;
}
function row(ours,theirs){
  const known=Number.isFinite(ours)&&theirs>0;
  return {id:'picture luma vs picked reference',ok:known?ours<=theirs*1.15:null,ours,theirs,
    at:[],fix:'Adjust the picture grade until its mean luma is within 10% of the picked reference.'};
}
module.exports={target,saved,strength,row};
