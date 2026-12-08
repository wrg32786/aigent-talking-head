// Synthetic reference disagreements and both sides of each measurement threshold.
import assert from 'node:assert/strict';
import { compare } from '../kit/library/index.mjs';
const ref = {id:'creator/a', source:{account:'creator'}, measured:{cut_alignment:{'mid-word':0,'in-pause':3}},
  targets:{title_cap_height_share:0.1,title_vs_head:'above',title_zone:[0.1,0.2],max_title_colors:1,
    caption_cap_height_share:0.03,first_text_s:0.2,effects_per_10s:2}};
const title = {t:3,box:[0.1,0.1,0.5,0.1],fill:'#ffffff',cap_height_share:0.1,vs_head:'above'};
const draft = {duration_s:10,titles:[title],captions:[{t:1,cap_height_share:0.03}],cuts:[],effects:3,first_text_s:0.7};
const run = (d,refs=[ref])=>compare({...draft,...d},refs).diffs;
assert.deepEqual(run({}),[]);
const change = {titles:[{...title,cap_height_share:0.06,vs_head:'in-front'}]};
const diffs = run(change);
assert.deepEqual(diffs.map(d=>d.what),['title-size','title-vs-head']);
assert.match(diffs[0].say,/0:03.*40% smaller.*@creator.*6%.*10%/);
assert.match(diffs[1].say,/in front.*@creator.*above/);
const other = {...ref,id:'other/b',source:{account:'other'},targets:{...ref.targets,title_cap_height_share:0.06,title_vs_head:'in-front'}};
assert.deepEqual(run(change,[ref,other]),[]);
assert.match(run(change,[ref,{...other,targets:{...other.targets,title_cap_height_share:0.085}}])[0].say,/@other/);
const off = run({titles:[{...title,box:[0,0.6,0.5,0.1]}, {...title,fill:'#abcdef'}],
  cuts:[{t:2,at:'mid-word'},{t:4,at:'in-pause'}], first_text_s:0.71,effects:4,captions:[{t:1,cap_height_share:0.018},{t:2,cap_height_share:0.05}]});
assert.deepEqual(off.map(d=>d.what).sort(),['caption-size','cut-on-word','effects-density','first-text','title-colors','title-zone']);
console.log('All eight comparisons passed');
// a caption bigger than the reference is never a problem (legibility and the person's minimum size win)
assert.deepEqual(run({captions:[{t:1,cap_height_share:0.06}]}),[]);
// the summary says each kind once, with every time it happens
const many = compare({...draft,titles:[{...title,cap_height_share:0.05},{...title,t:7,cap_height_share:0.05}]},[ref]);
assert.equal(many.summary.length,1); assert.match(many.summary[0],/0:03.*The same at 0:07\./);
console.log('Bigger captions pass, and the summary groups repeats');

const rich = {...ref, targets:{...ref.targets,transitions_per_10s:3,kinetic_per_10s:4,behind_per_10s:1,font_families:2}};
const flat = {transitions:0,kinetic:0,behind:0,families:1,missingMarks:[{name:'Pottery Co',t:3}]};
assert.deepEqual(run(flat,[rich]).filter(d=>d.fix).map(d=>d.what), ['transitions','kinetic','behind','families','brand-icon']);
assert.deepEqual(run({transitions:3,kinetic:4,behind:1,families:2},[rich]),[]);
assert.ok(!run({...flat,transitions:null},[rich]).some(d=>d.what==='transitions'));
