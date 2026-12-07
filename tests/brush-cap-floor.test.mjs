import assert from 'node:assert/strict';
import title from '../kit/brush-title.cjs';
import check from '../kit/brush-check.cjs';
const measure = (font, size, track, txt) => ({ cap:size, asc:size, desc:0, w:txt.length*(size/2+track) });
const word = (txt,size) => ({txt, size, f:txt, track:0});
const lines = [[word('Stone',100)], [word('Clay',46)]];
const metrics = lines.map(([k]) => measure(k.f,k.size,0,k.txt));
function flags(height) {
  const c = check.start({ accent:'Brush', stroke:()=>18 });
  const words = ['Bold','Brush'].map((font,i) => ({ el:'same', stack:true, kind:'title', alpha:1, font,
    w:lines[i][0].txt, brushEmphasis:false, color:i?'#942b46':'#e2ce74', box:{x:0,y:i*105,w:180,h:i?height:100,px:i?height:100} }));
  for(let i=0;i<12;i++) c.frame(i,i/24,words);
  return c.end();
}
assert.match(flags(46)[0].what,/cap height/);
title.fitLines(lines,metrics,[true,false],1,measure,.46,{minEmphasisCap:.8,emphasisCap:.9,overlap:.3},true);
assert.equal(lines[1][0].track,0);
assert.equal(lines[1][0].size,80);
assert.deepEqual(flags(lines[1][0].size),[]);
