// How the teardown starts rea-video (report 7 #10, from Will's local patch). On Windows, Smart App Control blocks the unsigned rea-video.exe launcher
// that pip writes (spawn UNKNOWN), so the kit's own Python, which is signed, starts the same module there: python -m rea_video. Elsewhere the
// rea-video command runs as before, and a launcher that is refused (UNKNOWN, EACCES) falls back to the module. A run that fails is not retried.
// In:  the platform, the rea-video command that was found, the kit's Python, the arguments; the error of a spawn
// Out: launcher() [command, arguments] to start; fallback() the same through Python after a refusal, or null
'use strict';
const viaPython = (py, args) => [py, ['-m', 'rea_video', ...args]];
const launcher = (platform, rea, py, args) => (platform === 'win32' && py ? viaPython(py, args) : [rea, args]);
const fallback = (err, py, args) => (err && ['UNKNOWN', 'EACCES'].includes(err.code) && py ? viaPython(py, args) : null);
module.exports = { launcher, fallback };
