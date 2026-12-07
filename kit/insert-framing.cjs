// Choose a stable source window or sharp contained foreground for a full video insert.
// In: native and destination dimensions, subject centre in source coordinates, cut inserts.
// Out: crop offsets, foreground enlargement and a judge row for the framing actually used.
'use strict';
const fs=require('node:fs'), path=require('node:path'), {execFileSync}=require('node:child_process');
const {sizeOf}=require('./fastrun.cjs');
const preferred=.50, readable=.35, limit=1.6, clamp=x=>Math.max(0,Math.min(1,x));
const landscape=require('./landscape-panel.cjs');
function geometry(native,W,H,subject=native.subject||[.5,.5],whole=false){
  const {w,h,box,sharpness,edges}=native;
  if(h>w && H>W)
    return require('./portrait-insert.cjs').vertical(native,W,H,whole);
  if(w>h && H>W && !whole && box && Number.isFinite(native.focusDetail))
    return require('./portrait-insert.cjs').compose(native,W,H);
  const cover=Math.max(W/w,H/h), contain=whole || cover>limit;
  if(box && !whole){
    const [left,top,right,bottom]=box, bw=(right-left)*w, bh=(bottom-top)*h;
    const maxScale=sharpness>=26 && bh*limit/H<preferred ? 1.9 : limit;
    if(bh>0 && bw>0 && (contain || (w>h && H>W) || bh*cover/H<preferred)){
      const scale=Math.min(maxScale, W/bw, H*.62/bh, Math.max(Math.min(cover,maxScale),H*preferred/bh));
      const even=n=>Math.max(2,Math.floor(n/2)*2);
      const sw=even(scale*w),sh=even(scale*h),fw=Math.min(W,sw),fh=Math.min(w>h && H>W ? H : even(H*.67),sh);
      const crop=(size,frame,c)=>Math.round(Math.max(0,Math.min(size-frame,size*c-frame/2)));
      const x=crop(sw,fw,subject[0]),y=crop(sh,fh,subject[1]);
      const dy=Math.round(Math.max(0,Math.min(H*.67-fh,H/3-(subject[1]*sh-y))));
      return {contain:true,scale,cover,maxScale,subjectHeight:Math.min(fh,bh*scale)/H,
        ...(w>h && H>W ? landscape.layout({sw,sh,fw,fh,x,y},W,H,edges) : {panel:{sw,sh,fw,fh,x,y,dy},room:[.075,Math.min(.70,(dy+fh)/H+.025),.80,.10]})};
    }
  }
  const scale=contain?Math.min(limit,W/w,H/h):cover;
  if(contain && w>h && H>W){
    const sw=Math.max(2,2*Math.floor(w*scale/2)),sh=Math.max(2,2*Math.floor(h*scale/2));
    return {contain,scale,cover,subjectHeight:box?(box[3]-box[1])*sh/H:null,
      ...landscape.layout({sw,sh,fw:sw,fh:sh,x:0,y:0},W,H,edges)};
  }
  const offset=(centre,room)=>room>=1 ? .5 : clamp((centre-room/2)/(1-room));
  return {contain,scale,cover,subjectHeight:box?Math.min(1,(box[3]-box[1])*h*scale/H):null,inset:scale/Math.min(W/w,H/h),cx:offset(subject[0],W/(cover*w)),cy:offset(subject[1],H/(cover*h))};
}
const video=s=>s.file && !s.skip && !s.image && !s.card && !s.repo && !s.run && !/\.(png|jpe?g|webp)$/i.test(s.file) && (!s.place || s.place==='full');
function captionBand(s,frame){
  if(!video(s) || !s.nativeFrame)return {};
  const height=frame?.h||1920;
  const {room,panel,crop}=geometry(s.nativeFrame,1080,height,s.nativeFrame.subject,s.fit==='whole');
  if(!room)return {};
  const y0=frame?.y0||0;
  const sharp=crop ? [0,y0,1080,y0+height] : panel?.landscape ? [(1080-panel.fw)/2,y0+panel.dy,(1080+panel.fw)/2,y0+panel.dy+panel.fh] : null;
  const {at,dur}=require('./insert-gaps.cjs').quantize(s);
  return {foregroundBand:true,...(sharp?{sharp,at,dur,...(crop || Number.isFinite(s.nativeFrame.focusDetail)?{quietBand:true,cx:(room[0]+room[2]/2)*1080}:{})}:{}),y:Math.round((frame?.y0||0)+(room[1]+room[3]/2)*height),line:null,arc:null};
}
const stampOf = (s,stat,n=s.nativeFrame) => [(n?.h>n?.w ? 'vertical-v1' : 'subject-v4')+(s.fit==='whole'?'-whole':''),stat.size,stat.mtimeMs,s.in||0,s.dur].join('/');
// stage() validates against the original source before uploading. Rebind that
// measurement to the identical bytes at the worker path; a copy has a new mtime.
function unpack(s,file) {
  const staged={...s,file}, n=s.nativeFrame;
  if(n?.stamp){
    const stat=fs.statSync(file), parts=String(n.stamp).split('/');
    if(parts[0]===stampOf(s,stat).split('/')[0] && +parts[1]===stat.size && +parts[3]===(s.in||0) && +parts[4]===s.dur)
      staged.nativeFrame={...n,stamp:stampOf(s,stat)};
  }
  return staged;
}
function inspect(s,build){
  const file=path.resolve(build,s.file), stat=fs.statSync(file,{throwIfNoEntry:false});
  if(!stat) return null;
  const stamp=stampOf(s,stat);
  if(s.nativeFrame?.stamp===stamp) return s.nativeFrame;
  const dims=sizeOf(file);
  if(!dims) return null;
  const local=path.join(__dirname,'..','.venv','bin','python');
  const old=[2,3].some(v=>s.nativeFrame?.stamp===stamp.replace('subject-v4','subject-v'+v)) ? s.nativeFrame : {};
  let analysis={...old,subject:old.subject||[.5,.5]};
  try {
    const data=execFileSync(process.env.PYTHON || (fs.existsSync(local)?local:'python3'),[path.join(__dirname,'insert_subject.py'),file,String(s.in||0),String(s.dur),...(dims.h>dims.w ? ['--vertical'] : dims.w>dims.h && s.fit!=='whole' ? ['--portrait'] : [])],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000});
    const result=JSON.parse(data);
    analysis=old.box && !result?.focusDetail ? {...old,edges:result?.edges||old.edges} : {...analysis,...result};
  } catch { return old.box ? old : {...analysis,...dims}; }
  return {...analysis,...dims,stamp:stampOf({...s,in:analysis.sourceIn??s.in},stat,dims)};
}
function prepare(cut,build){
  let changed=false;
  for(const s of (cut.inserts||[]).filter(video)){
    const measured=inspect(s,build);
    if(measured && measured!==s.nativeFrame){s.nativeFrame=measured;if(measured.sourceIn!=null)s.in=measured.sourceIn;changed=true;}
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
function assess(native) {
  if(native?.box && Number.isFinite(native.focusDetail)){
    const frame=geometry(native,1080,1920);
    const ok=frame.complete && frame.subjectHeight>=readable && frame.blurArea<=.25;
    return {ok,height:frame.subjectHeight,blurArea:frame.blurArea,complete:frame.complete,scale:frame.scale,
      sourceIn:native.sourceIn,target:{height:readable,blurArea:.25},...(!ok?{note:'The subject or its surrounding detail does not fit the portrait window. Prefer a closer, whole view of the same action.'}:{})};
  }
  const target={height:preferred,maxScale:limit};
  if(!native?.box) return {ok:false,target,height:null,note:'Subject size could not be measured. Look for a closer or higher-resolution clip.'};
  const frame=geometry({...native,sharpness:0},1080,1920,native.subject);
  const height=frame.subjectHeight, ok=height>=preferred-.0005 && frame.scale<=limit+.001;
  return {ok,target,height,scale:frame.scale,...(ok?{}:{note:`The subject reaches ${Math.round(height*100)}% of picture height at up to ${limit}× enlargement. Look for a closer or higher-resolution clip that reaches 50%.`})};
}
function candidate(file,duration=2,start=0) {
  if (!file || !video({file})) return null;
  return assess(inspect({file,in:start,dur:Math.max(.1,Math.min(duration||2,2))},'.'));
}
function candidateFits(file,duration,start) { return candidate(file,duration,start)?.ok ?? true; }
function encodedFrames(s,build,encoded,python){
  const saved=s.nativeFrame;
  const native=saved?.box && !(saved.h>saved.w && !saved.keyBoxes) ? saved : inspect(s,build);
  if(!native?.box)return null;
  try {
    return JSON.parse(execFileSync(python,[path.join(__dirname,'insert_screen_size.py'),path.resolve(build,s.file),
      encoded,String(s.in||0),String(require('./insert-gaps.cjs').quantize(s).at),String(s.dur),JSON.stringify(native.box),'--details',JSON.stringify(native.guard||null),JSON.stringify(native.keyBoxes||null)],{encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:30000}));
  } catch { return null; }
}
function subjectRows(cut,build,encoded,python){
  const verticalCover=[],outside=[],verticalMissing=[],keyMissing=[];
  const at=[],unknown=[],measured=[],edges=[],blur=[],covers=[],missing=[];
  for(const s of (cut.inserts||[]).filter(video)){
    const n=s.nativeFrame,h=cut.frame?.h||1920;
    const frame=n?.box && geometry(n,1080,h,n.subject,s.fit==='whole');
    const samples=encoded && encodedFrames(s,build,encoded,python);
    const height=encoded ? samples?.length ? Math.min(...samples.map(q=>q.height)) : null : frame?.subjectHeight;
    if(height==null)unknown.push(s.at);
    else {
      measured.push({at:s.at,height});
      if(height<readable)at.push({at:s.at,height,what:'insert subject too small to read'});
    }
    if(n?.h>n?.w && h>1080){
      if(samples?.length!==5)verticalMissing.push(s.at);
      for(const [i,q] of (samples||[]).entries()){
        verticalCover.push({at:s.at,sample:i,area:q.cover});
        if(!q.key)keyMissing.push(s.at);
        else if(q.key.some((v,j)=>j<2?v<-.001:v>1.001))outside.push({at:s.at,sample:i,box:q.key});
      }
    }
    if(!(n?.w>n?.h && h>1080) || s.fit==='whole')continue;
    if(!samples?.length){missing.push(s.at);continue;}
    if(samples.length<5)missing.push(s.at);
    if(frame?.complete===false || samples.some(q=>(q.guard||q.box).some((v,i)=>i<2?v<=.003:v>=.997)))
      edges.push({at:s.at,what:'Subject touches the source or portrait boundary'});
    const area=Math.max(...samples.map(q=>q.cover));
    covers.push({at:s.at,area});
    if(area>.25+.0005)blur.push({at:s.at,area});
  }
  const lowest=measured.length?Math.min(...measured.map(m=>m.height)):null;
  const size={id:'insert subject too small to read',ok:at.length?false:unknown.length?null:true,at,unknown,measured,
    ours:lowest==null ? (unknown.length?'Subject size unknown':'No full-frame video inserts') : Math.round(lowest*100)+'% minimum subject height',limit:'35%',fix:'Choose a closer shot of the same subject.'};
  const row=(id,at,fix)=>({id,at,unknown:missing,ok:at.length?false:missing.length||!encoded?null:true,fix});
  return [size,row('landscape subject fully inside portrait',edges,'Choose an interval with the whole subject visible.'),
    {...row('landscape blurred cover at most 25%',blur,'Use a closer or sharper source for this action.'),measured:covers},
    ...(verticalMissing.length || verticalCover.length ? [portraitRow('portrait blurred cover is zero',verticalCover.filter(q=>q.area>.001),verticalMissing,verticalCover),
    portraitRow('portrait key box inside every sampled frame',outside,[...verticalMissing,...keyMissing])] : [])];
  function portraitRow(id,at,unknown,measured){
    return {id,at,unknown,measured,ok:at.length?false:unknown.length?null:verticalCover.length?true:null};
  }
}
const subjectRow=(...args)=>subjectRows(...args)[0];
module.exports={unpack,assess,candidate,captionBand,candidateFits,subjectRows,subjectRow,geometry,inspect,prepare,row,video,limit};
