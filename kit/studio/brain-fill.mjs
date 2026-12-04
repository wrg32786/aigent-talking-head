// Where each brain shot's picture comes from (SPEC section 6.1). resolve() walks the stages in order and returns
// the first that gives a file, recording every stage it tried in tried[]:
//   1  your Vault, when the best match is at or over the bar (vault-match.mjs BAR 55)
//   2  your connected agent searches free libraries (footage shots only, network up, an agent live). This never
//      waits: the agent answers later through use_found_asset, and its pick replaces the built-in (kept in the
//      slot's alt[] by landLate; no Swap UI reads it yet)
//   2b Studio's own search when no agent is live (settings.brain.autoSearch, on by default), with the strict bar:
//      2 or more query stems in the title or tags (one in the title), no people, a license from the provider's API
//   3  the animated built-in: always places something, so the draft is never empty
// Stage 4 (generation) comes in PR 9. Everything outside is passed in (ctx), so tests need no network or Chrome.
import * as VM from './vault-match.mjs';
import * as FL from './freelib.mjs';
import { createRequire } from 'module';
const BF = createRequire(import.meta.url)('../broll-fit.cjs');

const FOOTAGE = new Set(['clip', 'photo']);
export const isFootage = shot => FOOTAGE.has(shot.kind || shot.type) || !!(shot.wantsFootage && (shot.alt || []).some(a => FOOTAGE.has(a.type || a.kind)));
const withTimeout = (p, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error(`no answer in ${ms / 1000} s`)), ms); p.then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });

// which brain slots want footage: a built-in was planned on a story, claim, hook or question line (numbers, lists,
// how-to steps and contrasts stay drawn: drawnFirst) with 2 or more concrete words to search for. The built-in stays
// as the offline fill. Returns { kind, query } or null.
const FOOTAGE_CLS = new Set(['story', 'claim', 'hook', 'question']);
export function footageFor(slot, line, nounQuery = x => x) {
  const fill = (slot && slot.fill) || {}; if (fill.clip || !FOOTAGE_CLS.has(slot && slot.cls)) return null;
  const q = String(BF.subjectOf(line) || fill.query || nounQuery(line || '') || '').trim(), n = q.split(/\s+/).filter(Boolean);
  if (n.length < 2) return null;
  return { kind: slot.cls === 'story' && slot.layout === 'takeover' ? 'clip' : 'photo', query: n.slice(0, 3).join(' ') };
}

// Studio's own search (stage 2b): providers in the spec's order, the first result over the two-stem bar that
// passes verify. Returns { item, result } or null.
export async function studioSearch(shot, ctx) {
  const kind = (shot.kind || shot.type) === 'clip' ? 'video' : 'photo', q = shot.query, setting = (shot.brief && shot.brief.setting) || null; if (!q) return null;
  for (const prov of FL.usable(kind, ctx.deps)) {
    let rs; try { // the place of the take is a search word too, unless the shot names its own
      const find = x => (ctx.search || FL.search)(prov, x, { kind, subject: q, setting }, ctx.deps);
      rs = setting && !BF.sceneOf(q) ? [...await find(`${q} ${setting}`), ...await find(q)] : await find(q);
    } catch (e) { (ctx.tried || []).push({ stage: '2b', provider: prov, why: e.message }); continue; }
    for (const r of rs) {
      if (BF.fit(r, { subject: q, setting: setting || '' }).clash) continue; // the wrong animal, or snow in a forest story
      // 2 query words in the title or tags, and one of them in the title: tags alone place off-topic pictures
      if (FL.matches(r, q) < 2 || FL.matches({ title: r.title }, q) < 1 || FL.peopleIn(r) || (r.url && !FL.hostOk(prov, r.url, (ctx.deps || {}).env))) continue;
      // a find already on another shot of this video is not shown twice
      const have = ctx.deps && ctx.deps.findByExt ? ctx.deps.findByExt(prov, String(r.extId)) : null; if (have && ctx.used && ctx.used.has(have.id)) continue;
      const v = await (ctx.verify || FL.verify)(r, ctx.deps); if (!v.ok) continue;
      // a download that fails is one find lost, not the search
      try { return { item: await (ctx.fetchAsset || FL.fetchAsset)(v.result, { by: 'studio', query: q }, ctx.deps), result: v.result, provider: prov }; }
      catch (e) { (ctx.tried || []).push({ stage: '2b', provider: prov, why: e.message }); }
    }
  }
  return null;
}

