// What happened on this video, for talking it over with the agent afterwards (MCP studio_run_report): what was asked, what
// was chosen and why, which effects came from which reference, what was saved or reused, how the renders scored, and what
// is missing. Read from the notes, the plan, the reviews and the memory, so it holds after a restart.
import { existsSync, readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { createRequire } from 'module';
import * as C from './core.mjs';
import * as MEM from './memory.mjs';
import * as NOTES from './notes.mjs';
import * as RFX from './ref-effects.mjs';
import { refsOf } from './beat-plan.mjs';
const WE = createRequire(import.meta.url)('../word-edits.cjs'), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

export function report(s) {
  if (!s.job) throw Object.assign(new Error('name the job first'), { code: 400 });
  const dir = join(C.ROOT, 'jobs', s.job), n = NOTES.read(s.job), P = n.plan, refs = refsOf(s), chosen = RFX.chosen(s), of = k => n.notes.filter(x => x.kind === k).map(({ id, at, text, message, said, done }) => ({ at, text, ...(message ? { message, said } : {}), ...(done ? { done: true } : {}) }));
  let onWords = []; try { onWords = Object.values(WE.read(dir) || {}).flat(); } catch {}
  const reused = [...new Set(onWords.map(e => e.learned).filter(Boolean))], rd = join(dir, 'review'), reviews = existsSync(rd) ? readdirSync(rd).filter(f => f.endsWith('.json')).map(f => read(join(rd, f))).filter(Boolean) : [];
  const gone = refs.flatMap(r => r.effects.filter(e => e.status !== 'has').map(e => ({ reference: r.ref, effect: e.description, status: e.status, why: e.missing_detail })));
  return { video: s.job, for: s.point || null,
    asked: [...(s.chat || []).filter(m => m.role === 'user').slice(-25).map(m => ({ message: m.id, said: String(m.text).slice(0, 300) })), ...of('ask').map(x => ({ openAsk: x.text, ...(x.done ? { done: true } : {}) }))],
    chose: P ? P.beats.map(b => ({ beat: b.n, said: b.said, moments: b.moments, fires: b.fires.map(f => ({ id: f.id, on: f.say, why: f.why })), ...(b.broll ? { broll: b.broll } : {}), ...(b.plain ? { plain: b.plain } : {}) })) : 'no plan was made',
    fromReferences: refs.map(r => ({ reference: r.ref, lead: r.lead, effects: r.effects.filter(e => (chosen ? chosen.use : []).some(u => u.ref === r.ref && u.id === e.id)).map(e => ({ effect: e.description, studio: e.studio_effect, at: e.times.map(t => t.start) })) })),
    library: { made: MEM.learned().filter(e => e.job === s.job).map(e => ({ name: e.name, what: e.what })), reused: reused.map(name => ({ name, what: (MEM.get('effects', name) || {}).what || 'deleted since' })) },
    signedOff: of('signoff'), pushbacks: of('pushback'), decisions: [...of('decision'), ...of('effects'), ...of('style')], saved: of('library'),
    renders: reviews.sort((a, b) => a.at.localeCompare(b.at)).map(v => ({ reel: v.reel, findings: v.findings.map(f => `${f.check} at ${f.at} s: ${f.what}`), judge: v.judge ? { verdict: v.judge.verdict, score: v.judge.score, scores: v.judge.scores.map(x => ({ area: x.area, score: x.score, saw: x.saw })) } : 'not judged' })),
    lessons: MEM.list('lessons').filter(e => (e.seen || []).some(x => x.job === s.job)).map(e => e.title), warnings: RFX.warnings(s), gaps: [...gone, ...of('gap').map(x => ({ seen: x.text }))] };
}
