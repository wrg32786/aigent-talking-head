// Studio's drafts and renders run below the person's own programs (fleet 15, brief26 G3): a render at normal priority on the machine they watch
// the preview on may starve its playback, and Will ran the whole Studio server at BelowNormal by hand. Each step Studio starts is lowered once
// (os.setPriority: nice 10 on Linux and macOS, the Below normal class on Windows); ffmpeg, Chrome and Python started by that step inherit it.
// In:  the process id of a step that was just started; STUDIO_PRIORITY=normal leaves every step as it is
// Out: lower(pid) true when it was lowered
'use strict';
const os = require('os');
function lower(pid) {
  if (!pid || process.env.STUDIO_PRIORITY === 'normal') return false;
  const want = os.constants.priority.PRIORITY_BELOW_NORMAL;
  try { if (os.getPriority(pid) < want) os.setPriority(pid, want); return true; } catch { return false; } // already as low or lower stays (never raised); one that ended or a system that refuses runs as it is
}
module.exports = { lower };