// shot: { beat, kind ('clip' | 'photo' | a drawn kind), query, brief, card, offline, alt[] }
// ctx: { items (the Vault), online, agentLive, autoSearch, builtin(shot) -> item, askAgent(shot), deps, timeoutMs }
// returns { item, stage, tried[], research: 'asked' | null }
export async function resolve(shot, ctx = {}) {
  const tried = []; ctx = { ...ctx, tried };
  // 1. the Vault
  if (shot.brief && ctx.items && ctx.items.length) {
    const c = VM.candidates(shot.brief, ctx.items, { exclude: ctx.used || new Set(), n: 1 })[0];
    if (c && c.score >= VM.BAR) { tried.push({ stage: '1', hit: c.id, score: c.score }); return { item: c.item, stage: 'vault', tried, research: null }; }
    tried.push({ stage: '1', why: c ? `best ${c.score}, under ${VM.BAR}` : 'nothing close' });
  } else tried.push({ stage: '1', why: 'no brief or empty Vault' });
  let research = null;
  if (isFootage(shot)) {
    if (!ctx.online) tried.push({ stage: '2', why: 'offline' });
    else if (ctx.agentLive) { research = 'asked'; tried.push({ stage: '2', why: 'asked your agent; the built-in stands until it picks' }); if (ctx.askAgent) { try { ctx.askAgent(shot); } catch {} } }
    else if (ctx.autoSearch === false) tried.push({ stage: '2b', why: 'Studio search is off' });
    else {
      // the timeout also stops the requests, so a slow download does not land in the Vault unplaced
      const ms = ctx.timeoutMs || FL.SRC.budget.studioSearchMs, ac = new AbortController();
      try { const r = await withTimeout(studioSearch(shot, { ...ctx, deps: { ...ctx.deps, signal: ac.signal } }), ms).finally(() => ac.abort());
        if (r) { tried.push({ stage: '2b', hit: `${r.provider}:${r.result.extId}` }); return { item: r.item, stage: 'search', tried, research: null }; }
        tried.push({ stage: '2b', why: 'nothing over the match bar' }); }
      catch (e) { tried.push({ stage: '2b', why: e.message }); }
    }
  }
  // 3. the animated built-in (the floor)
  const item = ctx.builtin ? await ctx.builtin(shot) : null;
  tried.push({ stage: '3', ...(item ? { hit: item.id } : { why: 'no built-in could be made' }) });
  return { item, stage: item ? 'builtin' : null, tried, research };
}

// a late research pick replaces the built-in on its slot; the built-in stays first in alt[] for Swap
export function landLate(slot, clipId) {
  if (!slot || !slot.clip) return { clip: clipId, alt: [] };
  if (slot.clip === clipId) return slot;
  return { ...slot, clip: clipId, alt: [slot.clip, ...(slot.alt || []).filter(x => x !== slot.clip && x !== clipId)].slice(0, 4), by: 'research' };
}

// get_broll_research: the beats that want footage, what the agent may use, and the license rules in two lines
export function research(shots, { type = null, deps = {} } = {}) {
  const want = shots.filter(isFootage).slice(0, FL.SRC.budget.beatsPerVideo);
  return {
    contentType: type,
    setting: (want.find(s => s.brief && s.brief.setting) || { brief: {} }).brief.setting || null,
    beats: want.map(s => ({ beat: s.beat, line: s.line || null, cls: s.cls || null, brief: s.brief || null, query: s.query || null, kind: (s.kind || s.type) === 'clip' ? 'video' : 'photo',
      seconds: s.seconds || null, orientation: s.orientation || 'portrait', avoid: ['people', 'logos', 'brand names', 'text on screen', ...((s.brief && s.brief.avoid) || [])] })),
    providers: { photo: FL.usable('photo', deps), video: FL.usable('video', deps) },
    rules: ['Studio checks every license itself with the provider: only CC0, public domain, CC BY, NASA, Pixabay and Pexels are placed; CC BY gets a credit line.',
      'Search for the exact subject and what it does (bull elk bugling, not elk), in the place of the take (setting). Prefer no people and no logos. Pick nothing rather than a weak match: a built-in that fits beats footage that does not.'],
    budget: FL.SRC.budget,
  };
}
