// Draw a planned opening with a small lead, a two-word headline and a later row.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import WO from '../kit/word-onset/index.cjs';
import {findChrome} from '../kit/chrome.mjs';
const f = {mode:7,start:0,end:1.8,text:'We saw|BLUE WATER|today',key:'BLUE WATER',build:'word',phrase:true,
  words:[[0,.2,'We'],[.42,.59,'saw'],[.625,.85,'BLUE'],[.708,1,'WATER'],[1.2,1.6,'today']]};
const caps = {flips:[structuredClone(f)]};
assert.ok(WO.hookFirst(caps).length);
assert.deepEqual(WO.hookFirst(caps),[]);
assert.deepEqual(caps.flips[0].words,f.words);
assert.equal(caps.flips[0].openingWords,4);
assert.deepEqual(WO.hookFirst({flips:[{...f,hookWord:false}]}),[]);
assert.deepEqual(WO.hookFirst({flips:[{...f,firstRowAt:.5,build:'built-list'}]}),[]);
try {findChrome()} catch {console.log('skipped drawn opening: no Chrome'); process.exit(0)}
const d=mkdtempSync(join(process.cwd(),'.test-opening-'));
try {
  for (const effect of [null,'type']) {
    writeFileSync(join(d,'cut.json'),'{"segs":[]}');
    writeFileSync(join(d,'captions.js'),'window.CAPTIONS='+JSON.stringify({...caps, flips:[{...caps.flips[0],effect,entrance:'stagger-rise'}]}));
    execFileSync(process.execPath,[join(import.meta.dirname,'../kit/render.mjs'),'1.8'],{cwd:d,env:{...process.env,THEME:'neutral',SHOWN:'only',FACECHECK:'0',TEXTCHECK:'0',WORDCHECK:'0'}});
    const shown=JSON.parse(readFileSync(join(d,'shown.json')));
    for (const word of ['we','saw','blue','water']) {
      const draw=shown.words.find(w=>w.w.toLowerCase()===word);
      assert.ok(draw && draw.full[0]/shown.fps <= .3 && draw.b/shown.fps > .3,JSON.stringify(draw));
    }
    assert.ok(shown.words.find(w=>w.w.toLowerCase()==='today').a/shown.fps >= 1.2);
  }
  console.log('PASS complete opening headline on the drawn frames');
} finally {rmSync(d,{recursive:true,force:true})}
