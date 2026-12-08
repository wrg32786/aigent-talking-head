import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync} from 'node:fs';
import {execFileSync, spawnSync} from 'node:child_process';
import {join, basename} from 'node:path';
import {fileURLToPath} from 'node:url';
import {moves, reviewRows, writeStrips} from '../kit/studio/camera-review.mjs';
import {bookPlan} from './fixtures/book-plan.mjs';
import Score from '../kit/book-gates/score.cjs';
import Gates from '../kit/book-gates/index.cjs';
import Calibration from '../kit/book-gates/calibration.cjs';
import {freezeForRender, scorePre} from '../kit/book-gates/prediction.mjs';
import Snapshots from '../kit/snapshots.cjs';
import {defaultState} from '../kit/studio/core.mjs';
import {review} from '../kit/studio/render-review.mjs';
import {PY} from '../kit/logo-fetch.mjs';

const root = fileURLToPath(new URL('../',import.meta.url));
const book = Gates.load().find(b => b.id === 'visual-design');
test('strips stay within moving intervals on the frame grid and ignore static or skipped shots', () => {
  const cut = {segs:[{in:0,out:1},{in:1,out:2,zoom:1.2},{in:2,out:3}],tail:0,
    inserts:[{at:.2,dur:.5,file:'p.jpg'},{at:1,dur:.5,skip:true},{at:1.5,dur:1}]};
  const strips = moves(cut, {shots:[{push:-.05},{},{bigPunch:true,punchDelay:.25}],
    inserts:[{},{},{fx:{motion:'drift'}}]}, [{fx:'slow-push',start:-.1,end:.5},{fx:'slow-push',start:4,end:5}]);
  assert.deepEqual(strips.map(s => s.label), ['Pull out','slow-push','Photo push','Insert drift','Punch in']);
  assert.deepEqual(strips[0].times,[0,.25,.5,.708,.958]);
  assert.equal(strips.at(-1).times[0],2.25);
  assert.ok(strips.at(-1).times.at(-1) < 2.55);
});
test('only a near-black interior between lit samples fails the existing attention rule', () => {
  const strip = {label:'Push in',times:[0,.25,.5,.75,1]};
  const rows = light => reviewRows([strip], (_,i) => light[i]);
  for (const light of [[6,6,6,6,6],[6,12,25,50,90],[60,60,80,10,5]]) assert.equal(rows(light)[0].ok,true);
  assert.deepEqual(rows([30,null,0,25,30]),[]);
  const checks = rows([30,30,0,25,30]);
  assert.equal(checks[0].at[0].at,.5);
  const card = Score.scoreBook(book,{stage:'pre',plan:bookPlan(),storyboard:{checks}});
  assert.ok(card.hardFails.includes('attention'));
  assert.match(card.rules.find(r => r.rule === 'attention').evidence,/dark between visible frames/);
});

const ready = spawnSync('ffmpeg',['-version']).status === 0 && spawnSync(PY,['-c','import cv2, numpy']).status === 0;
test('review measures a synthetic strip and the archived move on the MP4, then calibrates attention',
  {skip:ready ? false : 'needs ffmpeg and Python with OpenCV'}, async t => {
    mkdirSync(join(root,'jobs'),{recursive:true});
    const dir = mkdtempSync(join(root,'jobs','camera-strip-')), job = basename(dir);
    t.after(() => rmSync(dir,{recursive:true,force:true}));
    const file = join(dir,'reel-v1.mp4'), build = join(dir,'build'), historyDir = join(dir,'history');
    mkdirSync(build);
    const cut = {segs:[{file,in:0,out:1,push:.05}],tail:0,inserts:[]};
    const cameraMoves = moves(cut,{shots:[{push:.05}],inserts:[]});
    const times = cameraMoves[0].times;
    // The storyboard's middle frame is missing its subject. The encoded video retains it.
    const images = new Map(times.map((at,i) => {
      const f = join(dir,i+'.pgm');
      writeFileSync(f,Buffer.concat([Buffer.from('P5\n16 24\n255\n'),Buffer.alloc(384,i===2 ? 0 : 128)]));
      return [at,f];
    }));
    const [sheet] = writeStrips(cameraMoves,images,{dir,python:PY,sheets:join(root,'kit','sheets.py'),sig:'draft'});
    assert.equal(readFileSync(sheet.file).readUInt16BE(0),0xffd8);
    assert.deepEqual(sheet.light,[128,128,0,128,128]);
    const checks = reviewRows([sheet], (_,i) => sheet.light[i]);
    const plan = bookPlan();
    plan.timeline = {cameraMoves};
    const books = [book];
    plan.books = Gates.decide(plan,books);
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=c=gray:s=96x160:r=24:d=1','-f','lavfi','-i','sine=f=440:d=1','-shortest','-threads','1',file]);
    writeFileSync(join(build,'cut.json'),JSON.stringify(cut));
    writeFileSync(join(build,'captions.js'),'window.CAPTIONS={"flips":[]}');
    writeFileSync(join(build,'shown.json'),JSON.stringify({fps:24,frames:24,on:Array(24).fill(0),words:[]}));
    freezeForRender(job, () => scorePre({stage:'pre',job,plan,storyboard:{checks}},books,{historyDir}));
    Snapshots.save(dir,file,{bookPrediction:true});
    const result = await review({...defaultState(),job},{historyDir,automatic:true});
    const attention = result.scorecard.books[book.id].rules.find(r => r.rule==='attention');
    assert.match(attention.evidence,/camera move visibility/);
    assert.equal(result.calibration.recorded,true);
    assert.ok(Calibration.gaps(historyDir)[book.id].rules.attention.mean > 0);
  });
