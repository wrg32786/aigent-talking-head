// Fill stretches of speech missing the large words of a selected pile treatment.
// In: timed words, occupied title intervals, cuts and the selected maximum phrase size.
// Out: uncovered speech, fitted cluster cues for the plan or draft, and a row based on drawn title ink.
'use strict';
const {group} = require('./phrase-group.cjs');
const {keyIndex} = require('./phrase-titles.cjs');
const GAP = 2.5;
function gaps(words, occupied, minimum = GAP) {
  const runs = [];
  for (const w of words) {
    if (!(w.end > w.start)) continue;
    const last = runs.at(-1);
    if (last && w.start - last.end < .8) last.end = Math.max(last.end,w.end);
    else runs.push({start:w.start,end:w.end});
  }
  const sorted = occupied.slice().sort((a,b)=>a.start-b.start), out = [];
  for (const run of runs) {
    let from = run.start;
    for (const cover of sorted) {
      if (cover.end <= from) continue;
      if (cover.start >= run.end) break;
      if (cover.start-from > minimum) out.push({start:from,end:cover.start});
      from = Math.max(from,cover.end);
    }
    if (run.end-from > minimum) out.push({start:from,end:run.end});
  }
  return out;
}
function phrases(words, occupied, cuts, maxWords) {
  const out = [];
  for (const gap of gaps(words,occupied)) {
    const edges = [gap.start,...cuts.filter(t=>t>gap.start && t<gap.end),gap.end].sort((a,b)=>a-b);
    for (let i=1;i<edges.length;i++) {
      const ws = words.filter(w=>w.start>=edges[i-1] && w.start<edges[i]);
      // With no word cap the successive short phrases accumulate in a single pile.
      // The pile layout already divides long blocks into readable rows around the face.
      const groups = maxWords ? group(ws,{maxWords,minWords:2,gap:.8}) : ws.length ? [{start:ws[0].start,words:ws}] : [];
      for (const [j,p] of groups.entries()) {
        const tokens = p.words.map(w=>w.word.trim());
        const hero = tokens[Math.max(0,keyIndex(p.words))];
        out.push({mode:7,start:p.start,end:groups[j+1]?.start ?? edges[i],text:tokens.join(' '),
          key:hero,phrase:true,snap:false,build:maxWords ? 'cluster' : 'pile',words:p.words.map((w,k)=>[w.start,w.end,tokens[k]])});
      }
    }
  }
  return out;
}
// Before a cut exists, distribute each line's words over its measured bounds.
// The draft repeats the same check against actual word and picture times.
function plan(beats, maxWords, pick = {}) {
  const words = [], titles = [];
  for (const b of beats) {
    if (pick.rate || pick.steady) b.fires = (b.fires || []).filter(f=>!f.coverage);
    const tokens = b.said.trim().split(/\s+/).filter(Boolean), dt = (b.end-b.start)/tokens.length;
    const line = tokens.map((word,i)=>({word,start:b.start+i*dt,end:b.start+(i+1)*dt,beat:b}));
    words.push(...line);
    for (const f of b.fires || []) {
      if (!/^title(?:Style|Build|Effect):/.test(f.id)) continue;
      const hit = require('./word-edits.cjs').find(line,f.say);
      if (hit) titles.push({start:hit.start,end:Math.max(hit.end,hit.start+(f.seconds||1.4))});
    }
  }
  const boundaries = beats.map(b=>b.start);
  const added = pick.rate || pick.steady ? stressed(words,titles,boundaries,pick,beats.at(-1)?.end) : phrases(words,titles,boundaries,maxWords);
  for (const p of added) {
    const b = words.find(w=>w.start===p.start).beat;
    b.fires.push({...(pick.rate || pick.steady ? {coverage:true} : {}),id:pick.steady ? 'titleStyle:hero-word' : 'titleBuild:'+p.build,say:p.text,fields:{hero:p.key},seconds:Math.max(.3,Math.min(30,p.end-p.start)),
      why:'Keep the selected large words building through this stretch of speech.'});
    delete b.plain;
  }
  return added;
}
function judge(words,shown) {
  const titles = shown.words.filter(w=>w.kind==='title' && w.box?.[3]>.055)
    .map(w=>({start:w.a/shown.fps,end:w.b/shown.fps}));
  const at = gaps(words,titles).map(g=>({at:g.start,end:g.end,what:'Only small words during this stretch of speech'}));
  return {id:'large title coverage',ok:!at.length,ours:at.length+' gaps',limit:GAP+' s',at,
    fix:'Build a short mixed-size phrase from the spoken words in each gap.'};
}
// Choose the phrase accent with the same lexical priorities as captions, using the
// measured voice level to break ties between meaningful words within a phrase.
function accent(ws) {
  const {captionHero} = require('./script-sense/index.cjs');
  const line = ws.map(w=>[w.start,w.end,w.word]);
  const kept = require('./key-words-only.cjs').keyWords([{mode:0,start:ws[0].start,end:ws.at(-1).end,words:line}]).flips[0].words;
  const candidates = ws.filter((w,i)=>kept.includes(line[i]) && captionHero([w.word]));
  if (!candidates.length) return null;
  const preferred = captionHero(candidates.map(w=>w.word))?.i;
  const score = (w,i) => (i===preferred ? 4 : 0) + (w.energy ?? -30);
  return candidates[candidates.reduce((best,w,i)=>score(w,i)>score(candidates[best],best)?i:best,0)];
}
function supportingLine(f) {
  // Studio can pin a small caption as a placed title. Every word must have
  // an explicit caption-sized treatment before the headline band is free.
  return f.mode===7 && f.declaredHero===false && f.build==='pile' && !f.stack &&
    f.words?.length && f.words.every((_,i)=>f.each?.some(e=>e.i<=i && i<e.i+(e.n||1) &&
      (e.size==='small' || Number.isFinite(e.size) && e.size<=72)));
}
function stressed(words, occupied, cuts, pick, total) {
  if (!words.length || !total) return [];
  occupied = occupied.filter(f=>!supportingLine(f));
  const period = pick.rate ? 60/pick.rate : 1;
  const target = Math.round(total/period);
  const used = new Set(occupied.filter(f=>f.mode===7 || f.mode==null && !f.blocked).map(f=>f.start)).size;
  const windows = gaps(words,occupied,.25).flatMap(g=>{
    const edges = [g.start,...cuts.filter(t=>t>g.start && t<g.end),g.end].sort((a,b)=>a-b);
    return edges.slice(1).map((end,i)=>({start:edges[i],end}));
  });
  const free = windows.reduce((sum,g)=>sum+g.end-g.start,0);
  if (target<=used) return [];
  function fit(step) {
    const out=[];
    for (const g of windows) {
      const ws = words.filter(w=>w.start>=g.start && w.start<g.end);
      const blocks = group(ws,{maxWords:Math.max(1,Math.round(ws.length*step/(g.end-g.start))),gap:.6,minDur:0});
      const hits = [];
      for (const p of blocks) {
        const w = accent(p.words);
        if (w && g.end-w.start>=.25 && (!hits.length || w.start-hits.at(-1).start>=.25)) hits.push(w);
      }
      for (const [i,w] of hits.entries()) {
        const text = w.word.replace(/^[^\p{L}\p{N}$]+|[^\p{L}\p{N}%]+$/gu,'').toUpperCase();
        out.push({mode:7,start:w.start,end:hits[i+1]?.start??g.end,text,key:text,build:pick.steady?'word':'cluster',
          words:[[w.start,Math.min(w.end,hits[i+1]?.start??g.end),text]],phrase:true,declaredHero:true,snap:false,layer:'front',place:'above',
          entrance:'none',flicker:false,effect:false,exit:false,groupCap:Math.max(.08,pick.cap || .10),coveragePile:true});
      }
    }
    return out;
  }
  const step=Math.max(.25,free/(target-used));
  let best=fit(step);
  for (const factor of [.8,.6,1.25,1.6]) {
    if (cadenceRow(used+best.length,total,pick.rate).ok!==false) break;
    const retry=fit(step*factor);
    if (Math.abs(used+retry.length-target)<Math.abs(used+best.length-target)) best=retry;
  }
  return best;
}
function cadenceRow(count,seconds,rate) {
  const ours = seconds ? Math.round(count*60/seconds) : 0;
  return {id:'large text changes per minute',ok:rate>0 ? Math.abs(ours-rate)<=.3*rate : null,
    ours,theirs:rate,at:[],fix:'Fill the uncovered phrases at their stressed words and preserve the requested titles.'};
}
function drawn(shown, seconds, rate) {
  const starts = new Set(shown.words.filter(w=>w.kind==='title' && w.box?.[3]>=.055).map(w=>w.a));
  return cadenceRow(starts.size,seconds,rate);
}
function heroFloor(f) {
  if (!f.declaredHero || f.cta || !f.key || f.key===f.text || !require('./word-clusters.cjs').is(f)) return null;
  const key=f.key.toUpperCase().split(/\s+/);
  const hero=(f.words || []).map((w,i)=>key.includes(w[2].toUpperCase()) ? i : -1).filter(i=>i>=0);
  // Only an explicit small treatment of the hero itself can lower the floor.
  const small=hero.length && hero.every(i=>f.each?.some(e=>e.size==='small' && i>=e.i && i<e.i+(e.n||1)));
  return small ? .04 : .08;
}
function heroRow(flips,shown,textFlags=[]) {
  const at=[];
  for (const f of flips.filter(f=>!f.coveragePile)) {
    const floor=f.groupCap || heroFloor(f);
    if (!floor) continue;
    const keys=f.key.toUpperCase().split(/\s+/);
    const heights=shown.words.filter(w=>w.kind==='title' && Math.abs(w.at-f.start)<.002 && keys.includes(w.w.toUpperCase())).map(w=>w.box[3]);
    const unreadable=floor<.08 && textFlags.some(flag=>Math.abs(flag.start-f.start)<.002 && flag.words?.some(w=>keys.includes(w.toUpperCase())));
    if (unreadable || !heights.length || Math.min(...heights)<floor-.002) at.push({at:f.start,what:f.key,height:heights.length?Math.min(...heights):0});
  }
  return {id:'group hero readable size',ok:!at.length,ours:at.length+' undersized heroes',at,fix:'Give the hero more room while keeping its supporting words small.'};
}
module.exports = {heroFloor,heroRow,gaps,phrases,plan,judge,stressed,cadenceRow,drawn};
