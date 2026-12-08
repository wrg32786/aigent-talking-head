// Read B-roll locations on a draft, falling back to the active reference when it supplies the timeline.
// In: the build folder and cut, reference mode, and a reader for the reference timeline.
// Out: shot tags on the draft clock, or fractions of the reference duration.
import Recreate from '../recreate.cjs';

export function referenceSpots(build, cut, mode, readReference) {
  const slots = build && Recreate.readPlan(build)?.broll;
  if (Array.isArray(slots) && slots.length) {
    return slots.map(slot => ({
      at: +slot.start + 0.05, seconds: +(slot.end - slot.start).toFixed(2), label: 'B-roll', slot,
      detail: slot.what ? `it shows ${slot.what}` : slot.ref ? 'the reference shows B-roll here' : 'the look has B-roll here',
      ...(slot.what ? {what: slot.what} : {}),
    }));
  }

  // Older drafts store cutaways on the shots themselves. These times already belong to this cut.
  const shots = Recreate.shotsOf(build, cut).filter(shot => shot.cutaway);
  if (shots.length) {
    return shots.map(shot => ({
      at: +shot.start + 0.05, seconds: +(shot.end - shot.start).toFixed(2), label: 'B-roll',
      detail: shot.broll ? `it shows ${shot.broll}` : 'the reference cuts away here',
      ...(shot.broll ? {what: shot.broll} : {}),
    }));
  }

  if (!mode || mode === 'off' || mode === 'look') return [];
  const reference = readReference();
  if (!reference?.seconds) return [];
  return (reference.parts || []).filter(p => p.kind === 'broll').map(p => ({
    frac: p.at / reference.seconds, label: p.label, detail: p.detail, ...(p.what ? {what: p.what} : {}),
    ...(p.end > p.at ? {fracLen: (p.end - p.at) / reference.seconds} : {}),
  }));
}
