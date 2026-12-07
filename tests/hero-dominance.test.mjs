// In: a position-only opening, counted brush glyphs and a CTA on the export clock.
// Out: a target-size sky stack, preserved explicit dimensions and per-role judge results.
import assert from 'node:assert/strict';
import opening from '../kit/opening-headline.cjs';
import handoff from '../kit/caption-handoff.cjs';
import judge from '../kit/hero-judge.cjs';

const opener={mode:7,start:0,minCap:.1,lock:{at:[.5,.4]}};
assert.ok(opening.automatic(opener));
for(const pin of [{size:170},{lock:{width:.7}},{each:[{i:1,size:160}]}])
  assert.equal(opening.automatic({...opener,...pin}),false);
assert.deepEqual(opening.skyRows([['BLUE','SKY']],()=>330,30,850,192,500,true),[['BLUE'],['SKY']]);
const safe={x0:65,x1:950,y0:250,y1:1490},head={x0:300,x1:700,y0:800,y1:1040};
const xf={cx:500,cy:700,dx:0,dy:0,s:1};
opening.fitSky({capAim:192,skyStack:true,4:opener},xf,{x0:365,x1:635,y0:590,y1:810},[100],safe,head);
assert.equal(xf.s,1.92);
assert.ok(700+xf.dy+110*xf.s<=head.y0-12);
const previous={mode:7,start:1,end:2.12,handoffEnd:2.12};
const payoff={mode:7,start:2,end:3,handoffFrom:1,speechBlock:{emph:1}};
const support={mode:0,start:1.5,end:2.2,words:[[1.5,1.8,'the'],[1.97,2.2,'map']]};
handoff.prepare([previous,support,payoff]);
assert.equal(support.end,2);
assert.ok(support.readTogether);
assert.equal(previous.end,2);
const flips=[opener,{mode:7,start:4,cta:true,key:'CLEAR'}];
const track=(at,w,a,b,h,y)=>({at,w,role:'headline',runs:[{a,b,box:[.1,y,.4,h/1920]}]});
const shown={fps:24,payoffs:[{at:2,end:3,hero:'DAY'}],captionEvidence:[
  track(0,'SKY',0,24,192,.15),track(2,'ONE',48,72,95,.14),track(2,'DAY',54,72,180,.25),track(4,'CLEAR',96,120,202,.2)]};
const result={visible:shown.captionEvidence.map(t=>t.runs.map(r=>[r.a,r.b]))};
assert.ok(judge.rows(flips,shown,result).every(r=>r.ok));
shown.captionEvidence[0].runs[0].box[3]=140/1920;
shown.captionEvidence[1].runs[0].box[3]=170/1920;
shown.captionEvidence[3].runs[0].box[3]=175/1920;
result.visible[0][0][1]=50;
assert.ok(judge.rows(flips,shown,result).every(r=>r.ok===false));
console.log('Opening, brush, CTA and handoff checks passed');
