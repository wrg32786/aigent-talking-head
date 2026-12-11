// Stock footage keys for Studio (Pexels, and Pixabay as an optional extra).
// In: the process env, or the same deps.keyOf a free-library search already uses.
// Out: whether a stock key is set (never the value), a plain warning when it is not,
//      and the short setup walkthrough the agent says after install or when a search falls back.
import * as KEYS from './keys.mjs';

export const IDS = ['pexels', 'pixabay'];
export const PEXELS_GET = 'https://www.pexels.com/api/';

// a key is present if deps.keyOf says so, else if it is in the env or in jobs/.studio/keys.json. Never return the value.
export function has(id, deps = {}) {
  if (deps.keyOf) return !!deps.keyOf(id);
  return KEYS.isSet(id, deps.env || process.env);
}
export function set(deps = {}) { return IDS.filter(id => has(id, deps)); }
export function hasStock(deps = {}) { return set(deps).length > 0; }

// what the person and the agent are told when no stock key is set. Never includes a key value.
export const WARNING = 'No stock footage key is set, so Studio can only use lower-quality public-domain clips, often 720p park-service films. A free Pexels key at https://www.pexels.com/api/ lets it find sharper clips. Add the key in Studio: press Connectors at the top of the chat page, paste it on the Pexels entry, press Connect, then Test. It stays on this computer. Do not paste the key in chat.';
export const SETUP = 'A free Pexels key lets Studio find sharp stock clips. Without it, it can only use lower-quality public-domain videos, often 720p. Open https://www.pexels.com/api/, get a free key, press Connectors at the top of the Studio chat page, paste it on the Pexels entry, press Connect, then Test. Do not paste the key in this chat. Pixabay is optional, in the same Connectors list.';

export function warning(deps = {}) { return hasStock(deps) ? null : WARNING; }
export function setup(deps = {}) { return hasStock(deps) ? null : SETUP; }

// for get_broll_research and list_broll: which stock keys are set, and the warning when none are.
export function notice(deps = {}) {
  const ids = set(deps);
  return { set: ids, warning: ids.length ? null : WARNING, setup: ids.length ? null : SETUP };
}

// the setup_status / Setup check row. Ready when Pexels or Pixabay is set. Not a core item.
export function check(deps = {}) {
  const ids = set(deps), ready = ids.length > 0;
  const detail = ready ? ids.join(' and ') + ' set' : 'no Pexels or Pixabay key';
  return { id: 'stock', label: 'Pexels key (stock footage)', need: 'feature', feature: 'sharp stock B-roll (without it, only lower-quality public-domain clips)',
    status: ready ? 'ready' : 'missing', detail, fix: ready ? null : SETUP, user: ready ? false : true };
}
