// Edited source, same size and timestamp, and discovery of new book folders.
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,utimesSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import Gates from '../kit/book-gates/index.cjs';
const dir = mkdtempSync(join(import.meta.dirname,'.book-skills-'));
try {
  const folder = join(dir,'new-book'), file = join(folder,'SKILL.md');
  mkdirSync(folder);
  const source = id => '# New book\n\n## Gate rules\n\n```gates\n'+id+' | beat | eye | Add a change of scale. | A change shows the turn.\n```\n';
  const write = id => { writeFileSync(file,source(id)); utimesSync(file,10,10); };
  write('one'); const a = Gates.load(dir);
  assert.equal(a[0].id,'new-book'); assert.equal(Gates.load(dir)[0],a[0]);
  write('two'); const b = Gates.load(dir);
  assert.notEqual(a[0].version,b[0].version);
  assert.equal(b[0].rules[0].rule,'two');
  const p = {beats:[{n:1,said:'Why now?'}],books:{'new-book':{version:b[0].version,decisions:[{rule:'one',at:'beat-1',choice:'Show the turn.',why:'one explains the turn.'}]}}};
  assert.ok(Gates.inspect(p,[],b).some(f => f.rule === 'two' && f.what === 'Missing decision.'));
  p.books = Gates.decide(p,b); assert.deepEqual(Gates.inspect(p,[],b),[]);
  writeFileSync(file,'# Book without rules');
  assert.throws(() => Gates.load(dir),/new-book needs a Gate rules section/);
} finally { rmSync(dir,{recursive:true,force:true}); }
