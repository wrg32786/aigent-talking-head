// Checks saved preview size, behind flags, crown overlap and the job report.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { check } from '../kit/studio/eye-check.mjs';
import { planEyes } from '../kit/studio/eye-plan.mjs';
const job=mkdtempSync(join(tmpdir(),'eye-check-')), board=join(job,'build/storyboard');
mkdirSync(board,{recursive:true});
const put=(file,data)=>writeFileSync(join(job,file),JSON.stringify(data));
const id='kalylsfilms/DgX1p06g24W';
const plan=planEyes(job,{reference:{url:'https://www.instagram.com/reel/DgX1p06g24W/'}},[{said:'A garden tour'}]);
assert.equal(plan.eyeRefs[0].id,id);
assert.equal(JSON.parse(readFileSync(join(job,'eye-refs.json'))).ids[0],id);
put('eye-refs.json',{ids:[id]});
const el={kind:'title',start:0,end:1,text:'Garden',final:{x0:200,y0:450,x1:900,y1:690}};
put('build/layout.json',{elements:[el,{...el,start:1,end:2},{...el,start:2,end:3,final:{...el.final,y0:100,y1:300}}]});
put('build/facezone.json',{fps:1,zones:Array(3).fill([400,700,800,950,400])});
put('build/storyboard/previews.json',{shots:[false,true,false].map((behind,i)=>({t:i+0.2,shows:{texts:[{kind:'title',text:'Garden',px:115.2,behind}]}}))});
put('build/cut.json',{segs:[{file:'take.mp4',in:0,out:3}]});
const report=check(job);
assert.deepEqual(report,JSON.parse(readFileSync(join(board,'eye.json'))));
assert.deepEqual(report.diffs.filter(d=>d.what==='title-vs-head').map(d=>d.t),[0]);
assert.match(report.diffs.find(d=>d.what==='title-size').say,/40% smaller/);
console.log('Saved eye report and head placement passed');

put('build/words.json', {'take.mp4': [[0, 0.5, 'STARLINK'], [0.5, 1, 'MINI']]});
assert.ok(check(job).diffs.some(d => d.what === 'brand-icon'));
writeFileSync(join(job, 'build/captions.js'), 'window.CAPTIONS=' + JSON.stringify({flips: [{mode:5, start:0, end:1, brand:'Starlink', logo:'satellite.svg', standIn:true}]}));
assert.ok(!check(job).diffs.some(d => d.what === 'brand-icon'));

const BP = await import('../kit/studio/board-preview.mjs');
const moments = BP.momentsOf({start:0,end:3},[{mode:0,start:0.1,end:0.5,text:'spoken'}],[]);
assert.ok(moments.some(t=>t>0.1 && t<0.5),'sample the caption during its on-screen interval');
