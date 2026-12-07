// Schedule caption phrases at headline changes on the output frame clock.
// In: resolved flips, including saved attached scenes and timed word-edit remnants.
// Out: half-open caption windows and full-word reading groups. Scene indices stay stable.
(function(root,make){
  if(typeof module==='object' && module.exports)module.exports=make();
  else root.CaptionHandoff=make();
})(this,()=>{
  const minFrames=8;
  const frame=(t,fps)=>Math.max(0,Math.ceil(t*fps-1e-6));
  const markedTitle=f=>/<h[1-6]\b|data-role=["'](?:hero|accent|brush)["']/i.test(f.html);
  const template=f=>f.mode===39 && !!f.text && /{{\s*text\s*}}/.test(f.html) && !markedTitle(f);
  function lettering(f){
    if(f.mode!==39 || !f.html || template(f))return false;
    if(markedTitle(f))return true;
    // Attached text-only titles may wrap their spans for layout. Keep rich
    // cards, images, video and other HTML graphics in their own categories.
    const inline=f.wordEdit ? f.html.replace(/<\/?(?:div|section)\b[^>]*>/gi,'') : f.html;
    return /^\s*(?:<span\b[^>]*>[^<>]+<\/span>\s*)+$/i.test(inline);
  }
  const headline=f=>f.mode===7 || lettering(f);
  const caption=f=>f.mode===0 || template(f);
  const fragment=f=>f.mode===7 && f.wordEdit && f.phrase && f.key==null && f.hero==null &&
    !f.each?.length && !f.authoredBuild && !f.pinned && !f.lock && !f.place && !f.size && f.words?.length;
  function restore(flips,changes){
    for(const {i,cues} of changes||[]){
      const f=flips[i];
      for(const k of Object.keys(f))delete f[k];
      // Keep the original index of every attached scene and its resolved look.
      Object.assign(f,cues[0]||{mode:0,start:0,end:0,text:''});
      flips.push(...cues.slice(1));
    }
  }
  function prepare(flips,{runningCaptions=true,captionStyle,fps=24,cuts=[]}={}){
    const cues=flips.filter(f=>f.joinedTitle==null && (f.mode!==0 || runningCaptions || f.fill));
    // An edit can leave a clipped prefix of the old title. Read the prefix as
    // a single caption while the title the editor actually attached stays put.
    for(const f of cues)if(fragment(f) && frame(f.end,fps)-frame(f.start,fps)<minFrames){
      f.mode=0;f.fill=true;f.readTogether=true;
    }
    const heads=cues.filter(headline).sort((a,b)=>a.start-b.start);
    // A timed support line may have been extended under the next title by a
    // sentence handoff. A brush payoff owns the frame from its first word.
    for(const h of heads.filter(h=>h.speechBlock?.emph!=null)){
      const prior=heads.find(f=>f.start===h.handoffFrom);
      for(const f of cues.filter(f=>f.mode===0 && f.start<h.start && f.end>h.start &&
        f.words?.length && f.words.every(w=>w[0]<h.start))){
        f.end=f.handoffEnd=h.start;
        f.readTogether=true;
      }
      if(prior && prior.start<h.start && prior.end>h.start)prior.end=prior.handoffEnd=h.start;
    }
    for(const f of cues.filter(f=>f.mode===0 && f.words?.length)){
      const originalEnd=f.end;
      let part=f;
      for(const h of heads.filter(h=>h.start>f.start && h.start<originalEnd)){
        const after=part.words.findIndex(w=>frame(w[0],fps)>=frame(h.start,fps));
        if(after===0){part.start=part.words[0][0];continue;}
        if(after<0)continue;
        const words=part.words.slice(after);
        part.words=part.words.slice(0,after);part.text=part.words.map(w=>w[2]).join(' ');part.end=h.start;
        part={...f,start:Math.max(words[0][0],h.start),end:originalEnd,words,text:words.map(w=>w[2]).join(' ')};
        flips.push(part);cues.push(part);
      }
    }
    let nextCaption=Infinity;
    for(const f of cues.filter(caption).sort((a,b)=>b.start-a.start)){
      const start=frame(f.start,fps);
      const boundary=heads.find(h=>frame(h.start,fps)>start);
      const shotEnd=cuts.find(t=>frame(t,fps)>start);
      const limit=Math.min(shotEnd==null?Infinity:frame(shotEnd,fps),nextCaption,boundary?frame(boundary.start,fps):Infinity);
      let stop=Math.min(frame(f.end,fps),limit);
      if(stop-start<minFrames){
        // Extend into free time first. At a cut, borrow frames from the quiet
        // end of the outgoing cue, which the reverse walk will then trim.
        if(Number.isFinite(limit) || start<minFrames)stop=Math.min(start+minFrames,limit);
        f.start=Math.max(frame(cuts.findLast(t=>frame(t,fps)<=start)||0,fps),frame(f.shotStart||0,fps),Math.min(start,stop-minFrames))/fps;
        // A cue starting exactly at a shot change cannot borrow from the
        // outgoing picture. Finish its short hold beside the incoming headline.
        const first=frame(f.start,fps);
        if(stop-first<minFrames && boundary && f.mode===0){
          stop=Math.min(first+minFrames,nextCaption,shotEnd==null?Infinity:frame(shotEnd,fps));
          const p=boundary.speechBlock;
          if(p?.emph!=null && stop/fps<=(p.emphasisAt??boundary.words?.[p.emph]?.[0]) &&
             frame(boundary.end,fps)-stop>=minFrames)
            boundary.showAfter=Math.max(boundary.showAfter||0,stop/fps);
        }
        f.readTogether=true;
        if(template(f))f.hold=true;
      }
      if(frame(f.end,fps)!==stop){f.end=stop/fps;f.handoffEnd=f.end;}
      const style=f.style||captionStyle;
      if(f.mode===0 && ['one-word','oneword'].includes(style) && f.words?.length){
        const groups=[];
        for(const w of f.words){
          const prev=groups.at(-1),n=Math.max(frame(f.start,fps),frame(w[0],fps));
          if(prev && (n-prev.frame<minFrames || stop-n<minFrames))prev.text+=' '+w[2];
          else groups.push({frame:Math.min(n,stop-minFrames),text:w[2]});
        }
        const alongside=heads.some(h=>h.start<f.end && h.end>f.start);
        if(f.readTogether || groups.length<f.words.length || alongside)f.readGroups=groups;
      }
      if(f.mode===0 && style==='kinetic' && f.words?.length && f.words.some(w=>stop-frame(w[0],fps)<minFrames)){
        f.readWords=f.words.map(([a,b,w])=>[Math.max(f.start,Math.min(a,(stop-minFrames)/fps)),b,w]);
      }
      nextCaption=frame(f.start,fps);
    }
  }
  function tokens(tokens,start,end){
    for(const k of tokens){
      if(k.e?.delay!=null || k.e?.stay!=null)continue;
      const last=Math.min(end,k.z??end);
      if(frame(last,24)-frame(k.a,24)>=minFrames)continue;
      k.a=Math.max(start,(frame(last,24)-minFrames)/24);
      k.readTogether=true;
    }
  }
  return {prepare,restore,template,lettering,headline,tokens,minFrames};
});
