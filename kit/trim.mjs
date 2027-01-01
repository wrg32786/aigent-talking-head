#!/usr/bin/env node
// In:  input video path and plain-English trim/silence instruction
// Out: trimmed MP4 and cut manifest JSON rendered on Modal
// Feature 4: Plain-English FFmpeg trim and dead-air / silence cleanup, executed on Modal.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runModalJob } from './cloud/reel_modal_client.mjs';

function parseTimeToken(s) {
  if (s.includes(':')) {
    const [m, sec] = s.split(':').map(Number);
    if (Number.isFinite(m) && Number.isFinite(sec)) return m * 60 + sec;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function parseTrimInstruction(instruction) {
  const original = String(instruction || 'cut dead air and silences');
  const text = original.toLowerCase();
  const plan = {
    instruction: original,
    removeSilences: true,
    noiseDb: -35,
    minSilence: 0.35,
    pad: 0.08,
    trimStart: 0,
    trimEnd: 0,
    rangeStart: null,
    rangeEnd: null,
  };

  if (/\b(tight|viral|fast|aggressive|snappy|punchy)\b/.test(text)) {
    plan.minSilence = 0.25;
    plan.pad = 0.05;
    plan.noiseDb = -32;
  } else if (/\b(gentle|natural|relaxed|light|breath|breaths)\b/.test(text)) {
    plan.minSilence = 0.6;
    plan.pad = 0.14;
    plan.noiseDb = -38;
  }

  if (/\b(keep silences|no silence|don't cut pauses|dont cut pauses)\b/.test(text)) {
    plan.removeSilences = false;
  }

  const pauseMatch = text.match(/(?:pauses?|silences?|gaps?)\s+(?:over|longer than|above|>)\s*([0-9.]+)\s*s?/);
  if (pauseMatch) plan.minSilence = Math.max(0.12, Number(pauseMatch[1]));

  const firstMatch = text.match(/(?:trim|cut|skip|drop)\s+(?:the\s+)?first\s+([0-9:.]+)\s*(?:s|sec|seconds)?/);
  if (firstMatch) plan.trimStart = parseTimeToken(firstMatch[1]) || 0;

  const lastMatch = text.match(/(?:trim|cut|skip|drop)\s+(?:the\s+)?last\s+([0-9:.]+)\s*(?:s|sec|seconds)?/);
  if (lastMatch) plan.trimEnd = parseTimeToken(lastMatch[1]) || 0;

  const rangeMatch = text.match(/(?:keep|from)\s+([0-9:.]+)\s*(?:s|sec)?\s*(?:to|-)\s*([0-9:.]+)\s*(?:s|sec)?/);
  if (rangeMatch) {
    plan.rangeStart = parseTimeToken(rangeMatch[1]);
    plan.rangeEnd = parseTimeToken(rangeMatch[2]);
  }

  return plan;
}

export function trimClip({ input, instruction = 'cut dead air and silences', out = 'trimmed.mp4' } = {}) {
  if (!input || !existsSync(input)) throw new Error('Input video not found: ' + input);
  const plan = parseTrimInstruction(instruction);
  const res = runModalJob({
    op: 'trim',
    input: resolve(input),
    out: resolve(out),
    plan,
  });
  return {
    ...res,
    plan,
    summary: `Trimmed ${res.originalDuration}s -> ${res.trimmedDuration}s (saved ${res.secondsSaved}s across ${res.removed.length} silence cuts).`,
  };
}

function parseArgs(argv) {
  const flag = name => argv.includes('--' + name);
  const opt = (name, def) => { const i = argv.indexOf('--' + name); return i >= 0 && i + 1 < argv.length ? argv[i + 1] : def; };
  return {
    dryRun: flag('dry-run'),
    input: opt('input', null),
    instruction: opt('say', 'cut dead air and silences'),
    out: opt('out', 'trimmed.mp4'),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.dryRun) {
    const plan = parseTrimInstruction(opts.instruction);
    console.log(JSON.stringify({ dryRun: true, input: opts.input, out: opts.out, plan }, null, 2));
    process.exit(0);
  }
  console.log(JSON.stringify(trimClip(opts), null, 2));
}
