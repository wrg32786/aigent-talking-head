import test from 'node:test';
import assert from 'node:assert/strict';
import Brain from '../kit/brain.cjs';
import Slots from '../kit/broll-slots.cjs';
import MapCard from '../kit/route-map.cjs';
import Holds from '../kit/book-gates/broll-hold.cjs';
import {html, titleOf} from '../kit/studio/broll-make.mjs';
import {footageFor, resolve} from '../kit/studio/brain-fill.mjs';
import {inserts} from '../kit/studio/lane.mjs';

test('route labels, direction, dateline and rejection of missing geography', () => {
  const spec = MapCard.fromLine('We flew from Boston to Paris.');
  assert.equal(titleOf(spec), 'Route: Boston to Paris');
  for (const line of ['I live in Paris.', 'from unknown to Paris', 'from Paris to Paris', 'from Boston to Paris Township', 'from Boston to Paris, Texas'])
    assert.equal(MapCard.fromLine(line), null);
  assert.throws(() => html({kind:'map', stops:[]}), /two named stops/);
  const stops = [{label:'<A>',lat:0,lon:179}, {label:'B',lat:0,lon:-179}];
  const markup = html({kind:'map', stops});
  assert.match(markup, /&lt;A&gt;/);
  assert.match(markup, /179.00°W/);
  assert.match(markup, /M19 36 Q50 [\d.]+ 81 36/);
  for (const lon of [181, NaN, '0']) assert.throws(() => html({kind:'map', stops:[stops[0], {...stops[1],lon}]}));
  assert.throws(() => html({kind:'map',stops:[stops[0],stops[0]]}), /coincide/);
});

test('a spoken journey reaches the offline card, placed lane and ordinary or payoff hold measurement', async () => {
  let t = 0;
  const words = 'Here is how we got our start. We were running out of ideas for the trip. I flew from Boston to Paris. A local baker showed us the whole kitchen. That was where we found the recipe.'.split(' ').map(word => {
    const start = t;
    t += 0.38 + (word.endsWith('.') ? 0.42 : 0);
    return {word,start,end:start+0.31};
  });
  const plan = Brain.plan({job:'route-test', type:'story', words, len:t, bounds:{hookEnd:2.9,ctaStart:null}});
  const slot = Slots.forBrain(plan, words).find(s => s.type === 'map');
  assert.equal(footageFor(slot, slot.line).query, 'Boston Paris');
  const shot = {...footageFor(slot, slot.line), card:slot.fill.card};
  const result = await resolve(shot, {online:false, builtin: async s => ({id:'map-clip', page:html(s.card)})});
  assert.equal(result.stage, 'builtin');
  assert.match(result.item.page, /class="travel"/);
  const [insert] = inserts({1:{clip:result.item.id}}, [{n:1, start:slot.start, seconds:slot.end-slot.start, ref:{slot}}],
    id => ({id, kind:'video',seconds:3}), () => 'route.mp4');
  assert.equal(insert.type, 'map');
  for (const [beatType, need] of [['story',1.08], ['payoff',2.20]]) {
    const actual = Holds.onTimeline({inserts:[{...insert,dur:0.75}]}, {}, [{start:0,end:t,beatType}], t);
    assert.equal(actual.length, 1);
    assert.equal(Holds.brollHold(actual[0]).need, need);
    assert.equal(Holds.brollHold(actual[0]).ok, false);
  }
});
