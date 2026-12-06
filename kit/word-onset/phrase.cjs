// Recover a spoken title's full phrase when its cue names only the emphasized word.
// In: displayed text, transcript words, and the occurrence of the original cue.
// Out: the matching transcript span, and a judge row comparing each title word's first frame with its sound.
'use strict';
const norm = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function span(text, words, anchor, count = 1) {
  const tokens = String(text || '').trim().split(/[\s|]+/).map(norm);
  for (let i = Math.max(0, anchor + count - tokens.length); i <= anchor; i++) {
    if (tokens.every((t, j) => t && words[i+j] && t === norm(words[i+j].word))) {
      return {i, n: tokens.length, start: words[i].start, end: words[i+tokens.length-1].end};
    }
  }
}
// The storyboard names cues by words. Expand related title fires together so
// the saved plan, its explanation and the later cut all point at the same phrase.
function plan(beats) {
  const find = require('../word-edits.cjs').find;
  const all = [];
  for (const beat of beats) {
    const start = all.length;
    const line = beat.said.trim().split(/\s+/).filter(Boolean)
      .map((word,i)=>({word,start:start+i,end:start+i+1}));
    all.push(...line);
    const titles = (beat.fires || []).filter(f=>/^(title|entrance:)/.test(f.id));
    for (const fire of titles.filter(f=>f.fields?.text)) {
      const cue = fire.nth ? find(all, fire.say, fire.nth) : find(line,fire.say);
      if (!cue || cue.start < start) continue;
      const whole = span(fire.fields.text,line,cue.start-start,cue.n);
      if (!whole || whole.n <= cue.n) continue;
      const say = line.slice(whole.i,whole.i+whole.n).map(w=>w.word).join(' ');
      let nth = 1, hit = find(all,say,nth);
      while (hit && hit.start < whole.start) hit = find(all,say,++nth);
      if (!hit || hit.start !== whole.start) continue;
      const related = titles.filter(f=>f.say===fire.say && (f.nth || 1)===(fire.nth || 1));
      for (const f of related) {
        f.say = say;
        if (nth > 1) f.nth = nth; else delete f.nth;
        if (f.at != null) f.at = whole.i;
      }
    }
  }
}
function restore(flips, spoken) {
  const log = [];
  for (const f of flips || []) {
    if (f.mode !== 7 || !f.phrase || f.words?.length || !spoken.length) continue;
    const index = spoken.reduce((best,w,i) => Math.abs(w.start-f.start) < .045 &&
      (best<0 || Math.abs(w.start-f.start)<Math.abs(spoken[best].start-f.start)) ? i : best,-1);
    const phrase = index >= 0 && span(f.text, spoken, index);
    if (!phrase) continue;
    const tokens = f.text.trim().split(/[\s|]+/);
    f.words = spoken.slice(phrase.i, phrase.i+phrase.n).map((w,i) => [w.start,w.end,tokens[i]]);
    log.push('titles: restored the spoken times for "' + f.text + '"');
  }
  return log;
}
function judge(flips, spoken, shown) {
  const at = [];
  const titles = (flips || []).filter(f=>f.mode===7).map(f=>({...f}));
  restore(titles,spoken); // earlier drafts may have kept only the emphasized word's cue
  for (const f of titles) {
    const drawn = shown.words.filter(w => w.kind === 'title' && Math.abs(w.at-f.start) < .006)
      .flatMap(w => w.w.trim().split(/\s+/).map(token=>({...w,w:token})));
    for (const [cue,,word] of (f.words || []).filter(Array.isArray)) {
      const same = w => norm(w) === norm(word);
      const voice = spoken.filter(w => same(w.word) && Math.abs(w.start-cue) < .15)
        .sort((a,b) => Math.abs(a.start-cue)-Math.abs(b.start-cue))[0];
      if (!voice) continue;
      const i = drawn.findIndex(w => same(w.w));
      if (i < 0) {
        const omitted = shown.left?.some(w=>same(w.w) && Math.abs(w.t-cue)<.05);
        // Numeric cards and authored swaps draw a different label from their source words.
        if (f.phrase && !omitted && !f.count && !f.swap && !['count-up','slot-roll'].includes(f.effect))
          at.push({at:cue,word,what:word+' has no recorded title entrance'});
        continue;
      }
      const frame = drawn.splice(i,1)[0].a / shown.fps;
      const late = frame - (voice.heard ?? voice.start);
      if (late > .05 + 1e-6) at.push({at: cue, word, off: +late.toFixed(3), what: word + ' first appears ' + late.toFixed(2) + ' s after its sound'});
    }
  }
  return {id:'spoken title entrances', ok:!at.length, ours:at.length+' missed entrances', limit:'0.05 s late', at, fix:'Use the spoken word times for the title and its entrance.'};
}
module.exports = {span, plan, restore, judge};
