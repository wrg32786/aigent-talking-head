// The foreground selected in Studio survives an upload and a frame-rounded insert.
// In: a ranked list and a textured landscape clip with a measured subject box.
// Out: assertions on the selector's feedback and the actual encoded worker frames.
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, statSync, utimesSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {makeChunk, stage} from '../kit/cloud/render-chunks.mjs';
import framing from '../kit/insert-framing.cjs';
import {stock} from '../kit/studio/insert-choice.mjs';

const wide = {w:1280,h:720,box:[.35,.23,.7,1],subject:[.525,.615],sharpness:12};
const close = {...wide,box:[.35,.06,.7,.94],subject:[.525,.5]};
const ranked = [null, wide, close];
const fetched = [];
const download = async item => {
  fetched.push(item);
  if (!item) throw new Error('Unavailable clip');
  return item;
};
const best = await stock(ranked, download, {}, framing.assess);
assert.deepEqual(fetched, ranked);
assert.equal(best.item, close);
assert.ok(best.framing.height >= .5 && best.framing.scale <= 1.6);
const fallback = await stock([wide], download, {}, framing.assess);
assert.equal(fallback.framing.ok, false);
assert.match(fallback.framing.note, /46%.*1.6×.*50%/);

const python = process.env.PYTHON || resolve('.venv/bin/python');
if (!existsSync(python) || spawnSync('ffmpeg',['-version'],{stdio:'ignore'}).status !== 0) {
  console.log('Skipped encoded insert check (requires the kit Python and ffmpeg)');
} else {
  const dir = mkdtempSync(join(tmpdir(),'insert-worker-'));
  const run = (cmd,args) => execFileSync(cmd,args,{cwd:dir,stdio:['ignore','ignore','pipe']});
  const ff = args => run('ffmpeg',['-v','error','-y',...args]);
  try {
    run(python,['-c',`
import cv2, numpy as np
rng=np.random.default_rng(2026)
picture=np.full((720,1280),40,np.uint8)
for _ in range(4000):
    x,y=map(int,rng.integers((10,10),(1270,710)))
    cv2.circle(picture,(x,y),int(rng.integers(3,12)),int(rng.integers(60,255)),-1)
cv2.imwrite('landscape.png',picture)`]);
    ff(['-loop','1','-framerate','24','-i','landscape.png','-t','1.5','-preset','ultrafast','-pix_fmt','yuv420p','landscape.mp4']);
    ff(['-f','lavfi','-i','color=s=1080x1920:r=24:d=3.5','-preset','ultrafast','base.mp4']);
    const selected = {file:'landscape.mp4',at:.21,in:.15,dur:.88};
    const stat = statSync(join(dir,selected.file));
    selected.nativeFrame = {...close,stamp:['subject-v2',stat.size,stat.mtimeMs,selected.in,selected.dur].join('/')};
    const cut = {segs:[{in:0,out:3.5}],tail:0,inserts:[selected]};
    const root = join(dir,'upload');
    mkdirSync(root);
    const [spec] = stage(dir,cut,{BASE:'base.mp4'},[[0,84]],root).chunks;
    const file = join(root,spec.cut.inserts[0].file);
    copyFileSync(file,file+'.copy');
    renameSync(file+'.copy',file);
    utimesSync(file,0,0);
    const env = process.env.PYTHON;
    let encoded;
    try {
      process.env.PYTHON = join(dir,'worker-without-opencv');
      encoded = makeChunk({...spec,root,dir:join(root,'worker')});
    } finally { if (env === undefined) delete process.env.PYTHON; else process.env.PYTHON=env; }
    const row = framing.subjectRow(cut,dir,encoded,python);
    assert.equal(row.ok,true,JSON.stringify(row));
    assert.ok(Math.abs(row.measured[0].height - framing.assess(close).height)<.025);
    // Reuse the textured source to measure a tracked portrait window on the worker.
    const portrait = {...selected, nativeFrame:{...close,focusDetail:55,box:[.42,.31,.57,.79],
      guard:[.36,.2,.63,.9],stamp:['subject-v4',stat.size,stat.mtimeMs,selected.in,selected.dur].join('/')}};
    const portraitCut = {...cut,inserts:[portrait]}, nextRoot=join(dir,'portrait-upload');
    mkdirSync(nextRoot);
    const [portraitSpec]=stage(dir,portraitCut,{BASE:'base.mp4'},[[0,84]],nextRoot).chunks;
    const cropped=makeChunk({...portraitSpec,root:nextRoot,dir:join(nextRoot,'worker')});
    const rows=framing.subjectRows(portraitCut,dir,cropped,python);
    for(const r of rows)assert.equal(r.ok,true,JSON.stringify(r));
    assert.ok(rows[2].measured[0].area<=.25);
    // At native scale the subject occupies 33%, between the old and new thresholds.
    ff(['-i','landscape.mp4','-vf','crop=1080:720,pad=1080:1920:0:(oh-ih)/2','-preset','ultrafast','small.mp4']);
    const small = framing.subjectRow(cut,dir,join(dir,'small.mp4'),python);
    assert.equal(small.ok,false,JSON.stringify(small));
    const wideRows=framing.subjectRows(portraitCut,dir,join(dir,'small.mp4'),python);
    assert.equal(wideRows[2].ok,false);
    assert.ok(wideRows[2].measured[0].area>.6);
    assert.ok(small.measured[0].height>.31 && small.measured[0].height<.35);
  } finally { rmSync(dir,{recursive:true,force:true}); }
}
