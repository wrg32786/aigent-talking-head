// Plain-English notes about the quality of a render that the PERSON must be told before it starts (chat-first Studio):
// when this machine is too short on memory (or lacks the model) for the full person cutout, anything that goes behind or
// around them is rough. Studio posts the note in the chat itself and keeps it in the task (get_task_log notes), so the
// agent cannot render quietly with a worse mask.
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

// does this machine have the full cutout model (BiRefNet ONNX in rembg's cache)?
export function fullMaskInstalled(env = process.env) {
  const dirs = [env.U2NET_HOME, join(homedir(), '.u2net')].filter(Boolean);
  return dirs.some(d => { try { return readdirSync(d).some(f => /birefnet.*\.onnx$/i.test(f)); } catch { return false; } });
}

// mem: kit/memcheck.cjs check() ({ needGB, freeGB, ok }); choice: the memory option the render was asked with
// (front | light | anyway | undefined); cutoutFx: names of planned effects that cut the person out (Halo ring, ...); cloud: the cloud GPU
// is set up (kit/cloud/backend.cjs pick), so those effects take its best cutout (kit/spoken_fx/matte_src.py) where it matches the picture
export function maskNotes({ mem, choice, cutoutFx = [], hasMaskTitles = false, installed = true, cloud = false }) {
  const out = [], need = mem && mem.needGB, free = mem && mem.freeGB, short = mem && need != null && free != null && free < need;
  const why = short ? `this machine is low on memory (the full cutout needs about ${need} GB free and ${free} GB is free)` : (!installed ? 'the full cutout model is not installed on this machine' : null);
  if (hasMaskTitles && choice === 'front') out.push(`Heads up before this render: ${why || 'you picked no cutout'}, so titles go in front of you instead of behind you.`);
  else if (hasMaskTitles && choice === 'light') out.push(`Heads up before this render: ${why || 'you picked the lighter cutout'}, so anything behind you uses the lighter cutout and the edges around you (hair, hands) will be rough.`);
  else if (hasMaskTitles && choice === 'anyway') out.push(`Heads up before this render: ${why || 'the full cutout is heavy'}, and it is running the full cutout anyway, so it may stop partway for low memory.`);
  if (cutoutFx.length) {
    const names = cutoutFx.slice(0, 6).join(', ') + (cutoutFx.length > 6 ? ' and more' : '');
    if (cloud) out.push(`The effects that go behind or around you (${names}) are cut out on the cloud GPU with Studio's best cutout. A frame where it cannot match your picture keeps the light cutout, with rough edges there.`);
    else out.push(`The effects that go behind or around you (${names}) are cut out with Studio's light cutout, so their edges around you will be rough${why ? `: ${why}` : ''}${short || !installed || need === 0 ? '' : `. The full cutout needs about ${need != null ? need : 8.8} GB free`}${installed ? '' : (short ? ', and its model is not installed here' : '')}.`);
  }
  return out;
}

// the effects cut-out made on this computer instead of the cloud GPU, and why (effects/fx_runner.py prints it as a
// WARNING line): out is everything the render printed. Studio says it in the chat when the render ends and keeps it in
// the result (effectsCutout), as effectsSkipped and effectsUnplaced are said when it starts. null when it did not happen.
export function cutoutNote(out) {
  const m = [...String(out || '').matchAll(/^WARNING: (the effects cut-out was made on this computer.*)$/gm)].pop();
  return m ? m[1].trim().replace(/^./, c => c.toUpperCase()) + (/[.!?]$/.test(m[1].trim()) ? '' : '.') : null;
}

// the notes for a render of a job: maskNotes, naming the spoken effects of jobs/<job>/spoken-fx.json that use the cut-out (none when the job
// has no spoken effects or the files cannot be read). root: the kit's repo; the rest goes to maskNotes as it is
export function jobNotes(root, job, o) {
  let cutoutFx = [];
  try {
    const sp = JSON.parse(readFileSync(join(root, 'jobs', job, 'spoken-fx.json'), 'utf8')), cat = JSON.parse(readFileSync(join(root, 'kit', 'spoken-fx.json'), 'utf8')).effects;
    cutoutFx = (sp.effects || []).map(e => cat.find(c => c.id === e.id)).filter(c => c && (c.uses || []).includes('cut-out')).map(c => c.name);
  } catch {}
  return maskNotes({ ...o, cutoutFx });
}
