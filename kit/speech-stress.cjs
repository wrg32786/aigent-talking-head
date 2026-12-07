// Locate a brush word's accented syllable on the existing speech clock.
// In: the transcript, source segments and measured audio energy inside that word.
// Out: the frame on which the brush word should land.
'use strict';
const path=require('path'), {spawnSync}=require('child_process');
const {SR,envelopeFromSamples}=require('./cutpoints.cjs');
const {show,LEAD}=require('./word-onset/index.cjs');
const {norm}=require('./spoken.cjs');

function rise({e,hop}) {
  // A sustained vowel carries stress. Average out short consonant spikes.
  const width=Math.max(1,Math.round(.045/hop));
  if(e.length<width)return 0;
  const levels=[];
  let sum=0;
  for(let i=0;i<e.length;i++){
    sum+=e[i];
    if(i>=width)sum-=e[i-width];
    if(i>=width-1)levels.push(sum/width);
  }
  const peak=levels.indexOf(Math.max(...levels));
  let onset=peak;
  while(onset>0 && levels[onset-1]>=levels[peak]-8)onset--;
  return onset*hop;
}

function align(flips,spec,words,segments,build) {
  for(const f of flips){
    const p=spec[f.start];
    if(p?.emph==null || f.mode!==7)continue;
    const word=norm(f.text.trim().split(/[\s|]+/)[p.emph]);
    const target=Number(f.words?.[p.emph]?.[0]??f.start);
    const timed=words.filter(w=>norm(w.word)===word && w.end>f.start && w.start<f.end)
      .sort((a,b)=>Math.abs(a.start-target)-Math.abs(b.start-target))[0];
    if(!timed)continue;
    p.emphasisAt=Math.max(f.start,timed.start);
    const start=timed.heard??timed.start,segment=segments.find(g=>g.start<=start && g.end>start);
    if(!segment?.s.file)continue;
    const duration=Math.min(timed.end,segment.end,f.end)-start;
    if(duration<.18 || duration>3)continue;
    const input=segment.s.in+start-segment.start;
    const audio=spawnSync('ffmpeg',['-v','error','-ss',String(input),'-t',String(duration),'-i',
      path.resolve(build,segment.s.file),'-vn','-ac','1','-ar',String(SR),'-f','f32le','-'],
      {stdio:['ignore','pipe','ignore']});
    if(audio.status!==0 || !audio.stdout?.length)continue;
    const samples=Float32Array.from({length:Math.floor(audio.stdout.length/4)},(_,i)=>audio.stdout.readFloatLE(i*4));
    const accent=show(start+rise(envelopeFromSamples(samples))-LEAD);
    p.emphasisAt=Math.max(p.emphasisAt,Math.min(accent,timed.end-1/24));
  }
}
module.exports={align,rise};
