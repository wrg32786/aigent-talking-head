// The frame of an edit, and a test's dry run, for kit/assemble.cjs.
// canvas(cut): cut.json "canvas": [w, h], both even and 64 or more; else 1080x1920 (vertical). A Wide job is [1920, 1080].
// runner(execFileSync): with ASSEMBLE_PLAN=<file>, every ffmpeg call is written to that file instead of run, so a test can
// read the filter graph with nothing encoded (tests/wide-canvas.test.mjs); without it, execFileSync itself.
// In: the edit (cut.json, as kit/look.cjs reads it); execFileSync, and ASSEMBLE_PLAN from the environment
// Out: [width, height] of the frame; a function that runs a command, or for ffmpeg writes it down when planning
'use strict';
const fs = require('fs');

exports.canvas = (cut) => {
  const c = cut && cut.canvas;
  return Array.isArray(c) && c.length === 2 && c.every((n) => Number.isInteger(+n) && +n >= 64 && +n % 2 === 0) ? c.map(Number) : [1080, 1920];
};

exports.runner = (exec) => {
  const file = process.env.ASSEMBLE_PLAN;
  if (!file) return exec;
  const plan = [];
  process.on('exit', () => fs.writeFileSync(file, JSON.stringify(plan)));
  return (cmd, args, opts) => (cmd === 'ffmpeg' ? (plan.push(args), Buffer.alloc(0)) : exec(cmd, args, opts));
};
