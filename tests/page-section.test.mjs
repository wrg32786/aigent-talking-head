// Capture the authored brush through the public URL guard using only a local fixture.
// In: a responsive page with an offer below the fold and a join form.
// Out: pixel, routing, timing, read-only and placement assertions.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePage, snap } from '../kit/web-media.mjs';
import { dispatch } from '../kit/cloud/stages.mjs';
import { effectsIndex, effectDetail } from '../kit/studio/editor-library.mjs';
import { consultation } from '../kit/studio/consulted.mjs';
import { findChrome } from '../kit/chrome.mjs';
import { inserts } from '../kit/studio/lane.mjs';
import { sizeOf } from '../kit/repo-broll.mjs';

const chrome = (()=>{try{return !!findChrome()}catch{return false}})();
const ffmpeg = spawnSync('ffmpeg', ['-version']).error?.code !== 'ENOENT';
const fixture = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<style>*{box-sizing:border-box}body{margin:0;font:16px sans-serif}header,footer{height:800px;background:#f00}
section{height:380px;background:#0f0;padding:20px}button{width:180px;height:50px}.private{height:30px;background:repeating-linear-gradient(to right,#000 0 4px,#fff 4px 8px)}
.sticky{position:fixed;top:100vh;left:0}</style>
<header>Academy</header><section><form action="/join" method="post"><button>Join $9/month</button></form>
<h3>Included with Premium</h3><p>Studio courses</p><div class="private">Member name</div></section><footer>Reviews</footer><button class="sticky">Join $9/month</button>
<script>fetch('/mutation',{method:'POST'}).catch(()=>{})</script>`;

async function setup(t) {
  const requests = [];
  const site = createServer((q,r)=>{requests.push([q.method,q.url]);r.setHeader('Content-Type','text/html');r.end(fixture)});
  await new Promise(ok=>site.listen(0,'127.0.0.1',ok));
  const job = mkdtempSync(join(tmpdir(),'offer-page-')), dir=join(job,'assets','pages');
  t.after(()=>{site.close();rmSync(job,{recursive:true,force:true})});
  const url='http://93.184.216.34:'+site.address().port;
  let item;
  const io={snap:(u,f,o)=>snap(u,f,{...o,lookup:(_,opts,cb)=>cb(null,'127.0.0.1',4)}),
    vault:(file,meta)=>{item={id:'page',file,from:{what:'page',exact:meta.exact},kind:file.endsWith('.jpg')?'image':'video'};return item.id}};
  return {job,dir,requests,capture:async options=>{
    const result=await capturePage({dir,url,...options},io);
    assert.equal(result.clip,item.id);
    const [insert]=inserts({1:{clip:item.id,place:'full'}},[{n:1,start:0,seconds:2}],()=>item,c=>c.file);
    assert.equal(insert.file,result.file);
    assert.equal(insert.fit,'whole');
    assert.ok(requests.every(([method,path])=>method==='GET' && path!=='/join' && path!=='/mutation'));
    return result;
  }};
}

test('each page brush is searchable and can be cited without turning the offer nudge into a gate', t=>{
  const job=mkdtempSync(join(tmpdir(),'offer-guidance-'));
  t.after(()=>rmSync(job,{recursive:true,force:true}));
  const ids=['page:still','page:scroll','page:zoom'];
  const rows=effectsIndex({q:'offer'}).items;
  for (const id of ids) {
    const detail=effectDetail(id);
    assert.deepEqual(rows.find(r=>r.id===id),detail);
    assert.equal(detail.tool,'capture_page');
    assert.match(detail.how,/270×64/);
  }
  const credit={skill:'skills/aigent-studio/topics/broll.md',source:ids[0],why:'Let viewers read the price.'};
  const beat={n:1,...credit,placements:[]};
  const homework=()=>consultation(job,{beats:[beat]});
  const before=homework();
  beat.placements.push({...credit,kind:'B-roll',id:'captured-clip'});
  const after=homework();
  assert.deepEqual(after.missing,before.missing);
  assert.ok(after.nudges.some(n=>n.includes('price, terms and included items')));
});

test('anchor still measures the inline price, included text and missing anchors', {skip:!chrome}, async t=>{
  const {capture,dir,job}=await setup(t);
  const pic=await capture({mode:'still',anchors:['/month','Included','absent'],masks:['.private']});
  assert.equal(pic.section.matches[0].boxes[0].y,820);
  assert.equal(pic.section.matches[0].boxes[1].y,pic.section.viewport.height);
  assert.equal(pic.section.matches[1].boxes.length,1);
  assert.deepEqual(pic.section.matches[2].boxes,[]);
  assert.deepEqual(sizeOf(readFileSync(pic.file)),{w:pic.section.target.width*3,h:pic.section.target.height*3});
  const tiny=await capture({mode:'still',target_box:{x:4,y:809,width:80,height:12}});
  assert.match(tiny.warning,/240×36/);
  const homework=consultation(job,null);
  assert.ok(homework.nudges.includes(tiny.warning));
  assert.ok(homework.nudges.some(n=>n.includes('price, terms and included items')));
  assert.ok(!homework.missing.includes(tiny.warning));
  await assert.rejects(capture({mode:'still',selector:'.missing'}),/No visible element/);
  assert.ok(!readdirSync(dir).some(n=>n.includes('pending')));
});

const frame=(file,time)=>execFileSync('ffmpeg',['-v','error','-ss',String(time),'-i',file,'-frames:v','1','-vf','scale=36:64','-pix_fmt','rgb24','-f','rawvideo','pipe:1']);
const pixel=(rgb,x,y)=>Array.from(rgb.subarray((y*36+x)*3,(y*36+x)*3+3));

test('zoom packets stay on the 24 fps clock through the end hold', {skip:!ffmpeg}, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'zoom-clock-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  const src = join(dir, 'pixels.mjpg'), dst = join(dir, 'clip.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=360x720',
    '-frames:v', '1', '-threads', '1', '-f', 'mjpeg', src]);

  const fps = 24, duration = 1, hold = 2.4;
  const frames = Math.round(duration * fps), holdFrames = Math.round(hold * fps);
  await dispatch('page_motion', 'local', src, dst, {
    mode:'zoom', frames, holdFrames, sourceHeight:2160, zoom:2, x:0.5, y:0.75,
  });
  const {format, streams:[stream], packets} = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-show_entries',
    'format=duration:stream=nb_frames,time_base:packet=pts', '-of', 'json', dst,
  ]));
  assert.ok(Math.abs(Number(format.duration) - (duration + hold)) < 0.1,
    `expected about ${duration + hold}s, got ${format.duration}s`);
  assert.equal(Number(stream.nb_frames), frames + holdFrames);
  assert.equal(packets.length, frames + holdFrames);
  const [num, den] = stream.time_base.split('/').map(Number);
  packets.forEach(({pts}, i) => assert.equal(pts * num * fps, i * den, `packet ${i} PTS`));
});

test('scroll and zoom land on the masked offer and hold on a 1080×1920 clock', {skip:!chrome||!ffmpeg}, async t=>{
  const prior=process.env.STUDIO_CLOUD;
  process.env.STUDIO_CLOUD='off';
  t.after(()=>{if(prior==null) delete process.env.STUDIO_CLOUD; else process.env.STUDIO_CLOUD=prior});
  const {capture}=await setup(t);
  for (const mode of ['scroll','zoom']) {
    const clip=await capture({mode,selector:'section',masks:[{x:140,y:950,width:80,height:80}],duration:.5,hold:.5});
    assert.equal(clip.section.worker,'local');
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',clip.file])).streams[0];
    assert.deepEqual([probe.width,probe.height,probe.nb_frames,probe.r_frame_rate],[1080,1920,'24','24/1']);
    const start=frame(clip.file,0), land=frame(clip.file,.55), end=frame(clip.file,.92);
    assert.ok(pixel(start,18,32)[0]>220,'red header in the opening frame');
    assert.ok(pixel(end,18,32).every(v=>Math.abs(v-32)<8),'masked offer at the landing');
    assert.ok(pixel(end,9,35)[1]>220,'green offer around the mask');
    assert.ok(land.every((v,i)=>Math.abs(v-end[i])<8),'the end hold stays on the same pixels');
  }
  const blurred=await capture({mode:'still',selector:'.private',blur:['.private']});
  const samples=execFileSync('ffmpeg',['-v','error','-i',blurred.file,'-vf','crop=90:2:450:40','-pix_fmt','gray','-f','rawvideo','pipe:1']);
  assert.ok(Math.max(...samples)-Math.min(...samples)<15,'the black and white stripes blend into gray');
  const zoom=await capture({mode:'zoom',selector:'button',duration:.5,hold:0});
  assert.equal(zoom.section.landing.width,180);
  assert.notDeepEqual(frame(zoom.file,0),frame(zoom.file,.45));
  await assert.rejects(capture({mode:'scroll',selector:'section',duration:6,hold:1}),/local page motion limit/);
});
