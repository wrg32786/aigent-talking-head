// A storyboard that needs more than 100 pictures (kit/studio/board-preview.mjs selectOf). It sits in test/, which the check runs by folder:
// a name on kit/check-studio.json is in the cloud pack, and would ask for a redeploy.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('a board of more than 100 pictures is drawn: ffmpeg refuses one sum of 101 frame terms',async t => {
  const {spawnSync,execFileSync} = await import('node:child_process');
  const {findChrome} = await import('../kit/chrome.mjs');
  const {PY} = await import('../kit/logo-fetch.mjs');
  if (spawnSync('ffmpeg',['-version']).status !== 0) return t.skip('ffmpeg unavailable');
  if (spawnSync(PY,['-c','import cv2,numpy,PIL']).status !== 0) return t.skip('Python imaging dependencies unavailable');
  try { if (!findChrome()) return t.skip('Chrome unavailable'); } catch { return t.skip('Chrome unavailable'); }
  const root = mkdtempSync(join(tmpdir(),'board-long-')), build = join(root,'build'), board = join(build,'storyboard'), N = 104;
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  mkdirSync(board,{recursive:true});
  // every frame has its number on it, seven black or white bars for its bits, so a picture from the wrong frame shows. A grey of its own for each, two levels apart,
  // was less than the compression moves: now and then two neighbours read the other way round (126, 125) and a good board failed
  execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=black:s=270x480:r=24:d=5','-vf',"geq=lum='16+219*gt(bitand(N,pow(2,floor(X*7/W))),0)':cb=128:cr=128",'-threads','1','-c:v','libx264','-crf','8',join(build,'take.mp4')]);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'take.mp4',in:0,out:5,fadeIn:0}],tail:0}));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify({runningCaptions:false,flips:[]}));
  writeFileSync(join(board,'cards.json'),JSON.stringify(Array.from({length:N},(_,i)=>({n:i+1,start:(i+.5)/24,end:(i+1.5)/24}))));
  execFileSync(process.execPath,[join(import.meta.dirname,'../kit/studio/board-preview.mjs'),build],{stdio:'pipe',timeout:115000});
  const {saved} = await import('../kit/studio/board-preview.mjs');
  const shots = saved(build).shots;
  assert.equal(shots.length,N);
  const read = JSON.parse(execFileSync(PY,['-c','from PIL import Image; import sys,json; print(json.dumps([sum((im.getpixel((int((b+.5)*im.width/7),im.height//2))>127)<<b for b in range(7)) for im in (Image.open(f).convert("L") for f in json.load(sys.stdin))]))'],{input:JSON.stringify(shots.map(s=>s.file))}));
  assert.deepEqual(read,shots.map(s=>Math.round(s.t*24)),'each card shows the frame of its own time');
  assert.ok(read.every((n,i)=>!i || n===read[i-1]+1),'one after the other: '+read.join(' '));
});
