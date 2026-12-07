// In: a caption meeting a moving title for two frames and a raster page row.
// Out: one safe position for the full phrase, with any remaining collisions reported.
import assert from 'node:assert/strict';
import check from '../kit/page-caption.cjs';
import {pageRows} from '../kit/page-card.mjs';
const box=(x0,y0,x1,y1)=>({x0,y0,x1,y1});
const pages=pageRows({card:true,page:true,place:'top',file:'card.jpg',at:3,dur:1,pageRows:{size:[540,480],rows:[[10,55,87,76]]}},'.',null);
assert.deepEqual(pages[0].rows,[box(20,110,174,152)]);
const cap=box(450,1400,495,1440), title=box(380,1396,624,1464);
const words=[{kind:'caption',w:'a',box:cap},{kind:'title',box:title}];
assert.equal(check.flags(pages,3.5,words,w=>w.box).length,1);
assert.equal(check.flags(pages,4,words,w=>w.box).length,0);
const samples=[{ink:[cap],avoid:[title],face:box(380,1000,650,1370)},{ink:[cap],avoid:[box(380,1392,624,1460)]}];
const move=check.offset(samples,box(30,60,990,1680),null);
assert.deepEqual(move,{dx:0,dy:72});
assert.equal(check.row({},pages,[{kinds:['caption','title'],from:3.5,to:3.55,a:'a'}]).ok,false);
assert.equal(check.row({pageCollisions:[]},pages).ok,true);
console.log('page-caption pass');
