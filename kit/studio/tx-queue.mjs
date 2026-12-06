// Which take's words are read next. Every take of a video is read as soon as it lands, one at a time: the take the clips
// come from first, then the others in the order they were added. In Loop 4d three takes landed together and only the
// longest was read (the one the clips would come from); the other two waited twenty minutes, until the agent picked each
// one as the take to cut. A queue library (p-queue, MIT) runs promises one at a time, which Studio's own task line
// already does: what was missing is the choice of the take, so this is that choice and nothing more.
// In: the takes of the video, the take the clips come from, and done(take): its words are read, or its read failed
// Out: next(), the take to read now or null when every take is done; waiting(), the takes that wait their turn
export const next = (footage, first, done) => [first, ...(footage || [])].filter(Boolean).find(f => !done(f)) || null;
export const waiting = (footage, reading, done) => (footage || []).filter(f => f !== reading && !done(f));
