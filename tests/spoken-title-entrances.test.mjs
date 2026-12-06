// In: a repeated sentence, a title cued on its final word, and first drawn frames.
// Out: each occurrence uses its own times and a simultaneous caption cannot hide a late title.
import assert from 'node:assert/strict';
import onset from '../kit/word-onset/index.cjs';
import edits from '../kit/word-edits.cjs';
const spoken = ['spin','the','wheel','spin','the','wheel'].map((word,i) => ({word,start:i*.25,end:i*.25+.2,heard:i*.25+.05}));
const caps = {flips:[]};
edits.applyCaptions(caps,{...edits.EMPTY(),titles:[{say:'wheel',nth:2,text:'Spin the wheel',hero:'wheel',effect:['titleBuild:cluster']}]},spoken);
const title = caps.flips[0];
assert.equal(title.start,.75);
assert.deepEqual(title.words.map(w=>w[0]),[.75,1,1.25]);
const old = {...title, start:1.25, words:null};
onset.phrase.restore([old],spoken);
onset.onTime([old]);
assert.equal(old.start,.75);
const words = title.words.map(([at,,w])=>({at:title.start,w,a:24*at,kind:'title'}));
const judge = () => onset.phrase.judge([title],spoken,{fps:24,words});
assert.equal(judge().ok,true);
words.push({...words[0],kind:'caption'});
words[0].a+=3;
assert.equal(judge().at[0].off,.075);

words.shift();
assert.match(judge().at[0].what,/no recorded title entrance/);

const beats = [{said:'Spin the wheel.',fires:[]},{said:'Spin the wheel again.',fires:[
  {id:'titleBuild:cluster',say:'wheel',nth:2,fields:{text:'Spin the wheel'}},
  {id:'entrance:slam',say:'wheel',nth:2}]}];
onset.phrase.plan(beats);
assert.ok(beats[1].fires.every(f=>f.say==='Spin the wheel' && f.nth===2));
