// Resolve an agent's landscape insert against already verified footage for the same action.
// In: the lane's timed inserts, slot ownership, Vault records and the job's card locks.
// Out: updated insert records with the selected source time, attribution and measurement.
import {statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PY} from '../logo-fetch.mjs';
import framing from '../insert-framing.cjs';
import subject from '../broll-fit.cjs';

const search=fileURLToPath(new URL('../insert_moment.py',import.meta.url));
const cache=new Map();
function match(first, alternatives, pathOf){
  const files=[first.file,...alternatives.map(pathOf)];
  const key=JSON.stringify([first.in,first.dur,files.map(file=>{
    const s=file && statSync(file,{throwIfNoEntry:false});
    return [file,s?.size,s?.mtimeMs];
  })]);
  if(cache.has(key))return cache.get(key);
  let pick=null;
  const original=framing.inspect(first,'.');
  if(original?.w>original?.h && !framing.assess(original).ok){
    for(const [i,item] of alternatives.entries()){
      const file=files[i+1];
      let times;
      try{
        times=JSON.parse(execFileSync(PY,[search,first.file,file,String(first.in),String(first.dur)],
          {encoding:'utf8',stdio:['ignore','pipe','ignore'],timeout:20000}));
      }catch{continue;}
      for(const time of times.sort((a,b)=>a-b)){
        const nativeFrame=framing.inspect({file,in:time,dur:first.dur},'.');
        if(!Number.isFinite(nativeFrame?.focusDetail) || !framing.assess(nativeFrame).ok)continue;
        pick={file,clip:item.id,in:nativeFrame.sourceIn??time,nativeFrame};
        break;
      }
      if(pick)break;
    }
  }
  if(cache.size>=32)cache.delete(cache.keys().next().value);
  cache.set(key,pick);
  return pick;
}

function fits(item,query){
  const result={title:item.name,tags:item.tags||[]};
  const terms=new Set([item.name,...result.tags].flatMap(s=>String(s).toLowerCase().split(/[^a-z0-9]+/)).map(subject.root));
  return !subject.fit(result,{subject:query}).clash && subject.things(query).some(w=>terms.has(subject.root(w))) &&
    subject.acts(result.title).every(w=>query.toLowerCase().includes(w));
}

export function resolve(inserts,slots,byId,pathOf,locked,select=match){
  const used=new Set(inserts.map(s=>s.clip));
  return inserts.map(s=>{
    const slot=slots[s.beat],item=byId[s.clip];
    if(!slot?.by || ['you','recipe'].includes(slot.by) || !s.src?.license?.id || !item?.query ||
      !framing.video(s) || s.fit==='whole' || locked(s.at,s.at+s.dur))return s;
    const alternatives=Object.values(byId).filter(c=>!used.has(c.id) && c.kind==='video' && c.checkedAt &&
      c.source===item.source && c.query===item.query && c.license?.id && c.extId && fits(c,item.query));
    if(!alternatives.length)return s;
    const pick=select(s,alternatives.slice(0,3),pathOf);
    if(!pick)return s;
    const c=byId[pick.clip];
    used.add(c.id);
    return {...s,...pick,src:{...s.src,source:c.source,extId:c.extId,license:c.license,
      author:c.author||null,sourceUrl:c.sourceUrl||null}};
  });
}
