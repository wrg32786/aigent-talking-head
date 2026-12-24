// The actual MCP server and its upload route on a fresh port, with a temporary session.
// Run: node tests/presenter-tool.test.mjs. Requires FFmpeg for the media tests. No provider, browser or user take.
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { acceptPresenter } from '../kit/studio/presenter-tool.mjs';
import { Readable } from 'node:stream';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const temp = mkdtempSync(join(tmpdir(), 'studio-presenter-')), job = 'presenter-test-' + randomBytes(9).toString('hex');
const dest = join(ROOT, 'inbox', 'studio', job), take = join(temp, 'take with spaces.mp4');
assert(!existsSync(dest));
const env = { ...process.env, CI:'1', STUDIO_DIR:join(temp,'state'), STUDIO_PREVIEWS:'off', STUDIO_AUTOREAD:'0',
  STUDIO_AGENT_CLIENT:'', STUDIO_CHAT:'agent', STUDIO_BROLL_LIBRARY:join(temp,'library'), STUDIO_NO_TOPIC_MODEL:'1',
  STUDIO_SETUP_STATUS:join(temp,'setup.json'), STUDIO_VLM:'off', STUDIO_BROLL_AUTO:'', ANTHROPIC_API_KEY:'', OPENAI_API_KEY:'' };
writeFileSync(env.STUDIO_SETUP_STATUS, JSON.stringify({ready:true,items:[],missing:0,forUser:[]}));
const server = spawn(process.execPath, ['kit/studio/server.mjs', '--port', '0', '--no-open'],
  {cwd:ROOT,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
const client = new Client({name:'presenter-test',version:'1'}, {capabilities:{}});
const media = ['ffmpeg','ffprobe'].every(c => spawnSync(c,['-version'],{stdio:'ignore'}).status === 0);
function clip(audio) {
  const sound = audio === 'none' ? ['-an'] : ['-i',join(ROOT,'kit','sfx','click.wav'),'-c:a','aac',...(audio === 'silent' ? ['-af','volume=0'] : [])];
  execFileSync('ffmpeg',['-v','error','-y','-f','lavfi','-i','testsrc=size=160x240:rate=25:duration=0.4',
    ...sound,'-c:v','libx264','-pix_fmt','yuv420p',take],{windowsHide:true});
}
try {
  const url = await new Promise((ok,bad) => {
    let log = '';
    const timer = setTimeout(()=>bad(new Error('Studio startup timeout: '+log)),30000);
    server.stderr.on('data',s=>{log += s;});
    server.stdout.on('data',s=>{log += s; const m=log.match(/Studio: (http:\/\/127\.0\.0\.1:\d+)/); if(m){clearTimeout(timer);ok(m[1]);}});
    server.once('exit',()=>{clearTimeout(timer);bad(new Error(log));});
  });
  await client.connect(new StreamableHTTPClientTransport(new URL(url+'/mcp')));
  const call = (name,args) => client.callTool({name,arguments:args});
  const ask = (o={}) => call('studio_import_presenter',{job,file:take,...o});
  const refused = async (o,re) => { const r=await ask(o);assert(r.isError,JSON.stringify(r.structuredContent));assert.match(r.content[0].text,re); };
  const state = async () => (await (await fetch(url+'/api/state')).json()).state;
  const newVideo = await call('new_video',{name:job});
  assert.equal(newVideo.structuredContent?.job,job,newVideo.content[0].text);
  const seq = (await state()).videoSeq;
  const raw = '/api/upload?kind=presenter&job='+job+'&seq='+seq;
  const block = await fetch(url+raw,{method:'POST',body:'bad'});
  assert.equal(block.status,403);
  writeFileSync(take,'This is not an MP4.');
  await refused({job:job+'-other'},/open Studio video changed/);
  await refused({file:'https://invalid.example/take.mp4'},/locally/);
  await refused({job:'../bad'},/exact job/);
  await refused({port:'4757'},/local Studio port/);
  assert(!existsSync(dest));
  console.log('ok agent only, local MP4, strict port, named job and active session');
  if (media) {
    await refused({},/did not decode/);
    clip('none'); await refused({},/audio track/);
    clip('silent'); await refused({},/silent/);
    assert.deepEqual((await state()).footage,[]);
    assert(!existsSync(dest));
    console.log('ok corrupt, missing audio and silent takes leave the video untouched');
    clip('sound');
    // A tab switch or concurrent clear during decoding must not redirect the upload or reset another edit.
    const data = readFileSync(take), initial = await state();
    const C = { load:()=>initial, videoBusy:()=>null, hasEdit:()=>false };
    for (const change of [{job:job+'-other'},{videoSeq:seq+1}]) {
      const req = Readable.from([data]);
      req.headers = {'x-studio-agent':'1','content-length':String(data.length)};
      await assert.rejects(acceptPresenter(req,new URL(url+raw),{ROOT:temp,C,busy:()=>false,
        update:fn=>fn({...initial,...change})}),/open Studio video changed/);
    }
    assert(!existsSync(join(temp,'inbox','studio',job)));
    mkdirSync(dest,{recursive:true});
    const saved = join(dest,'presenter.mp4');
    writeFileSync(saved,'older take');
    await refused({},/new named video/);
    assert.equal(readFileSync(saved,'utf8'),'older take');
    rmSync(saved); rmdirSync(dest);
    console.log('ok changing sessions and an existing on-disk take prevent import');
    const result = await ask();
    assert(!result.isError,result.content[0].text);
    const receipt = result.structuredContent;
    assert.equal(receipt.job,job);
    assert.equal(receipt.path,'inbox/studio/'+job+'/presenter.mp4');
    assert.deepEqual([receipt.info.width,receipt.info.height,receipt.info.codec,receipt.info.audio],[160,240,'h264','aac']);
    assert.deepEqual(readFileSync(saved),data);
    assert.deepEqual((await state()).footage,[receipt.path]);
    const wave = await (await fetch(url+'/api/footage/peaks?path='+encodeURIComponent(receipt.path))).json();
    assert(wave.peaks.some(x=>x>0));
    await refused({},/new named video/);
    assert.deepEqual((await state()).footage,[receipt.path]);
    console.log('ok one native MCP import, matching media, nonempty Studio waveform and no duplicate');
  } else console.log('skip media checks without FFmpeg and ffprobe');
} finally {
  await client.close();
  if (server.exitCode===null && !server.killed) { const exit=once(server,'exit');server.kill();await exit; }
  if(existsSync(dest)){rmSync(join(dest,'presenter.mp4'),{force:true});rmdirSync(dest);}
  rmSync(temp,{recursive:true,force:true,maxRetries:3});
}
