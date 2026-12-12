// /connectors: the Connectors list alone, where the chat page's Connectors goes, so it never opens on the classic layout (Will 12-11
// 20:27 PT: "connectors and all pages linked from this view need to stay here"). The same Keys drawer the classic page opens, on the
// session's state; its Close goes back to the chat page (or, shown in a frame, asks its page to close it). Showing it in a panel inside
// the chat page waits for Will's facelift plan (Titus 12-11 21:00; row 06e54aac).
import { useEffect, useState } from 'react';
import { Theme } from '@astryxdesign/core/theme';
import { aigentTheme } from './theme.js';
import { Toast } from './App.jsx';
import { Keys } from './Keys.jsx';
import { api } from './lib.jsx';

export function ConnectorsPage() {
  const [V, setV] = useState(null), apply = v => { if (v && v.state) setV(v); return v; };
  useEffect(() => { api('/api/state').then(apply).catch(() => {}); }, []);
  const close = () => { if (window.parent !== window) window.parent.postMessage({ studio: 'close-page' }, location.origin); else location.href = '/'; };
  return <Theme theme={aigentTheme} mode={document.documentElement.dataset.theme === 'light' ? 'light' : 'dark'}>
    {V && <Keys V={V} apply={apply} open setOpen={o => { if (!o) close(); }} />}
    <Toast />
  </Theme>;
}
