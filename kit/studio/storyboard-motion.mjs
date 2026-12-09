// Draw short loops around the actual transition, entrance or effect on each card.
// In: prepared preview picture, overlay page, resolved timing and card events.
// Out: looping labelled WebPs or an advisory when the requested worker is unavailable.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, mkdirSync, rmSync, renameSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {findChrome} from '../chrome.mjs';
import backend from '../cloud/backend.cjs';
import {dispatchParts} from '../cloud/stages.mjs';
import Rules from '../rules.cjs';
import Placing from '../placing.cjs';
const helper=fileURLToPath(new URL('../cloud/motion_preview.py',import.meta.url));

export function moments(cards,caps,cut,len) {
  const items=new Map();
  function add(n,at,label,lead=0) {
    if (!n || !Number.isFinite(at) || !label || at<0 || at>len) return;
    const start=Math.max(0,Math.min(Math.round((at-lead-.20)*24)/24,len-1.25));
    const key=n+'/'+start;
    if(!items.has(key)) items.set(key,{n,at,start,names:new Set()});
    items.get(key).names.add(label);
  }
  const card=t=>(cards.find(c=>c.start<=t && t<c.end) || cards.at(-1))?.n;
  for(const c of cards){
    for(const x of c.cuts || []) add(c.n,x.at,x.handle ? x.transition+' (hard cut)' : x.transition,x.lead || 0);
    for(const x of c.effects || []) add(c.n,Math.max(c.start,x.at),x.label || x.id);
  }
  for(const f of Rules.resolveTitles(caps,cut)){
    for(const label of [f.entrance,f.effect,f.build,f.flicker && 'flicker'])
      if(label && label!=='none') add(card(f.start),f.start,label);
    if(f.exit) add(card(f.end-.01),Math.min(f.end,len),f.exit,.55);
  }
  for(const f of caps.flips || []) if(f.mode!==7 && f.entrance && f.entrance!=='none') add(card(f.start),f.start,f.entrance);
  const spoken = cards.flatMap(c=>c.effects || []).filter(e=>e.placed==='spoken');
  return [...items.values()].map(({names,...x})=>({...x,label:[...names].join(' + '),
    spoken:[...new Map(spoken.filter(e=>e.at<x.start+1.25 && e.at+e.seconds>x.start)
      .map(e=>[e.id+'/'+e.at,{id:e.id,start:e.at,end:e.at+e.seconds}])).values()],
    times:Array.from({length:Math.max(1,Math.min(10,Math.ceil(len*8)))},(_,i)=>Math.min(Math.max(0,(Math.round(len*24)-1)/24),x.start+i/8))}));
}

async function localLoops(specs,pageFile,archive,temp,py){
  const browser=await chromium.launch({executablePath:findChrome()});
  try{
    const page=await browser.newPage();
    await page.goto(pathToFileURL(pageFile).href);
    await page.waitForFunction(()=>window.__ready===true);
    for(const [i,spec] of specs.entries()){
      const options=join(temp,'options.json');
      writeFileSync(options,JSON.stringify(spec));
      for(const [k,t] of spec.times.entries()){
        for(const layer of ['titles','panels','front']){
          const data=await page.evaluate(async ([t,layer])=>{
            window.seek(t,layer);
            if(typeof IMGP!=='undefined') await Promise.all(IMGP);
            await document.fonts.ready;
            window.seek(t,layer);
            return document.querySelector('#c').toDataURL().split(',')[1];
          },[t,layer]);
          writeFileSync(join(temp,layer+'-'+k+'.png'),Buffer.from(data,'base64'));
        }
      }
      execFileSync(py,[helper,'render',archive,join(temp,'out',String(i)),options,temp],{stdio:'pipe'});
    }
  }finally{await browser.close()}
}

export async function drawMotion(cards,P,dir,sig){
  const specs=moments(cards,P.caps,P.real,P.len);
  if(!specs.length) return [];
  const temp=mkdtempSync(join(dir,'.motion-')),archive=join(temp,'input.zip');
  try{
    const choice=backend.pick('motion').name, tiny=specs.length<=2;
    if(choice==='local' && !tiny) throw Error('Motion previews need a connected cloud worker for this board.');
    const py=Placing.ready()?Placing.FXPY:process.env.PYTHON || 'python3';
    execFileSync(py,[helper,'pack',P.dir,P.picture,archive],{stdio:'pipe'});
    const output=join(temp,'out');
    mkdirSync(output);
    try{
      if(choice!=='local') await dispatchParts('motion',choice,archive,output,specs);
      else await localLoops(specs,join(P.dir,'overlay.html'),archive,temp,py);
    }catch(err){
      if(!tiny || choice==='local') throw err;
      await localLoops(specs,join(P.dir,'overlay.html'),archive,temp,py);
    }
    return specs.map(({times,spoken,...m},i)=>{
      const file=join(dir,'pv-'+sig+'-motion-'+i+'.webp');
      renameSync(join(output,String(i)),file);
      return {...m,file,seconds:times.length/8};
    });
  }finally{rmSync(temp,{recursive:true,force:true})}
}
