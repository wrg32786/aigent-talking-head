// Continuous, user-supplied audio across a cut of independently rendered pictures.
// In: the job's assets directory via jobDir, scene boundaries and explicit audioTracks on hyperframes_cut.
// Out: validated edit decisions and a video stream copy with a lossless stereo mix for review and delivery.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

export const schema = {
  type:'array', minItems:1, maxItems:16,
  description:'Optional. Replace ALL scene audio with these existing tracks on one clock. Include the voice. Omit to keep the individual scene sound.',
  items:{ type:'object', additionalProperties:false, required:['file'], properties:{
    file:{ type:'string', description:'Path within this job, e.g. assets/presenter.mp4 or assets/mix.wav. First audio stream.' },
    at:{ type:'number', minimum:0, description:'Seconds from the start of the finished cut. Default 0.' },
    from:{ type:'number', minimum:0, description:'Seconds to skip at the start of the source. Default 0.' },
    seconds:{ type:'number', exclusiveMinimum:0, description:'Use this much of the source. Default to its natural end. Shorten explicitly if needed.' },
    gainDb:{ type:'number', minimum:-60, maximum:12, description:'Volume adjustment in decibels. Default 0.' }
  }}
};

function local(jobDir, file) {
  if (typeof file !== 'string' || !/^assets\/[^\\:\x00-\x1F]+\.(wav|flac|m4a|aac|mp3|mp4|mov|webm|mkv|ogg)$/i.test(file)
      || file.split('/').some(c => !c || c === '.' || c === '..' || /[. ]$/.test(c)))
    throw Error('Use an audio or video file inside this job’s assets/ folder.');
  const job = realpathSync(jobDir);
  let src;
  try { src = realpathSync(join(job,file)); } catch { throw Error('Missing audio asset: '+file); }
  const rel = relative(job,src);
  if (isAbsolute(rel) || !rel.startsWith('assets'+sep) || !statSync(src).isFile())
    throw Error('Audio must stay inside this job’s assets/ folder.');
  return src;
}
// Keep the probe and decode on local media. A filename extension alone does not exclude playlists.
const media = file => ['-protocol_whitelist','file','-format_whitelist','wav,flac,aac,mp3,ogg,mov,mp4,m4a,3gp,3g2,mj2,matroska,webm','-i',file];
const probe = (file,stream) => {
  const raw = execFileSync('ffprobe',['-v','error',...media(file),'-select_streams',stream,'-show_entries',
    'stream=duration,codec_name,width,height,avg_frame_rate,pix_fmt,time_base:format=duration','-of','json'],{encoding:'utf8',windowsHide:true,timeout:30000});
  const x = JSON.parse(raw), s = x.streams?.[0];
  if (!s) throw Error(stream==='a:0' ? 'No audio stream. Choose a recording with sound.' : 'Missing scene picture.');
  const duration = Number(s.duration ?? x.format?.duration);
  if (!Number.isFinite(duration) || duration <= 0) throw Error('Cannot verify the media duration.');
  return {...s,duration};
};

// Both hand-edited cut.json and the agent tool go through this validation. Never silently truncate a line.
export function tracks(jobDir, input, end, inspect=false) {
  if (!Array.isArray(input) || !input.length || input.length>16) throw Error('audioTracks needs 1 to 16 tracks. Omit it for scene sound.');
  return input.map((t,i) => {
    const {file, at=0, from=0, gainDb=0, seconds} = t || {};
    const src = local(jobDir,file);
    if (![at,from,gainDb].every(Number.isFinite) || at<0 || at>=end || from<0 || gainDb< -60 || gainDb>12 ||
        (seconds !== undefined && (!Number.isFinite(seconds) || seconds<=0 || at+seconds>end+.001)))
      throw Error('audioTracks['+i+'] has invalid timing or gain. Check the cut length of '+end+' s.');
    if (inspect) {
      const {duration} = probe(src,'a:0');
      if (from>=duration || (seconds !== undefined && from+seconds>duration+.025)) throw Error('Requested audio exceeds '+file+' ('+duration+' s).');
      if (seconds===undefined && at+duration-from>end+.025) throw Error(file+' runs past the cut. Specify seconds to trim it or extend the picture.');
    }
    return {file,at,from,...(seconds!==undefined?{seconds}:{}),gainDb};
  });
}

