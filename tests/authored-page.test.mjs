// Exercise public-page capture against a local HTML fixture through its test lookup.
import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {join, resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {capturePage,snap} from '../kit/web-media.mjs';
import {sizeOf} from '../kit/repo-broll.mjs';
import {inserts} from '../kit/studio/lane.mjs';
import {applyLane} from '../kit/studio/broll-run.mjs';
import {findChrome} from '../kit/chrome.mjs';

test('page capture reports navigation failure without placing a card', async t => {
  const dir = mkdtempSync(join(tmpdir(),'capture-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  await assert.rejects(capturePage({dir,url:'example.test'},{snap:async()=>{throw Error('unavailable')},vault:()=>assert.fail()}),/Page capture failed: unavailable/);
});

const chrome = () => { try {return !!findChrome()} catch {return false} };
test('an editor crop reaches the lane as the captured JPEG', {skip:!chrome()}, async t => {
  const dir = mkdtempSync(join(tmpdir(),'crop-'));
  const site = createServer((_,r)=>r.end('<!doctype html><style>body{background:blue}header{height:80px;background:red}</style><header>Academy</header>'));
  await new Promise(ok=>site.listen(0,'127.0.0.1',ok));
  t.after(()=>{site.close();rmSync(dir,{recursive:true,force:true})});
  const crop = {x:20,y:16,width:180,height:48};
  let item;
  const result = await capturePage({dir,url:'http://93.184.216.34:'+site.address().port,crop},{
    snap:(u,f,o)=>snap(u,f,{...o,lookup:(_,opts,cb)=>cb(null,'127.0.0.1',4)}),
    vault:(file,m)=>{item={id:'capture',kind:'image',file,sourceUrl:m.sourceUrl,from:{what:'page',exact:m.exact}};return item.id},
  });
  assert.deepEqual(sizeOf(readFileSync(result.file)),{w:180,h:48});
  const browser = await chromium.launch({executablePath:findChrome(),args:['--no-sandbox']});
  t.after(() => browser.close());
  const decoded = await browser.newPage();
  const [red,green,blue] = await decoded.evaluate(async jpeg => {
    const img = new Image();
    img.src = 'data:image/jpeg;base64,' + jpeg;
    await img.decode();
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.drawImage(img,0,0);
    return Array.from(ctx.getImageData(100,30,1,1).data);
  }, readFileSync(result.file).toString('base64'));
  assert.ok(red>230 && green<20 && blue<20,'the chosen crop contains the red page header');
  const lane = inserts({1:{clip:result.clip,place:'full'}},[{n:1,start:0,seconds:3}],()=>item,c=>c.file);
  const cut = {};
  applyLane({cut,plan:{inserts:lane},build:dir});
  assert.equal(resolve(dir,cut.inserts[0].file),result.file);
  assert.equal(cut.inserts[0].fit,'whole');
});
