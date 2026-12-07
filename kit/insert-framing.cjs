// Choose a stable source window or sharp contained foreground for a full video insert.
// In: native and destination dimensions, subject centre in source coordinates, cut inserts.
// Out: crop offsets, foreground enlargement and a judge row for the framing actually used.
'use strict';
const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
const {sizeOf}=require('./fastrun.cjs');
const limit=1.6, clamp=x=>Math.max(0,Math.min(1,x));
function geometry({w,h,box,sharpness},W,H,subject=[.5,.5],whole=false){
  const cover=Math.max(W/w,H/h), contain=whole || cover>limit;
  if(box && !whole){
    const [left,top,right,bottom]=box, bw=(right-left)*w, bh=(bottom-top)*h;
    const maxScale=sharpness>=26?1.9:limit;
    if(bh>0 && bw>0 && (contain || (w>h && H>W) || bh*cover/H<.3)){
      const scale=Math.min(maxScale, W/bw, H*.62/bh, Math.max(Math.min(cover,maxScale),H*.35/bh));
      const even=n=>Math.max(2,Math.floor(n/2)*2);
      const sw=even(scale*w),sh=even(scale*h),fw=Math.min(W,sw),fh=Math.min(even(H*.67),sh);
      const crop=(size,frame,c)=>Math.round(Math.max(0,Math.min(size-frame,size*c-frame/2)));
      const x=crop(sw,fw,subject[0]),y=crop(sh,fh,subject[1]);
      const dy=Math.round(Math.max(0,Math.min(H*.67-fh,H/3-(subject[1]*sh-y))));
      return {contain:true,scale,cover,maxScale,subjectHeight:Math.min(fh,bh*scale)/H,
        panel:{sw,sh,fw,fh,x,y,dy},room:[.075,Math.min(.70,(dy+fh)/H+.025),.80,.10]};
    }
  }
  const scale=contain?Math.min(limit,W/w,H/h):cover;
  const offset=(centre,room)=>room>=1 ? .5 : clamp((centre-room/2)/(1-room));
  return {contain,scale,cover,subjectHeight:box?Math.min(1,(box[3]-box[1])*h*scale/H):null,inset:scale/Math.min(W/w,H/h),cx:offset(subject[0],W/(cover*w)),cy:offset(subject[1],H/(cover*h))};
}
const video=s=>s.file && !s.skip && !s.image && !s.card && !s.repo && !s.run && !/\.(png|jpe?g|webp)$/i.test(s.file) && (!s.place || s.place==='full');
function captionBand(s,frame){
  if(!video(s) || !s.nativeFrame?.box)return {};
  const height=frame?.h||1920;
  const room=geometry(s.nativeFrame,1080,height,s.nativeFrame.subject,s.fit==='whole').room;
  if(!room)return {};
  return {foregroundBand:true,y:Math.round((frame?.y0||0)+(room[1]+room[3]/2)*height),line:null,arc:null};
}
function inspect(s,build){
  const file=path.resolve(build,s.file), stat=fs.statSync(file,{throwIfNoEntry:false});
  if(!stat) return null;
  const stamp=['subject-v2',stat.size,stat.mtimeMs,s.in||0,s.dur].join('/');
  if(s.nativeFrame?.stamp===stamp) return s.nativeFrame;
  const dims=sizeOf(file);
  if(!dims) return null;
  const local=path.join(__dirname,'..','.venv','bin','python');
  let analysis={subject:[.5,.5]};
  try {
    const data=execFileSync(process.env.PYTHON || (fs.existsSync(local)?local:'python3'),[path.join(__dirname,'insert_subject.py'),file,String(s.in||0),String(s.dur)],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:15000});
    analysis=JSON.parse(data) || analysis;
  } catch { /* Use a centred crop when subject analysis is unavailable. */ }
  return {...dims,stamp,...analysis};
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
    if(scale>(frame.maxScale||limit)+.001) at.push({at:s.at,scale});
  }
  return {id:'insert foreground upscale',ok:at.length?false:unknown.length?null:true,at,unknown,fix:'Contain the sharp foreground over its blurred source.'};
}
function candidateFits(file,duration=2){
  if(!file || !video({file}))return true;
  const native=inspect({file,dur:Math.min(duration||2,2)},'.');
  return !native?.box || geometry(native,1080,1920,native.subject).subjectHeight>=.295;
}
function encodedHeight(s,build,encoded,python){
  const native=s.nativeFrame?.box?s.nativeFrame:inspect(s,build);
  if(!native?.box)return null;
  try {
    return JSON.parse(execFileSync(python,[path.join(__dirname,'insert_screen_size.py'),path.resolve(build,s.file),
      encoded,String(s.in||0),String(s.at),String(s.dur),JSON.stringify(native.box)],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000}));
  } catch { return null; }
}
function subjectRow(cut,build,encoded,python){
  const at=[],unknown=[],measured=[];
  for(const s of (cut.inserts||[]).filter(video)){
    const n=s.nativeFrame, h=cut.frame?.h||1920;
    const height=encoded?encodedHeight(s,build,encoded,python):n?.box?geometry(n,1080,h,n.subject,s.fit==='whole').subjectHeight:null;
    if(height==null) unknown.push(s.at);
    else {
      measured.push({at:s.at,height});
      if(height<.295)at.push({at:s.at,height,what:'insert subject too small to read'});
    }
  }
  return {id:'insert subject too small to read',ok:at.length?false:unknown.length?null:true,at,unknown,measured,fix:'Choose a closer shot of the same subject.'};
}
module.exports={captionBand,candidateFits,subjectRow,geometry,inspect,prepare,row,video,limit};
