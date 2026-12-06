// In: fitted line metrics at different scales and a brush beside two bold rows.
// Out: a minimum optical gap and a clear accent band at every size.
import assert from 'node:assert/strict';
import brush from '../kit/brush-title.cjs';
for (const cap of [60,140,250]) {
  const ls = [{cap,asc:cap,desc:4},{cap,asc:cap,desc:6},{cap:.9*cap,asc:.9*cap,desc:9}];
  const key = [true,true,false], over = 2;
  assert.ok(brush.leading(ls,key,over,0,3)>=cap*.14);
  assert.ok(brush.leading(ls,key,over,1,brush.room({},ls,key,over,1))>=cap*.18);
  assert.equal(brush.leading(ls,key,over,2,20),0);
}
