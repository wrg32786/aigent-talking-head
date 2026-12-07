// Choose a stable source window or sharp contained foreground for a full video insert.
// In: native and destination dimensions, subject centre in source coordinates, cut inserts.
// Out: crop offsets, foreground enlargement and a judge row for the framing actually used.
'use strict';
const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
const {sizeOf}=require('./fastrun.cjs');
const limit=1.6, clamp=x=>Math.max(0,Math.min(1,x));
function geometry({w,h},W,H,subject=[.5,.5],whole=false){
  const cover=Math.max(W/w,H/h), contain=whole || cover>limit;
  const scale=contain?Math.min(limit,W/w,H/h):cover;
  const offset=(centre,room)=>room>=1 ? .5 : clamp((centre-room/2)/(1-room));
  return {contain,scale,cover,inset:scale/Math.min(W/w,H/h),cx:offset(subject[0],W/(cover*w)),cy:offset(subject[1],H/(cover*h))};
}
const video=s=>s.file && !s.skip && !s.image && !s.card && !s.repo && !s.run && !/\.(png|jpe?g|webp)$/i.test(s.file) && (!s.place || s.place==='full');
function inspect(s,build){
  const file=path.resolve(build,s.file), stat=fs.statSync(file,{throwIfNoEntry:false});
  if(!stat) return null;
  const stamp=[stat.size,stat.mtimeMs,s.in||0,s.dur].join('/');
  if(s.nativeFrame?.stamp===stamp) return s.nativeFrame;
  const dims=sizeOf(file);
  if(!dims) return null;
  const local=path.join(__dirname,'..','.venv','bin','python');
  let subject=[.5,.5];
  try {
    const data=execFileSync(process.env.PYTHON || (fs.existsSync(local)?local:'python3'),[path.join(__dirname,'insert_subject.py'),file,String(s.in||0),String(s.dur)],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:15000});
    subject=JSON.parse(data) || subject;
  } catch { /* Use a centred crop when subject analysis is unavailable. */ }
  return {...dims,stamp,subject};
}
function prepare(cut,build){
  let changed=false;
  for(const s of (cut.inserts||[]).filter(video)){
    const measured=inspect(s,build);
    if(measured && measured!==s.nativeFrame){s.nativeFrame=measured;changed=true;}
  }
  return changed;
}
function row(cut,build){
  const at=[],unknown=[];
  for(const s of (cut.inserts||[]).filter(video)){
    const dims=s.nativeFrame || sizeOf(path.resolve(build,s.file));
    if(!dims){unknown.push(s.at);continue;}
    const frame=geometry(dims,1080,cut.frame?.h||1920,dims.subject,s.fit==='whole');
    const scale=s.nativeFrame?frame.scale:s.fit==='whole'?Math.min(1080/dims.w,(cut.frame?.h||1920)/dims.h):frame.cover;
    if(scale>limit+.001) at.push({at:s.at,scale});
  }
  return {id:'insert foreground upscale',ok:at.length?false:unknown.length?null:true,at,unknown,fix:'Contain the sharp foreground over its blurred source.'};
}
module.exports={geometry,inspect,prepare,row,video,limit};
