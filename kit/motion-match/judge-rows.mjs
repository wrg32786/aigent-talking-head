// motion-match/judge-rows: the one call the strict judge (kit/studio/judge.mjs) makes. It answers, as judge rows, "does the text of
// this render move when the reference's text moves?" and never throws: a render is never refused because it could not be judged.
//
//   rows({ file, refs, dir?, name?, say? })  -> [row] or []
//        file: the video being judged. refs: the judge's reference list ([{ lead, same, scale, video, dir, ... }]); only a lead
//        reference that is RECREATED (same, the same words at the same times) is held to timing, because a "copy the look" render
//        has its own words at its own times. dir/name: where to keep the numbers (motion-<name>.json) and, on a fail, the sheets.
//        Each row is { id: 'text motion', ok: true | false | null, ours, limit, at: [{ at, end, what }], fix, sheets? }
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { compareFiles, regionsFromFrames, LIMITS } from './compare.mjs';
import { buildSheets } from './sheets.mjs';

const r2 = x => +(+x).toFixed(2), read = f => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };
export function describe(report) {
  const out = [];
  for (const r of report.regions) for (const e of r.events || []) {
    if (e.pass) continue; const what = e.kind === 'in' ? 'comes in' : 'goes out';
    out.push({ at: r2(e.ref.startS), end: r2(e.ref.endS), what: e.errorS ? `${r.label} ${what} ${Math.abs(e.errorS.start)} s ${e.errorS.start > 0 ? 'late' : 'early'} (it ends ${Math.abs(e.errorS.end)} s ${e.errorS.end > 0 ? 'late' : 'early'})` : `${r.label} ${what} in the reference and nothing happens there in ours` });
  }
  return out.sort((a, b) => a.at - b.at);
}
export async function rows({ file, refs = [], dir, name = 'video', say = () => {} } = {}) {
  try {
    const lead = refs.find(r => r.lead && r.same && r.video && r.dir && existsSync(r.video)); if (!lead || !file || !existsSync(file)) return [];
    const F = read(join(lead.dir, 'frames.json')); if (!F || !F.texts) return [];
    const regions = regionsFromFrames(F, 25); if (!regions.length) return [];
    say('comparing how the text moves with the reference, frame by frame');
    const { report } = compareFiles(lead.video, file, F, { scale: lead.scale || 1, regions }); if (report.ok === null) return [];
    let sheets = null;
    if (dir) {
      mkdirSync(dir, { recursive: true }); writeFileSync(join(dir, `motion-${name}.json`), JSON.stringify(report, null, 1));
      if (!report.ok) try { sheets = buildSheets({ refFile: lead.video, cloneFile: file, report, outDir: join(dir, `motion-${name}-sheets`) })[0]; } catch { /* the numbers are enough */ }
    }
    const off = Math.abs(report.offsetS) >= 0.04 ? `, the whole render ${Math.abs(report.offsetS)} s ${report.offsetS > 0 ? 'late' : 'early'}` : '';
    return [{ id: 'text motion', ok: report.ok, ours: `${report.passed} of ${report.measured} pieces of text move within ${report.limits.timing} s of the reference${off}`, limit: `${LIMITS.timing} s, start and end of each move`,
      at: describe(report).slice(0, 12), fix: `Put the title or caption on the frame the reference has it (set_word_edits say on that word) and give it the reference's entrance length.${sheets ? ` Look at ${sheets}: reference, render and difference side by side.` : ''}`, ...(sheets ? { sheets } : {}) }];
  } catch (e) { return [{ id: 'text motion', ok: null, ours: 'not measured', note: String(e.message || e).slice(0, 200) }]; }
}
