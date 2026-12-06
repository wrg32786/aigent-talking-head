// Fill stretches of speech missing the large words of a selected pile treatment.
// In: timed words, occupied title intervals, cuts and the selected maximum phrase size.
// Out: uncovered speech, fitted cluster cues for the plan or draft, and a row based on drawn title ink.
'use strict';
const {group} = require('./phrase-group.cjs');
const {keyIndex} = require('./phrase-titles.cjs');
const GAP = 2.5;
function gaps(words, occupied) {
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
      if (cover.start-from > GAP) out.push({start:from,end:cover.start});
      from = Math.max(from,cover.end);
    }
    if (run.end-from > GAP) out.push({start:from,end:run.end});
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
function plan(beats, maxWords) {
  const words = [], titles = [];
  for (const b of beats) {
    const tokens = b.said.trim().split(/\s+/).filter(Boolean), dt = (b.end-b.start)/tokens.length;
    const line = tokens.map((word,i)=>({word,start:b.start+i*dt,end:b.start+(i+1)*dt,beat:b}));
    words.push(...line);
    for (const f of b.fires || []) {
      if (!/^title(?:Style|Build|Effect):/.test(f.id)) continue;
      const hit = require('./word-edits.cjs').find(line,f.say);
      if (hit) titles.push({start:hit.start,end:Math.max(hit.end,hit.start+(f.seconds||1.4))});
    }
  }
  const added = phrases(words,titles,beats.map(b=>b.start),maxWords);
  for (const p of added) {
    const b = words.find(w=>w.start===p.start).beat;
    b.fires.push({id:'titleBuild:'+p.build,say:p.text,fields:{hero:p.key},seconds:Math.max(.3,Math.min(30,p.end-p.start)),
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
module.exports = {gaps,phrases,plan,judge};
