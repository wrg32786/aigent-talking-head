// Judge caption bands, brush completions and the CTA against the exported lettering.
// In: cue roles, actual word extents and local contrast/texture from decoded frames.
// Out: separate rows for each hierarchy decision, with the offending words and times.
'use strict';
const norm=s=>String(s).trim().toLowerCase();
const area=w=>w.box[2]*w.box[3];
function rows(shown,pixels,encoded){
  const roles=shown.reading||[], words=shown.words;
  const bands=new Map(),ground=[],levels=[],titles=[],payoffs=[];
  const missing=[];
  let captions=0,headlines=0,asks=0,phrases=0;
  const up=r=>words.map((w,i)=>({w,i})).filter(({w,i})=>w.at===r.at &&
    (w.kind==='caption')===(r.kind==='caption') && (!encoded || encoded[i]));
  for(const r of roles){
    const drawn=up(r);
    if(r.kind==='caption' && r.band){
      captions++;
      const feet=drawn.map(({w})=>w.box[1]+w.box[3]);
      if(feet.length){
        const group=bands.get(r.section)||[];
        group.push({at:r.at,y:Math.max(...feet)*1920});bands.set(r.section,group);
      }else missing.push({at:r.at,what:'caption missing'});
    }
    const label=['headline','label','cta'].includes(r.kind) && r.ground;
    if(label){headlines++;if(!drawn.length)titles.push({at:r.at,what:'headline missing'});}
    if(r.band || label)for(const {w,i} of drawn){
      const g=pixels?.[i];
      if(!g || g.contrast<3 || g.texture>.055)(label?titles:ground).push({at:w.at,word:w.w,...g});
    }
    if(r.kind==='cta'){
      asks++;
      const key=(r.key||'').split(/\s+/).map(norm);
      const target=drawn.filter(({w})=>key.includes(norm(w.w))).map(q=>q.w);
      const height=Math.max(0,...target.map(w=>w.px));
      const other=words.filter(w=>w.kind==='title' && !roles.some(q=>q.at===w.at && q.kind==='cta'));
      const max=Math.max(0,...other.map(w=>w.px));
      if(!height || height<=max || Math.max(0,...target.map(area))<=Math.max(0,...other.map(area)))levels.push({at:r.at,cta:height,largestPeer:max});
    }
    if(r.completion){
      phrases++;
      const hero=drawn.find(({w})=>norm(w.w)===norm(r.hero))?.w;
      for(const text of r.completion){
        const w=drawn.find(({w})=>w.w===text)?.w;
        if(!w || !hero){payoffs.push({at:r.at,word:text,what:'missing from the headline or wrong case'});continue;}
        const gap=(w.box[1]-hero.box[1]-hero.box[3])*1920;
        const separated=w.box[0]>hero.box[0]+hero.box[2]+.02 || w.box[0]+w.box[2]<hero.box[0]-.02;
        if(separated || gap< -2 || gap>hero.px*.42 || w.px<hero.px*.38)
          payoffs.push({at:r.at,word:text,gap:Math.round(gap),height:w.px});
      }
    }
  }
  const drift=missing;
  for(const group of bands.values()){
    const heights=group.map(c=>c.y);
    if(Math.max(...heights)-Math.min(...heights)>18)drift.push(...group);
  }
  const row=(id,n,at)=>({id,ok:n?!at.length:null,at});
  return [row('section caption baseline',captions,drift),row('caption ground texture and contrast',captions,ground),
    row('payoff completion grouping and case',phrases,payoffs),row('CTA larger than opener and labels',asks,levels),
    row('headline ground texture and contrast',headlines,titles)];
}
module.exports={rows};