export function audioStamp(jobDir, cut) {
  if (cut.audioTracks===undefined) return null;
  try {
    return tracks(jobDir,cut.audioTracks,cut.parts.at(-1).end).map(t=>{
      const s=statSync(local(jobDir,t.file));return [t,s.size,s.mtimeMs];
    });
  } catch(e) { return ['unavailable',e.message]; }
}

// Only the master and its verification need a content check. The board keeps the cheap file stamps.
// Store one digest in the MP4, never the names or paths of the person's recordings.
export function mixTag(jobDir, cut) {
  if (cut.audioTracks===undefined) return null;
  const list=tracks(jobDir,cut.audioTracks,cut.parts.at(-1).end);
  const hash=createHash('sha256').update(JSON.stringify(list)), buffer=Buffer.allocUnsafe(1024*1024);
  for (const file of new Set(list.map(t=>t.file))) {
    const fd=openSync(local(jobDir,file),'r'), contents=createHash('sha256');
    try {
      let n;
      while ((n=readSync(fd,buffer,0,buffer.length,null))>0) contents.update(buffer.subarray(0,n));
      hash.update(contents.digest());
    } finally { closeSync(fd); }
  }
  return 'aigent-mix-v1-'+hash.digest('hex');
}

const ff = args => execFileSync('ffmpeg',['-v','error','-nostdin','-y',...args],{windowsHide:true,timeout:1800000,stdio:['ignore','ignore','pipe']});
const samples = s => String(Math.round(s*48000));
export function withAudio(jobDir,plan,out,work) {
  const temp=mkdtempSync(join(work,'cut-audio-'));
  try { return joinTracks(jobDir,plan,out,temp); }
  finally { rmSync(temp,{recursive:true,force:true}); }
}
function joinTracks(jobDir,plan,out,work) {
  const end = plan.parts.at(-1).end;
  const audio = tracks(jobDir,plan.audioTracks,end,true);
  let encoding='', elapsed=0;
  // Removing each scene's soundtrack first keeps AAC padding and differing stream layouts off the cut clock.
  const files = plan.parts.map((p,i) => {
    const v = probe(p.render,'v:0'), [n,d] = v.avg_frame_rate.split('/').map(Number);
    const spec=[v.width,v.height,v.codec_name,v.pix_fmt,v.time_base,v.avg_frame_rate].join('/');
    if (i && encoding!==spec) throw Error('Render every picture at the same size, format and frame rate. Check '+p.composition+'.');
    encoding=spec;
    const next=elapsed+v.duration;
    if (p.w!==v.width || p.h!==v.height || !Number.isFinite(d/n) || !(d/n>0) ||
        Math.abs(elapsed-p.at)>.5*d/n+.001 || Math.abs(next-p.end)>.5*d/n+.001)
      throw Error('The picture timing or dimensions of '+p.composition+' differ from the cut. Render its whole duration on the same frame grid.');
    elapsed=next;
    const name='picture-'+i+'.mp4';
    ff([...media(p.render),'-map','0:v:0','-c:v','copy',join(work,name)]);
    return 'file '+name;
  });
  const list=join(work,'pictures.txt');
  writeFileSync(list,files.join('\n')+'\n');
  const inputs=audio.flatMap(t=>media(local(jobDir,t.file)));
  const filters=audio.map((t,i)=>{
    const count=samples(t.seconds ?? (end-t.at));
    return '['+(i+1)+':a:0]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,'+
      'atrim=start_sample='+samples(t.from)+':end_sample='+(Number(samples(t.from))+Number(count))+
      ',asetpts=PTS-STARTPTS,volume='+t.gainDb+'dB,adelay='+samples(t.at)+'S:all=1[a'+i+']';
  });
  filters.push(audio.map((_,i)=>'[a'+i+']').join('')+'amix=inputs='+audio.length+':duration=longest:normalize=0,'+
    'apad=whole_len='+samples(end)+',atrim=end_sample='+samples(end)+'[mix]');
  ff(['-protocol_whitelist','file','-f','concat','-safe','1','-i',list,...inputs,'-filter_complex',filters.join(';'),
    '-map','0:v:0','-map','[mix]','-c:v','copy','-c:a','pcm_f32le',out]);
}
