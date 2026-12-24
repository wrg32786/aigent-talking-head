// Standalone HyperFrames edits have no draft overlay file. Check the actual frames against the editable scenes.
// In: a Studio job with a full composition cut and the master MP4 delivered by its renderer.
// Out: the planned canvas, frame clock, contact sheet times and a decoded frame-by-frame assembly check.
import { execFileSync } from 'node:child_process';
import { plan } from './cut-reel.mjs';
import { mixTag } from './cut-audio.mjs';

const mp4 = src => ['-protocol_whitelist','file','-f','mov','-i',src];
function frames(src) {
  const result=execFileSync('ffmpeg',['-v','error','-xerror','-nostdin',...mp4(src),'-map','0:v:0','-fps_mode','passthrough',
    '-f','framehash','-hash','sha256','-'],{encoding:'utf8',windowsHide:true,timeout:1800000,maxBuffer:64<<20});
  return result.split(/\r?\n/).filter(s=>s && !s.startsWith('#')).map(line=>line.split(',').at(-1).trim());
}
export function standalone(job) {
  const p=plan(job);
  if (!p) return null;
  if (p.refuse) throw Error(p.refuse);
  const first=p.parts[0], rate=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
    'stream=r_frame_rate','-of','csv=p=0',...mp4(first.render)],{encoding:'utf8',windowsHide:true,timeout:30000});
  const [n,d]=rate.trim().split('/').map(Number),fps=n/d;
  if (!Number.isFinite(fps) || fps<=0) throw Error('Check the frame rate on '+first.composition);
  return {
    canvas:[first.w,first.h],
    cut:{fps, tail:0, segs:p.parts.map(x=>({file:x.render,in:0,out:x.end-x.at}))},
    shots:p.parts.map(x=>[(x.at+x.end)/2,x.composition]),
    compare(file,ok) {
      const expectedTag=mixTag(job,p);
      const meta=execFileSync('ffprobe',['-v','error',...mp4(file),
        '-show_entries','format_tags=comment','-of','json'],{encoding:'utf8',windowsHide:true,timeout:30000});
      const tag=JSON.parse(meta).format?.tags?.comment;
      if (expectedTag || tag?.startsWith('aigent-mix-v1-')) {
        const match=expectedTag===tag;
        ok(match,match ? 'master uses the current audio tracks and mix settings' : 'Audio mix has changed or cannot be confirmed. Render the current cut again.');
      }
      const actual=frames(file);
      let i=0;
      for(const part of p.parts) {
        const expected=frames(part.render);
        const at=i, mismatch=expected.findIndex((hash,k)=>hash!==actual[at+k]);
        i+=expected.length;
        const aligned=Math.abs(at-part.at*fps)<=.51 && Math.abs(i-part.end*fps)<=.51;
        ok(expected.length>0 && mismatch<0 && aligned,part.composition+' · '+expected.length+' frames'+
          (mismatch>=0?' · different picture at frame '+(at+mismatch):'')+(!aligned?' · check cut timing':''));
      }
      ok(i===actual.length && i>0,'master contains exactly the planned '+i+' frames');
    }
  };
}
