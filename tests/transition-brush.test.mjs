// Compare editor discovery and seam diagnostics with the assembler's transition rules.
import test from 'node:test';
import assert from 'node:assert/strict';
import Rules from '../kit/rules.cjs';
import {effectsIndex,effectDetail} from '../kit/studio/editor-library.mjs';
import {cutsOf} from '../kit/studio/board-preview.mjs';
import {eventsOf} from '../kit/studio/storyboard-export.mjs';
test('the index covers named, drawn and raw xfade modes with placement guidance',()=>{
  const rows = effectsIndex({q:'transition:',limit:Infinity}).items;
  for (const name of [...Rules.transitionNames(),'smoothup','slats','revealdown']) {
    const id = 'transition:'+name, row = rows.find(r=>r.id===id);
    assert.ok(row?.when && row.how,id);
    assert.equal(effectDetail(id).id,id);
  }
});
test('a blend on a real take boundary reports the missing handle and a feasible source out point',()=>{
  const cut = {segs:[{file:'camp.mp4',in:1,out:4.5},{file:'office.mp4',in:0,out:2,transition:'diagonal',transitionDur:.25}]};
  const check = len => eventsOf({cut,flips:[],effects:[],cuts:cutsOf(cut,[],{},()=>len)})[0];
  const {at,handle} = check(4.5);
  assert.equal(at,3.5);
  assert.deepEqual([handle.drawn,handle.missing,handle.latestOut],['cut',.25,4.25]);
  assert.match(handle.fix,/camp.mp4/);
  assert.equal(check(4.75).handle,undefined);
});
