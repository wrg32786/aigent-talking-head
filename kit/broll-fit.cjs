// Does a free clip show what the line says: the exact subject (a bull, not a cow), what it is doing, and the same kind
// of place as the take. Words only (title and tags); used to build the search and to rank what comes back.
//   subjectOf(line, about)        "I was out hunting elk" -> "bull elk bugling", or null when the line names no one animal
//   sceneOf(text, least = 1)      the place a text names: forest, snow ... A transcript needs two different words of it
//                                 (least 2): "peak revenue" or "put it on ice" is not a place
//   fit(result, { subject, setting })   { score, clash }: clash is a plain reason not to use it, or null
'use strict';
const W = s => s.split(' ');
// what a title says somebody or something does
const acts = s => tok(s).filter(w => DOING.includes(w) || (/ing$/.test(w) && !NOUNS.includes(w)));
const root = w => String(w).replace(/(ing|ed|es|s)$/, '').replace(/e$/, '');
const tok = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2);
const roots = s => new Set(tok(s).map(root));

const SCENES = {
  forest: W('forest woods woodland woodlands backcountry pine redwood redwoods rainforest timber'),
  snow: W('snow snowy winter glacier ice arctic blizzard'),
  mountain: W('mountain mountains summit peak peaks alpine alps ridge'),
  desert: W('desert dune dunes cactus sahara'),
  beach: W('beach ocean seaside surf tropical island'),
  city: W('city downtown skyline skyscraper urban street'),
};
// parts of run-together tags ("wintercamping"); any other word counts whole only ("ridge" is in "bridge")
const PARTS = W('forest mountain winter beach');
// the sex hunters and most footage mean, and what that animal is known for doing
const TROPHY = { elk: 'bull elk bugling', moose: 'bull moose antlers', deer: 'buck deer antlers', turkey: 'tom turkey strutting', sheep: 'ram sheep horns' };
const MALE = W('bull bulls stag buck antler antlers male ram tom rooster lion'), FEMALE = W('cow cows doe hind calf calves fawn female hen ewe lioness');
const DOING = W('bugling grazing sleeping resting eating feeding running walking swimming flying fighting drinking jumping howling roaring strutting standing');
const NOUNS = W('during morning evening spring string building king ring wing'); // they end like an action
const WIDE = W('herd aerial drone flock group groups');
// hunting an animal, never a house, a job or a bargain
const GAME = '(elk|moose|deer|turkey|sheep|big[- ]game)', HUNT = new RegExp(`\\bbow[- ]?hunt|\\b${GAME}[- ]hunt|\\bhunt(s|ed|ing)?( for)?( an?| some| wild)? ${GAME}\\b`, 'i');

function subjectOf(line, about = '') {
  const ws = tok(line), an = ws.find(w => TROPHY[w]);
  if (!an) return null;
  const at = ws.indexOf(an), who = ws.slice(Math.max(0, at - 2), at).reverse().find(w => MALE.includes(w) || FEMALE.includes(w)), does = ws.slice(at + 1, at + 3).find(w => DOING.includes(w)); // what the animal does, not you
  if (who || does) return [who, an, does].filter(Boolean).join(' ');
  return (HUNT.test(line) || HUNT.test(about)) ? TROPHY[an] : null;
}
function sceneOf(text, least = 1) {
  const ws = tok(text), n = k => new Set(ws.filter(w => SCENES[k].includes(w)).map(root)).size;
  return Object.keys(SCENES).map(k => [k, n(k)]).sort((a, b) => b[1] - a[1]).filter(x => x[1] >= least)[0]?.[0] || null;
}
function fit(r, { subject = '', setting = '' } = {}) {
  const title = roots(r.title), tags = roots((r.tags || []).join(' ')), ws = [...tok(r.title), ...(r.tags || []).flatMap(tok)], any = l => l.find(w => ws.includes(w)), q = roots(subject), sw = tok(subject);
  let score = 0, clash = null;
  for (const w of q) score += title.has(w) ? 3 : tags.has(w) ? 1.5 : 0;
  // male or female: the other one is the wrong animal
  const want = [MALE, FEMALE].find(l => sw.some(w => l.includes(w)));
  if (want) { const other = any(want === MALE ? FEMALE : MALE); if (any(want)) score += 2; else if (other) { score -= 6; clash = `shows "${other}", not ${subject}`; } }
  // what it does: another action is not this one
  const does = sw.find(w => DOING.includes(w));
  if (does) { const now = [...DOING.filter(w => ws.includes(w) || title.has(root(w))), ...acts(r.title)]; if (!now.some(w => root(w) === root(does)) && now.length) score -= 3; }
  if (!sw.some(w => WIDE.includes(w)) && any(WIDE)) score -= 3; // a herd from above is not one animal
  // the place: the one the line asks for, else the take's. One place word in the line allows that place, and rules out no other
  const own = sceneOf(subject), place = sceneOf(subject, 2) || sceneOf(setting);
  if (place || own) {
    const hit = k => k && SCENES[k].find(w => ws.includes(w) || (PARTS.includes(w) && ws.some(x => x.includes(w))));
    if (hit(place) || hit(own)) score += 2;
    else if (place) { const off = Object.keys(SCENES).filter(k => k !== place).map(hit).find(Boolean); if (off) { score -= 6; clash = clash || `shows "${off}", the scene is ${setting || place}`; } }
  }
  for (const w of roots(setting)) if (title.has(w) || tags.has(w)) score += 0.5;
  // Less than a quarter point: resolution breaks close matches after subject and action.
  const w=r.w || r.width, h=r.h || r.height;
  if(w>0 && h>0) score+=.24*Math.min(1,Math.min(w/1080,h/1920)/2);
  return { score, clash };
}
// the words that say what it is: "elk" of "bull elk bugling"
const things = s => { const ws = tok(s), l = ws.filter(w => !/ing$/.test(w) && ![MALE, FEMALE, DOING, WIDE].some(x => x.includes(w))); return l.length ? l : ws; };
module.exports = { subjectOf, sceneOf, fit, things, acts, root, SCENES };
