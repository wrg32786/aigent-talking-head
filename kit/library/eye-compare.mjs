// Compares measured draft choices with the closest supported reference target.
// In: a normalized draft and ordered frame studies
// Out: timed, human-readable differences with both measurements
const pct = v => { const x = 100*v; return (x >= 10 ? Math.round(x) : +x.toFixed(1)) + '%'; };
const num = v => +v.toFixed(2);
const clock = t => Math.floor(t/60) + ':' + String(Math.floor(t%60)).padStart(2,'0');
const center = z => Array.isArray(z) && z.length === 2 ? (z[0]+z[1])/2 : null;

export function compare(draft, entries) {
  const diffs = [], refs = entries.map(e => e.id);
  // A warning needs every measured reference on the same side of the threshold.
  // Ties keep the lead. Unknown measurements supply no evidence either way.
  function measure(what, t, ours, target, distance, outside, describe, repair) {
    if (ours == null || (typeof ours === 'number' && !Number.isFinite(ours))) return;
    const candidates = entries.map(e => ({e, v:target(e)})).filter(x => x.v != null);
    if (!candidates.length || candidates.some(({v}) => !outside(v))) return;
    if (typeof ours === 'number' && candidates.some(({v}) => Math.sign(v-ours) !== Math.sign(candidates[0].v-ours))) return;
    const {e,v} = candidates.reduce((a,b) => distance(b.v) < distance(a.v) ? b : a);
    const who = '@' + e.source.account.replace(/^@/, '');
    diffs.push({what,t:t ?? null,ours,ref:v,ratio:typeof v === 'number' && v !== 0 ? num(ours/v) : null,
      say:describe(v,who,t == null ? '' : ' at '+clock(t)), ...(repair ? {fix:repair} : {})});
  }
  // bigger captions than a reference are never flagged: the person's own minimum caption size wins (lap5f), and so does legibility
  function size(item, kind, limit, key) {
    const ours = item.cap_height_share;
    measure(kind+'-size', item.t, ours, e => e.targets[key] || null, v => Math.abs(ours/v-1),
      v => (kind === 'caption' ? ours < v : true) && Math.abs(ours/v-1) > limit + 1e-9,
      (v,who,at) => 'The '+kind+at+' is '+pct(Math.abs(ours/v-1))+' '+(ours<v?'smaller':'larger')+' than '+who+"'s (letters "+pct(ours)+' of frame height, theirs '+pct(v)+').');
  }
  const colors = new Set((draft.titleColors || []).map(c => c.toLowerCase()));
  for (const title of draft.titles || []) {
    size(title,'title',0.25,'title_cap_height_share');
    const side = title.vs_head;
    measure('title-vs-head',title.t,side,e=>e.targets.title_vs_head,()=>0,
      v=>side==='in-front' && ['behind','above','beside'].includes(v),
      (v,who,at)=>'The title'+at+' sits in front of the head while '+who+' places it '+v+' the head.');
    const y = title.box ? title.box[1]+title.box[3]/2 : null;
    measure('title-zone',title.t,y,e=>center(e.targets.title_zone),v=>Math.abs(y-v),v=>Math.abs(y-v)>0.120000001,
      (v,who,at)=>'The title'+at+' is centered '+pct(y)+' down the frame compared with '+pct(v)+' for '+who+'.');
    if (title.fill) colors.add(title.fill.toLowerCase());
  }
  for (const c of draft.captions || []) size(c,'caption',0.3,'caption_cap_height_share');
  measure('title-colors',null,colors.size,e=>e.targets.max_title_colors,v=>Math.abs(v-colors.size),v=>colors.size>v,
    (v,who)=>'The titles use '+colors.size+' colors compared with a maximum of '+v+' for '+who+'.');
  const first = draft.first_text_s;
  measure('first-text',first,first,e=>e.targets.first_text_s,v=>Math.abs(first-v),v=>first>v+0.5,
    (v,who)=>'The first text appears at '+num(first)+' s compared with '+v+' s for '+who+'.');
  const cuts = draft.cuts || [], mid = cuts.filter(c=>c.at==='mid-word');
  const share = cuts.length ? mid.length/cuts.length : null;
  measure('cut-on-word',mid[0]?.t,share,e=>{
    const counts=e.measured?.cut_alignment;
    const total=Object.values(counts || {}).reduce((a,b)=>a+b,0);
    return total ? counts['mid-word']/total : null;
  },v=>Math.abs(share-v),v=>share>1/3 && v<0.2,
  (v,who)=>pct(share)+' of cuts land inside a word compared with '+pct(v)+' for '+who+'.');
  const density = draft.effects != null && draft.duration_s>0 ? draft.effects*10/draft.duration_s : null;
  measure('effects-density',null,density,e=>e.targets.effects_per_10s,v=>Math.abs(density-v),v=>density>1.5*v,
    (v,who)=>'Every 10 seconds have '+num(density)+' effects compared with '+v+' for '+who+'.');
  const length = draft.duration_s / 10;
  for (const [field, metric, label, fix] of [
    ['transitions','transitions_per_10s','picture transitions','Add a measured reference transition at a change of shot.'],
    ['kinetic','kinetic_per_10s','kinetic titles','Give a spoken phrase the reference’s word build or entrance.'],
    ['behind','behind_per_10s','behind-head titles','Place a planned hero word behind the head on a masked shot.'],
    ['families','font_families','font families','Use the pair’s second family on a supporting or accent word.'],
  ]) {
    const ours = draft[field];
    measure(field, null, ours, e => {
      const v = e.targets[metric] ?? (field === 'families' && e.fonts?.pair ? new Set(e.fonts.pair).size : null);
      return v == null ? null : field === 'families' ? v : Math.round(v * length);
    }, v => Math.abs(v-ours), v => ours < v * (field === 'families' ? 1 : 2/3),
    (v,who) => `This edit has ${ours} ${label}. ${who}'s study calls for ${v}.`,fix);
  }
  for (const {name,t} of entries.length ? draft.missingMarks || [] : []) {
    diffs.push({what:'brand-icon',t,ours:0,ref:null,ratio:null,say:`${name} is spoken at ${clock(t)} without its mark.`,
      fix:`Place the real ${name} mark on its spoken name. If the mark is unavailable, flag it for review.`});
  }
  return { checked:entries.length, refs, diffs, summary: summary(diffs) };
}

// one line per kind of difference, with every time it happens, so the agent reads the board's problems at a glance
function summary(diffs) {
  const by = new Map();
  for (const d of diffs) { const l = by.get(d.what) || []; l.push(d); by.set(d.what, l); }
  return [...by.values()].map(l => l.length === 1 ? l[0].say : l[0].say + ' The same at ' + l.slice(1).filter(d => d.t != null).map(d => clock(d.t)).join(', ') + '.');
}
