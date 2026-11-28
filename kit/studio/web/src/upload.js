import { toast } from './lib.jsx';
// Sends dropped or chosen files to the local server, one at a time.
// alone: from the Teardowns tab, where a file is broken down by itself and the open video is left as it is
export async function upload(kind, files, s, apply, { alone = false } = {}) {
  if (!s.job && kind !== 'reference') { toast('Name the reel first (top left)'); document.getElementById('job')?.focus(); return; }
  for (const f of files) {
    const r = await fetch(`/api/upload?kind=${kind}${alone ? '&alone=1' : ''}&name=${encodeURIComponent(f.name)}`, { method: 'POST', body: f });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { toast(j.error || 'upload failed'); break; }
    apply(j);
    if (j.reset && j.note) toast(j.note, true);
  }
}
