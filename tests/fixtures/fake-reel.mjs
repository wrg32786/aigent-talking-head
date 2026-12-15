// A stand-in for kit/reel.cjs in the Studio Cut tests (STUDIO_REEL), so a batch render does not wait for the engine:
//   <clip.mp4> --name <job> [--draft] [--export <preset>] ...   copies the clip as jobs/<job>/reel-v1.mp4 (a draft
//       writes build/cut.json and build/captions.js instead, like the real draft)
//   --rebuild --name <job>   writes jobs/<job>/reel-vN.mp4 from the drafted clip
// Every call is logged to jobs/<job>/fake-reel.log so the test can check the arguments.
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync, appendFileSync, readFileSync } from 'fs';
import { join, resolve, dirname } from 'path';
import Spoken from '../../kit/spoken.cjs';
import { fileURLToPath } from 'url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const a = process.argv.slice(2), opt = k => { const i = a.indexOf('--' + k); return i >= 0 ? a[i + 1] : null; };
const name = opt('name'), dir = join(ROOT, 'jobs', name), build = join(dir, 'build');
mkdirSync(build, { recursive: true }); appendFileSync(join(dir, 'fake-reel.log'), a.join(' ') + '\n');
const next = () => 'reel-v' + (1 + readdirSync(dir).filter(f => /^reel-v\d+\.mp4$/.test(f)).length) + '.mp4';
if (a.includes('--rebuild')) {
  // build/hold-render: the render waits (up to 30 s) while the test does something in the middle of it
  for (let i = 0; existsSync(join(build, 'hold-render')) && i < 300; i++) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
  const src = readFileSync(join(build, 'src.txt'), 'utf8'); copyFileSync(src, join(dir, next()));
  // FAKE_REEL_MEASURES=1: what the real engine writes back on a render, as kit/placing.cjs does for a title's arc measured on the base
  if (process.env.FAKE_REEL_MEASURES === '1') { const f = join(build, 'captions.js'), text = readFileSync(f, 'utf8'), caps = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), t = (caps.flips || []).find(x => x && x.mode === 7);
    if (t) { t.arc = [[0, 1257], [8, 1250]]; writeFileSync(f, 'window.CAPTIONS = ' + JSON.stringify(caps) + ';\n'); } }
} else {
  // a draft from the cut clips (--clips <dir>, after a clean-up) takes the take of the draft before it
  const src = a[0] === '--clips' && existsSync(join(build, 'src.txt')) ? readFileSync(join(build, 'src.txt'), 'utf8') : resolve(ROOT, a[0]); if (!existsSync(src)) { console.error('no such clip ' + a[0]); process.exit(1); }
  if (a.includes('--draft')) {
    writeFileSync(join(build, 'src.txt'), src);
    // three beats with caption words, so the b-roll lane has slots (tests/studio-broll.e2e.mjs)
    let segs = [0,4,8].map(t => ({file:src,in:t,out:t+4}));
    let flips = ['Editing used to eat my whole weekend','Now the dashboard shows every sale','Revenue doubled in three months']
      .flatMap((text,i) => [{start:i*4+0.2,end:i*4+3.6,text},{mode:7,start:i*4+0.4,end:i*4+3.2,text:text.split(' ').at(-1)}]);
    // Export tests choose the input transcript as their fixture. The B-roll tests use the three shots above
    // and its titles repeat the speaker's words, just as an exported clip should.
    const sources = a.slice(0,a.findIndex(x => x.startsWith('--'))).map(f => resolve(ROOT,f));
    const readWords = Spoken.wordsReader(build,{snap:false});
    if (process.env.FAKE_REEL_EDIT === "transcript" && sources.length && sources.every(f => readWords(f).length)) {
      segs = []; flips = [];
      let offset = 0;
      for (const file of sources) {
        const words = readWords(file), start = words[0][0], stop = words.at(-1)[1];
        segs.push({file,in:start,out:stop});
        for (let i=0;i<words.length;i+=4) {
          const group = words.slice(i,i+4);
          flips.push({mode:7,start:offset+group[0][0]-start,end:offset+group.at(-1)[1]-start,
            text:group.map(w=>w[2]).join(' ')});
        }
        offset += stop-start;
      }
    }
    // FAKE_REEL_CTL: a JSON file read on each draft: { segs } re-cuts this one ([{in, out}] of the clip), { wait } holds it until that file exists, { fail } ends it with an error
    // ({ fail: 'after-cut' } writes the new cut first, as the real draft does before a later step fails)
    const ctl = process.env.FAKE_REEL_CTL && existsSync(process.env.FAKE_REEL_CTL) ? JSON.parse(readFileSync(process.env.FAKE_REEL_CTL, 'utf8')) : {};
    if (Array.isArray(ctl.segs)) segs = ctl.segs.map(x => ({ file: src, in: x.in, out: x.out }));
    if (ctl.wait) { const until = Date.now() + 30e3; while (!existsSync(ctl.wait) && Date.now() < until) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); }
    const failed = () => { console.error('the stand-in draft failed (FAKE_REEL_CTL fail)'); process.exit(1); };
    if (ctl.fail && ctl.fail !== 'after-cut') failed();
    writeFileSync(join(build,'cut.json'),JSON.stringify({segs,tail:0.4}));
    writeFileSync(join(build, 'captions.js'), 'window.CAPTIONS = ' + JSON.stringify({ flips, graphics: [] }) + ';\n');
    if (ctl.fail) failed();
  } else copyFileSync(src, join(dir, next()));
}
console.log(JSON.stringify({ ok: true, job: name }));
