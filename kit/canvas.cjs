// The frame of an edit, and a test's dry run, for kit/assemble.cjs.
// canvas(cut): cut.json "canvas": [w, h], both even and 64 or more; else 1080x1920 (vertical). A Wide job is [1920, 1080].
// runner(execFileSync): with ASSEMBLE_PLAN=<file>, every ffmpeg call is written to that file instead of run, so a test can
// read the filter graph with nothing encoded (tests/wide-canvas.test.mjs); without it, execFileSync itself.
// In: the edit (cut.json, as kit/look.cjs reads it); execFileSync, and ASSEMBLE_PLAN from the environment
// layer(filters, n, name, [w, h]): an overlay drawn at 1080x1920 (captions, titles, panels: kit/overlay.html) on this frame. On a
// vertical frame it is input n as it is; on another it is scaled to the frame's height and centred, clear at the sides.
// parse('1920x1080'): kit/reel.cjs --canvas, as [w, h] by the same rule, or null.
// Out: [width, height] of the frame; a function that runs a command, or for ffmpeg writes it down when planning; a layer's label
'use strict';
const fs = require('fs');

exports.canvas = (cut) => {
  const c = cut && cut.canvas;
  return Array.isArray(c) && c.length === 2 && c.every((n) => Number.isInteger(+n) && +n >= 64 && +n % 2 === 0) ? c.map(Number) : [1080, 1920];
};

exports.parse = (s) => {
  const c = String(s || '').split('x');
  return c.length === 2 && exports.canvas({ canvas: c }).join('x') === c.join('x') ? c.map(Number) : null;
};

exports.runner = (exec) => {
  const file = process.env.ASSEMBLE_PLAN;
  if (!file) return exec;
  const plan = [];
  process.stderr.write(`ASSEMBLE_PLAN is set: ffmpeg calls are written to ${file}, and nothing is encoded\n`); // a stray one in a real run is seen, not silent
  process.on('exit', () => fs.writeFileSync(file, JSON.stringify(plan)));
  return (cmd, args, opts) => (cmd === 'ffmpeg' ? (plan.push(args), Buffer.alloc(0)) : exec(cmd, args, opts));
};

exports.layer = (filters, n, name, [w, h]) => {
  if (w === 1080 && h === 1920) return `${n}:v`;
  filters.push(`[${n}:v]format=rgba,scale=-2:${h},pad=${w}:${h}:(ow-iw)/2:0:color=black@0[${name}]`);
  return name;
};
