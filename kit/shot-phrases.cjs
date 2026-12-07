// Divide a spoken title at visible shot changes and retain the timing and styles of its words.
// In: caption flips, cut timeline and the directory containing the build.
// Out: shot-local titles and a placement measured on the insert itself.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const clock = require('./shot-clock.cjs');
const {show} = require('./word-onset/index.cjs');
const {liftedBy} = require('./caption-breaks.cjs');
const {owner}=require('./shot-captions.cjs');
const cache = new Map();

function picture(cut, build) {
  const inserts = (cut?.inserts || []).filter(s => s && !s.skip && s.dur > 0 && (!s.place || ['full','flicker'].includes(s.place)));
  const edges = inserts.flatMap(s => [show(s.at), show(+s.at + +s.dur)]);
  const shots=clock.starts(cut || {},build).filter(s=>s.shot);
  const boundaries=entries=>[...new Set([...entries.map(s=>s.at),...edges])].sort((a,b)=>a-b);
  return {inserts,cuts:boundaries(shots.filter(s=>!s.cadence)),captionCuts:boundaries(shots)};
}

function room(s, build) {
  if (!s?.file) return null;
  const file = path.resolve(build,s.file);
  if (!fs.existsSync(file)) return null;
  if(s.nativeFrame?.box){
    const frame=require('./insert-framing.cjs').geometry(s.nativeFrame,1080,s.frameHeight||1920,s.nativeFrame.subject,s.fit==='whole');
    if(frame.room) return frame.room;
  }
  const key = JSON.stringify([file, fs.statSync(file).mtimeMs,s.in,s.dur,s.nativeFrame]);
  if (!cache.has(key)) {
    const local = path.resolve(__dirname,'../.venv/bin/python');
    const python = process.env.PYTHON || (fs.existsSync(local) ? local : 'python3');
    try {
      const out = execFileSync(python,[path.join(__dirname,'insert_text_room.py'), file, String(s.in || 0), String(s.dur),JSON.stringify(s.nativeFrame||null)], {encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:10000});
      const box = JSON.parse(out);
      if (box) cache.set(key,box);
    } catch { /* A missing image leaves placement to the regular shot layout. */ }
  }
  return cache.get(key);
}

function piece(f, group, start, end) {
  const first = group[0].i, last = group.at(-1).i;
  const authored = String(f.text).split('|').map(l=>l.trim().split(/\s+/));
  let index = 0;
  const text = authored.map(line=>line.filter(()=>{const i=index++;return i>=first && i<=last}).join(' ')).filter(Boolean).join('|');
  const words = group.map(({w})=>[Math.max(start,w[0]), Math.min(end,w[1]), ...w.slice(2)]);
  const g = {...f,start,end,words,text:index===f.words.length ? text : words.map(w=>w[2]).join(' ')};
  for (const k of ['key','hero']) {
    if (typeof g[k] === 'string' && !g.text.replaceAll('|',' ').toLowerCase().includes(g[k].toLowerCase())) delete g[k];
    if (Array.isArray(g[k])) g[k] = g[k].filter(i=>i>=first && i<=last).map(i=>i-first);
  }
  if (f.each) g.each = f.each.flatMap(e=>{
    const from = Math.max(first,e.i), to = Math.min(last+1,e.i+(e.n || 1));
    return to>from ? [{...e,i:from-first,n:to-from}] : [];
  });
  if (first) delete g.hookWord;
  return g;
}

function arrange(caps, cut, build, measure = room) {
  if (!caps?.flips?.length) return [];
  const {cuts,inserts} = picture(cut,build);
  let changed = 0;
  const titles = [];
  caps.flips = caps.flips.flatMap(f=>{
    if (!f || f.mode!==7 || f.carryOver || f.build==='built-list') return [f];
    const words = (f.words || []).map((w,i)=>({w,i})).filter(({w})=>Array.isArray(w) && Number.isFinite(w[0]) && Number.isFinite(w[1]));
    const end = Math.max(f.end,...words.map(({w})=>w[1]));
    const edges = cuts.filter(t=>t>f.start+.001 && t<end-.001);
    const bounds = [f.start,...edges,end], out = [];
    for(let j=0;j+1<bounds.length;j++){
      const a=bounds[j], b=bounds[j+1];
      const group = words.filter(({w})=>{
        const at=Math.max(f.start,owner(w,edges));
        return at>=a && at<b;
      });
      if (!group.length && (j || words.length)) continue;
      const from = j && group.length ? Math.max(a,group[0].w[0]) : a;
      const g = edges.length && group.length ? piece(f,group,from,b) : {...f,start:a,end:b};
      if(edges.length && f.build==='line' && group.length<words.length)g.shotFragment=true;
      const insert = inserts.find(s=>show(s.at)<=a && a<show(+s.at + +s.dur));
      const box = insert && measure({...insert,frameHeight:cut.frame?.h},build);
      if (box && !require('./authored-layout.cjs').fixed(g)) {
        g.shotRoom = box;
        if(insert.nativeFrame?.box && ['pile','cluster'].includes(g.build)){
          g.build='word';
          if(g.each) g.each=g.each.map(({at,place,...style})=>style);
        }
      } else delete g.shotRoom;
      out.push(g);
    }
    if (JSON.stringify(out)!==JSON.stringify([f])) changed++;
    titles.push(...out);
    return out;
  });
  // An older draft may already have generated captions for the clipped tail.
  const lifted = liftedBy(titles);
  caps.flips = caps.flips.flatMap(f=>{
    if(!f || f.mode!==0 || !f.fill || !f.words?.length) return [f];
    const words=f.words.filter(([start,,word])=>!lifted({start,word}));
    if(words.length===f.words.length) return [f];
    changed++;
    return words.length ? [{...f,words,text:words.map(w=>w[2]).join(' '),start:Math.max(f.start,words[0][0])}] : [];
  });
  if (changed) caps.flips.sort((a,b)=>(a?.start || 0)-(b?.start || 0));
  return changed ? [`titles: fitted ${changed} cues to their shots and spoken words`] : [];
}
module.exports = { picture, arrange };
