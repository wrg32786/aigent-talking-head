// A storyboard card only presents frames composed for the current edit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,statSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {storyboard} from '../kit/studio/storyboard.mjs';
import {sigOf} from '../kit/studio/board-preview.mjs';

test('raw thumbnail never substitutes for the title composition',t => {
  const root = mkdtempSync(join(tmpdir(),'card-')), job = 'sample';
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const build = join(root,'jobs',job,'build'), board = join(build,'storyboard');
  mkdirSync(board,{recursive:true});
  const take = join(build,'take.mp4');
  writeFileSync(take,'');
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'take.mp4',in:0,out:2}]}));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS={flips:[{mode:7,text:"Title",start:0,end:2}]}');
  writeFileSync(join(board,'l1-100-'+Math.round(statSync(take).mtimeMs)%1e7+'.jpg'),'');
  const card = () => storyboard(root,{job},null).cards[0];
  assert.equal(card().thumb,null);
  const file = join(board,'composed.jpg');
  writeFileSync(file,'');
  writeFileSync(join(board,'previews.json'),JSON.stringify({sig:sigOf(build),shots:[{n:1,t:1,file}]}));
  assert.equal(card().thumb,'jobs/sample/build/storyboard/composed.jpg');
});

test('a composed title has visible ink over a black take',async t => {
  const {spawnSync,execFileSync} = await import('node:child_process');
  const {findChrome} = await import('../kit/chrome.mjs');
  const {PY} = await import('../kit/logo-fetch.mjs');
  if (spawnSync('ffmpeg',['-version']).status !== 0) return t.skip('ffmpeg unavailable');
  if (spawnSync(PY,['-c','import cv2,numpy,PIL']).status !== 0) return t.skip('Python imaging dependencies unavailable');
  try { if (!findChrome()) return t.skip('Chrome unavailable'); } catch { return t.skip('Chrome unavailable'); }
  const root = mkdtempSync(join(tmpdir(),'title-pixels-')), build = join(root,'build'), board = join(build,'storyboard');
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(board,{recursive:true});
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=black:s=270x480:r=24:d=2','-threads','1',join(build,'take.mp4')]);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'take.mp4',in:0,out:2}],tail:0}));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify({runningCaptions:false,flips:[{mode:7,start:0,end:2,text:'TWO WEEKS',layer:'front'}]}));
  writeFileSync(join(board,'cards.json'),JSON.stringify([{n:1,start:0,end:2}]));
  execFileSync(process.execPath,[join(import.meta.dirname,'../kit/studio/board-preview.mjs'),build],{stdio:'pipe',timeout:115000});
  const {saved} = await import('../kit/studio/board-preview.mjs');
  const shot = saved(build).shots.find(s=>s.shows.texts.some(x=>x.text==='TWO WEEKS' && x.px>0));
  assert.ok(shot,'the sampled title is visible to the frame checker');
  const white = execFileSync(PY,['-c','from PIL import Image; import sys; print(sum(Image.open(sys.argv[1]).convert("L").histogram()[170:]))',shot.file]);
  assert.ok(Number(white)>100,'the delivered JPEG contains the title ink');
});
