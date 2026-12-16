// Seed a current draft for Studio browser tests.
// In: test API, kit root, session directory and job.
// Out: matching version settings and session key.
import { writeWhole } from '../../kit/studio/atomic-write.mjs';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
export const asCurrentDraft = async (api, ROOT, STATE, job, version = 1) => {
  const cur = await api('/api/state');
  const key = (cur.combo && cur.combo.from === 'pieces' && cur.combo.key)
    ? 'pieces:' + cur.combo.key
    : 'take:' + JSON.stringify([cur.state.footage || [], cur.state.clips || null]);
  writeFileSync(join(ROOT, 'jobs', job, `reel-v${version}.settings.json`), JSON.stringify({
    version, at: new Date().toISOString(), job, key,
    footage: JSON.stringify([cur.state.footage || [], cur.state.clips || null]),
    takes: (cur.state.footage || []).map(f => String(f).split('/').pop()),
    from: (cur.edit && cur.edit.from && cur.edit.from.text) || (cur.combo && cur.combo.from === 'pieces' ? 'your pieces' : 'the whole take'),
  }));
  if (!cur.edit || !cur.edit.drafted) {
    const st = JSON.parse(readFileSync(join(STATE, 'state.json'), 'utf8'));
    st.drafted = { key, from: (cur.combo && cur.combo.from) || 'take', at: Date.now() };
    delete st.draftStale;
    writeWhole(join(STATE, 'state.json'), JSON.stringify(st, null, 2)); // as Studio writes it: in place, a reader could catch it half there
  }
};
