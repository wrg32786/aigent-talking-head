// What the render route answers when it starts a render (kit/studio/server.mjs, /api/render): the route's own fields, built before the
// render starts, so a throw here is an error answer with no render behind it (row 31e01bda; PR 209 fixed one such throw, fx.unplaced).
// In: the exports picked, the exports pass plan, the notes told before the render, the effects pass plan (renderEffects fx, or null), the
//     effects the draft uses.
// Out: { exports, plan, notes, fx, effectsUnplaced, effectsSkipped, fix? }; the route adds the view of Studio once the render runs.
export function renderReply({ exports, plan, notes, fx, effects }) {
  const unplaced = (fx && fx.unplaced) || [], off = effects.length > 0 && !fx;
  return { exports, plan, notes, fx, effectsUnplaced: unplaced.length ? `Not placed, there was no room in the part of the video you chose: ${unplaced.map(x => x.replace(/-/g, ' ')).join(', ')}.` : null,
    effectsSkipped: off ? 'Effects are not set up on this computer, so this reel renders without them.' : null, ...(off ? { fix: ['effects'] } : {}) };
}
