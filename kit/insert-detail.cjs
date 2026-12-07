// Request encoded-frame texture checks for full landscape inserts with an extension.
// In: placed inserts, frame-clock caption ink from the overlay, and decoder measurements.
// Out: a measurement request per visible frame and one timed Studio judge row.
'use strict';
const framing=require('./insert-framing.cjs');
function asks(cut,shown){
  const frames={}, H=cut.frame?.h||1920, top=cut.frame?.y0||0, fps=shown.fps;
  for(const s of (cut.inserts||[]).filter(framing.video)){
    if(!s.nativeFrame)continue;
    const {panel:p}=framing.geometry(s.nativeFrame,1080,H,s.nativeFrame.subject,s.fit==='whole');
    if(!p?.landscape || (p.fh>=H && p.fw>=1080))continue;
    const rect=[(1080-p.fw)/2160,p.dy/H,(1080+p.fw)/2160,(p.dy+p.fh)/H];
    const first=Math.max(0,Math.round(s.at*fps)),end=Math.round((s.at+s.dur)*fps);
    for(let f=first;f<end;f++){
      const boxes=shown.insertCaptionBoxes ? shown.insertCaptionBoxes[f]||[] :
        shown.words.filter(w=>w.kind==='caption' && f>=w.a && f<w.b).map(w=>w.box);
      frames[f]={rect,boxes:boxes.map(([x,y,w,h])=>[x,(1920*y-top)/H,w,1920*h/H])};
    }
  }
  return frames;
}
function row(request,read,fps){
  const at=[], measured=Object.keys(request).map(f=>read?.[f]);
  for(const [f,sample] of Object.entries(read||{})){
    if(!sample.texture || !sample.caption)at.push({at:+f/fps,what:!sample.texture?'Lower 30% lacks picture detail':'Caption leaves the sharp image',variance:sample.variance});
  }
  return {id:'landscape insert detail and caption',ok:at.length ? false : measured.length && measured.every(Boolean) ? true : null,
    at,frames:measured.filter(Boolean).length,fix:'Keep the sharp source low in frame and place caption ink inside it.'};
}
function extensionRow(request,read,fps){
  const frames=Object.keys(request), at=[];
  let measured=0, peak=0;
  for(const frame of frames){
    const score=read?.[frame]?.extensionStreak;
    if(!Number.isFinite(score))continue;
    measured++; peak=Math.max(peak,score);
    if(score>2)at.push({at:Number(frame)/fps,score});
  }
  return {id:'landscape extension streaks',ok:at.length ? false : measured && measured===frames.length ? true : null,
    frames:measured,peak,at,fix:'Use a blurred, aspect-preserving cover of the source behind the sharp panel.'};
}
module.exports={asks,row,extensionRow};
