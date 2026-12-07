// Free memory before a render that needs the person mask (Will's Windows session, 2026-11-19: a BiRefNet mask was killed
// with 10 to 12 GB free). The numbers are kit/mask_refine.py MATTE_PEAK_GB, one table per provider, plus 0.8 GB for the
// decoder, encoder and cleanup: the portrait mask needs 8.8 GB free on the processor and 25.8 GB on the graphics chip
// (DirectML). If the graphics chip does not fit and the processor does, the kit uses the processor. kit/mask.py checks
// the same thing again just before it loads the model.
// With the cloud boost on (STUDIO_CLOUD=modal and set up, kit/cloud) the cut-out runs on a cloud GPU (kit/cloud/cloud_matte.py), so this computer's memory
// does not decide it and nobody is asked (lap3h: Studio asked about 8.8 GB with the cloud on); kit/mask.py goes on here only if the cloud stops mid-run.
//   const MC = require('./memcheck.cjs'); MC.renderCheck('<job>/build') -> { needed, ok, model, provider (cpu, dml or cloud), preferred,
//   adapted, needGB, freeGB, totalGB, tight, message, note, options }
const os = require('os');
const fs = require('fs');
const path = require('path');
const R = require('./rules.cjs');

const PEAK_GB = {
  cpu: { 'birefnet-general-lite': 7.1, 'birefnet-general': 8.0, 'birefnet-portrait': 8.0 },
  dml: { 'birefnet-general-lite': 25.0, 'birefnet-general': 25.0, 'birefnet-portrait': 25.0 },
};
const DEFAULT_MODEL = 'fast'; // the default on this computer's processor; with the cloud GPU on the default is 'best' (defaultModel(), as kit/mask.py)
// the quality settings (kit/mask.py PROFILES) load these weights
const PROFILE_MODEL = { fast: 'birefnet-lite', best: 'birefnet-portrait' };
const TIGHT_GB = 2.5;
function availableProviders() {
  if (process.env.MASK_PROVIDER === 'dml') return ['dml'];
  if (process.env.MASK_PROVIDER === 'cpu') return ['cpu'];
  return process.platform === 'win32' ? ['dml', 'cpu'] : ['cpu'];
}
function needGB(model, provider) {
  if (model === 'mediapipe') return 0.5;
  const peaks = provider === 'dml' ? PEAK_GB.dml : PEAK_GB.cpu;
  const m = PROFILE_MODEL[model] || model, name = m === 'birefnet-lite' ? 'birefnet-general-lite' : m;
  return +((peaks[name] ?? peaks['birefnet-portrait']) + 0.8).toFixed(1);
}
// os.freemem() is the memory the OS can hand out now (MemAvailable on Linux, available physical memory on Windows)
const freeGB = () => +(Number(process.env.MEMCHECK_FREE_GB) || os.freemem() / 1073741824).toFixed(1);
const totalGB = () => +(Number(process.env.MEMCHECK_TOTAL_GB) || os.totalmem() / 1073741824).toFixed(1);
const preferredProvider = () => availableProviders()[0] || 'cpu';
function pickProvider(model, free = freeGB()) {
  const have = availableProviders();
  if (process.env.MASK_PROVIDER === 'dml' || process.env.MASK_PROVIDER === 'cpu') return preferredProvider();
  const fits = have.filter(p => free >= needGB(model, p));
  return fits[0] || have.reduce((a, b) => needGB(model, a) <= needGB(model, b) ? a : b);
}
const OPTIONS = [
  { id: 'front', label: 'Titles in front', detail: 'Nothing goes behind your head this render, so no mask is needed.' },
  { id: 'light', label: 'Lighter mask', detail: 'About 0.5 GB and fast, with rougher hair edges.' },
  { id: 'anyway', label: 'Try anyway', detail: 'It may stop for low memory partway through.' },
];

function shortMsg(provider, need, free) {
  const where = provider === 'dml' ? ' on the graphics chip' : '';
  return `Not enough free memory for the high-quality person mask${where}: it needs about ${need} GB and ${free} GB is free. Close other apps, put the titles in front of you, or use the lighter mask.`;
}
const tightMsg = free => `This computer has only ${free} GB free. Close other apps before you transcribe or render, or the run may stop for low memory.`;
// the cloud is on and set up: asked of kit/cloud once a minute at most (it asks Python), and only when STUDIO_CLOUD asks for it at all
let CL = null;
function cloudOn() {
  if (/^(off|0|no|false|local|none|)$/i.test(String(process.env.STUDIO_CLOUD || 'off').trim())) return false;
  if (!CL || Date.now() - CL.at > 60e3) { let on = false; try { on = !!require('./cloud/index.cjs').status(process.env.PYTHON).on; } catch { /* not set up: here */ } CL = { at: Date.now(), on }; }
  return CL.on;
}
function check(model) {
  const m = R.MASK_MODELS[String(model || defaultModel()).toLowerCase()] || DEFAULT_MODEL;
  const free = freeGB(), total = totalGB(), preferred = preferredProvider();
  if (m !== 'mediapipe' && cloudOn()) { const here = needGB(m, pickProvider(m, free)); return { needed: true, ok: true, model: m, provider: 'cloud', preferred, adapted: false, needGB: 0, freeGB: free, totalGB: total, tight: free < TIGHT_GB, message: null, note: `The person cut-out runs on the cloud GPU, so it does not need this computer's memory${free < here ? ` (here it would need about ${here} GB, and ${free} GB is free; if the cloud stops partway, the rest is cut out here)` : ''}.`, options: [] }; }
  const provider = pickProvider(m, free), need = needGB(m, provider);
  const ok = m === 'mediapipe' || free >= need, adapted = ok && preferred !== provider, tight = free < TIGHT_GB;
  const message = ok ? null : shortMsg(provider, need, free);
  const note = adapted
    ? `This computer has ${free} GB free. The high-quality person mask on the graphics chip needs about ${needGB(m, preferred)} GB, so this render uses the processor instead (about ${need} GB). It can take longer.`
    : (!ok ? null : tight ? tightMsg(free) : null);
  return { needed: m !== 'mediapipe', ok, model: m, provider, preferred, adapted, needGB: need, freeGB: free, totalGB: total, tight, message, note, options: ok ? [] : OPTIONS };
}
// what kit/mask.py picks when nobody named a quality: best (birefnet-portrait on every frame) on the cloud GPU, fast on the processor
const defaultModel = () => cloudOn() ? 'best' : DEFAULT_MODEL;
const preflight = () => check(defaultModel());

// a rebuild of <build>: does it need the person mask (something behind the head), and is there room for it?
function renderCheck(build, opts = {}) {
  const base = preflight();
  const none = { ...base, needed: false, ok: true, message: null, options: [], adapted: false, note: base.tight ? (base.note || tightMsg(base.freeGB)) : null };
  let cut = {};
  try { cut = JSON.parse(fs.readFileSync(path.join(build, 'cut.json'), 'utf8')); } catch { return none; }
  if (!(cut.titles && cut.mask)) return none;
  let spec; try { spec = R.maskSpec(cut, { model: opts.model }); } catch { spec = {}; }
  return check(spec.model || process.env.MASK_MODEL || defaultModel());
}

module.exports = { PEAK_GB, DEFAULT_MODEL, defaultModel, TIGHT_GB, needGB, freeGB, totalGB, availableProviders, preferredProvider, pickProvider, check, preflight, renderCheck, cloudOn, OPTIONS, forget: () => { CL = null; } };
