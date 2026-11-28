// The Teardowns tab: break down a video you like (Reference.jsx: paste a link or upload a file, then the breakdown),
// Save as a look once it is broken down (the one save), the Look library, and the Template Library below (Library.jsx,
// the same grid New video's Use a template shows). A saved look shows once, in the Look library: the Template Library
// here leaves out anything that is a saved look (POST /api/templates/from-teardown still works for older callers).
import { useEffect } from 'react';
import { Reference } from './Reference.jsx';
import { Library, useTemplates } from './Library.jsx';
import { LookLibrary, CombineLooks, SaveLook, useLooks } from './LookLibrary.jsx';

export function TemplateLibrary({ apply }) {
  const T = useTemplates();
  const go = (edit, fresh) => { location.hash = edit ? '#build=pace' : fresh ? '#step=start' : '#build=notes'; }; // a new video starts on Start, with the template shown as chosen
  return <section className="tlib" id="template-library" aria-labelledby="tlib-h">
    <header className="sh"><h2 id="tlib-h">Template Library</h2><p className="sub">Templates you saved in the builder and our starters. Use one for a new video, or open it in the builder to change it. Looks you saved are in the Look library above.</p></header>
    <Library T={{ ...T, list: T.list && T.list.filter(x => !x.look) }} mode="manage" apply={apply} onUse={go} />
  </section>;
}

export function Teardowns(ctx) {
  const looks = useLooks();
  useEffect(() => { if (ctx.V && Array.isArray(ctx.V.styleLooks)) looks.setList(ctx.V.styleLooks); }, [ctx.V && ctx.V.styleLooks]);
  return <div className="teardowns" id="s-teardowns">
    <Reference {...ctx} />
    <SaveLook s={ctx.s} looks={looks} />
    <CombineLooks s={ctx.s} looks={looks} />
    <LookLibrary looks={looks} apply={ctx.apply} go={ctx.go} />
    <TemplateLibrary apply={ctx.apply} />
  </div>;
}
