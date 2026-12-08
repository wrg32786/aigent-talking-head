// A missing modal sits one frame before a headline in the archived failure.
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import CB from '../kit/caption-breaks.cjs';
import WC from '../kit/word-cover.cjs';
import R from '../kit/rules.cjs';
const build = mkdtempSync(join(process.cwd(),'.test-coverage-'));
try {
  const said = [[0,.34,'we'],[.375,.6,'could'],[.416,.85,'swim']];
  const title = {mode:7,text:'Swim',start:.416,end:1,words:[said[2]]};
  const caps = {flips:[{mode:0,text:'we',start:0,end:.42,words:[said[0]]},title]};
  const words = said.map(([start,end,word])=>({start,end,word}));
  assert.deepEqual(WC.missing(caps,words),[words[1]]);
  const omitted = [[words[1].start, words[1].end, words[1].word]];
  assert.deepEqual(WC.missing({...caps, omitted}, words), []);
  assert.equal(CB.liftedBy([title])(words[1]),false);
  writeFileSync(join(build,'cut.json'),JSON.stringify({segs:[{file:'take.mp4',in:0,out:1}]}));
  writeFileSync(join(build,'words.json'),JSON.stringify({'take.mp4':said}));
  writeFileSync(join(build,'captions.js'),'window.CAPTIONS='+JSON.stringify(caps));
  assert.equal(WC.finish(build).length,1);
  const repaired=R.readCaptions(join(build,'captions.js'));
  assert.equal(repaired.flips[0].text,'we could');
  assert.ok(repaired.flips[0].end >= .6);
  assert.deepEqual(WC.missing(repaired,words),[]);
  assert.deepEqual(WC.finish(build),[]);
  assert.equal(CB.liftedBy([{...title,text:'4',words:[[.416,.85,'4']]}])({...words[2],word:'four'}),true);
  console.log('PASS timed word coverage and idempotent pre-render repair');
} finally { rmSync(build,{recursive:true,force:true}); }
