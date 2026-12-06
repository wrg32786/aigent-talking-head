// Checks measured studies, citations, reference precedence and agent card budgets.
import assert from 'node:assert/strict';
import { eyes, eyeOf, eyeProblems, principles, closestEyes, get, eyeCard } from '../kit/library/index.mjs';
import { tools } from '../kit/studio/library-tools.mjs';
import { validate } from '../kit/library/eye-schema.mjs';
const known = new Set(principles().map(p=>p.id));
assert.deepEqual(eyeProblems(),[]);
assert.ok(known.size && eyes().length);
for (const e of eyes()) {
  assert.ok(get(e.id));
  assert.deepEqual(validate(e,e.id,known),[]);
  assert.ok(e.why.every(w=>known.has(w.principle)));
  assert.ok(Buffer.byteLength(JSON.stringify(eyeCard(e))) < 2560,e.id);
  for (const ref of [e.id,e.source.url+'?share=1',e.id.split('/')[1]]) {
    assert.equal(closestEyes({topics:'gardening'},{refs:[ref]})[0].id,e.id);
  }
  const result = tools()[0].direct({refs:[e.id],n:3});
  assert.equal(result.results[0].eye.id,e.id);
  assert.ok(JSON.stringify(result).length < 50000);
}
const e = eyes()[0];
assert.ok(validate({...e,why:[{choice:'test',note:'test',principle:'absent'}]},e.id,known).length);
assert.ok(validate({...e,targets:{...e.targets,title_cap_height_share:2}},e.id,known).length);
assert.equal(eyeOf('missing/study'),null);
console.log(eyes().length+' measured studies passed');

// A long-running Studio sees replacements, new studies and problems without a restart.
const {mkdtempSync,mkdirSync,writeFileSync,utimesSync} = await import('node:fs');
const {join} = await import('node:path');
const {tmpdir} = await import('node:os');
const dir = mkdtempSync(join(tmpdir(),'eye-library-'));
const prior = process.env.LIBRARY_EYE_DIR;
writeFileSync(join(dir,'principles.json'),JSON.stringify({principles:principles()}));
try {
  process.env.LIBRARY_EYE_DIR = dir;
  assert.deepEqual(closestEyes({}),[]);
  const [account,code] = e.id.split('/');
  mkdirSync(join(dir,account));
  const file=join(dir,account,code+'.json');
  writeFileSync(file,JSON.stringify(e));
  assert.equal(eyeOf(e.id).id,e.id);
  writeFileSync(file,JSON.stringify({...e,id:'wrong/id'}));
  const next = new Date(Date.now()+3000);
  utimesSync(file,next,next);
  assert.equal(eyeOf(e.id),null);
  assert.equal(eyeProblems()[0].file,e.id+'.json');
  assert.equal(tools()[0].direct({id:e.id}).eye,undefined);
} finally {
  if (prior===undefined) delete process.env.LIBRARY_EYE_DIR;
  else process.env.LIBRARY_EYE_DIR=prior;
}
