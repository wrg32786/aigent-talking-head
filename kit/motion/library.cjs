// Motion scene library: ready-made scenes for kit/motion/engine.cjs, each a function of its words and times.
// Built from the "10 Claude skills that get more illegal" reel (IG DgYlA9PoIDC, 2026-12-02) and kept general: any
// list reel, tool demo or "here is what it does" explainer can use them with its own words, icons and timing.
// A template: { id, name, what, params: { name: "what it takes" }, times: { name: "what happens then" }, build(p, ctx) }
// build returns { html, css, anim, sfx }; every time in p.at is seconds from the scene's start (the engine has
// already turned word cues into seconds). {{icon:<tabler id>}} in html becomes the icon (kit/icons, MIT).
'use strict';

const THEME = {
  base: '#140b07', panel: 'rgba(44,29,22,.86)', panel2: 'rgba(255,255,255,.06)', line: 'rgba(255,255,255,.10)',
  fg: '#ffffff', muted: 'rgba(255,255,255,.55)', accent: '#e0785c', good: '#3ddc7a', bad: '#ee3a3f', warn: '#f2a35a',
  font: "'Inter Tight', 'Helvetica Neue', Arial, sans-serif", mono: "'JetBrains Mono', ui-monospace, monospace", stampFont: "'Anton', 'Oswald', sans-serif",
  meter: ['#3ddc7a', '#a6eba8', '#f1efe6', '#f2a35a', '#f06a4a', '#ee3a3f'],
  backdrop: 'warm-room',
};
// the panel's background: a dark warm room, a soft glow top left and a faint diagonal light streak (like the
// reference's blurred backdrop); or any CSS background in theme.backdrop
function backdrop(th) {
  if (th.backdrop && th.backdrop !== 'warm-room') return th.backdrop;
  return 'linear-gradient(118deg, transparent 38%, rgba(255,205,160,.07) 47%, rgba(255,205,160,.02) 53%, transparent 60%), radial-gradient(90% 70% at 18% 8%, rgba(132,82,52,.55) 0%, transparent 62%), radial-gradient(70% 60% at 92% 30%, rgba(90,52,34,.45) 0%, transparent 70%), linear-gradient(180deg, #2a1a12 0%, #1a0f0a 100%)';
}
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nl = s => esc(s).replace(/\\n|\n/g, '<br>');
const num = (v, d) => (v == null || v === '' || !Number.isFinite(+v) ? d : +v);
const arr = (v, n, step, d) => Array.isArray(v) ? v.map(x => num(x, d)) : [...Array(n)].map((_, i) => num(v, d) + i * step);
const GRUNGE = "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='200'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' seed='7'/><feColorMatrix values='0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.3 1.75'/></filter><rect width='400' height='200' filter='url(%23n)'/></svg>\")";

function baseCss(th) {
  return `
.abs{position:absolute}
.card{position:absolute;background:${th.panel};border:2px solid ${th.line};border-radius:28px;box-shadow:0 18px 50px rgba(0,0,0,.35);transition:none}
.card.bad{border-color:${th.bad};box-shadow:0 0 0 2px ${th.bad}55,0 0 40px ${th.bad}44}
.card.good{border-color:${th.good};box-shadow:0 0 0 2px ${th.good}55,0 0 40px ${th.good}44}
.tile{position:absolute;display:grid;place-items:center;background:rgba(255,255,255,.07);border:2px solid ${th.line};border-radius:26%;color:${th.accent}}
.tile svg{width:50%;height:50%;stroke-width:1.7}
.pill{position:absolute;padding:6px 18px;border-radius:999px;font:700 26px ${th.font};white-space:nowrap}
.pill.red{background:${th.bad};color:#fff}.pill.green{background:${th.good};color:#06210f}.pill.white{background:#fff;color:#111}
.pill.good{background:${th.good};color:#06210f}
.stamp{position:absolute;font:400 150px/1 ${th.stampFont};letter-spacing:8px;color:${th.bad};border:10px solid ${th.bad};border-radius:22px;padding:4px 30px 0;-webkit-mask-image:${GRUNGE};mask-image:${GRUNGE};-webkit-mask-size:cover;mask-size:cover;text-shadow:0 0 24px ${th.bad}aa;box-shadow:0 0 46px ${th.bad}77, inset 0 0 30px ${th.bad}55;white-space:nowrap}
.hdr{position:absolute;left:40px;top:84px;height:68px;display:flex;align-items:center;gap:14px;padding:0 30px 0 10px;border-radius:34px;background:rgba(32,20,14,.72);font:800 33px ${th.font};color:#fff;box-shadow:0 8px 30px rgba(0,0,0,.3)}
.hdr .dot{width:48px;height:48px;border-radius:50%;display:grid;place-items:center;font:800 30px ${th.font};color:#160c07}
.prog{position:absolute;right:46px;top:108px;display:flex;gap:10px}
.prog i{display:block;width:50px;height:15px;border-radius:8px;background:rgba(255,255,255,.14)}
.chat{position:absolute;left:40px;width:1000px;height:104px;border-radius:52px;background:rgba(58,40,32,.92);border:2px solid ${th.line};display:flex;align-items:center;gap:16px;padding:0 18px;font:500 38px ${th.font};color:#fff;box-shadow:0 14px 40px rgba(0,0,0,.35)}
.chat .cl{width:60px;height:60px;border-radius:16px;background:${th.accent};color:#fff;display:grid;place-items:center;flex:none}
.chat .cl svg{width:30px;height:30px}
.chat .tx{flex:1;white-space:nowrap;overflow:hidden}
.chat .tx.typing::after,.chat .tx:empty::after{content:'';display:inline-block;width:3px;height:36px;background:${th.accent};vertical-align:middle;margin-left:4px}
.chat .go{width:64px;height:64px;border-radius:50%;background:rgba(255,255,255,.16);display:grid;place-items:center;flex:none;color:#fff}
.chat .go svg{width:30px;height:30px;stroke-width:2.4}
.chat .go.on{background:${th.accent}}
.glow{filter:drop-shadow(0 0 18px currentColor)}
.mono{font-family:${th.mono}}
.repo{position:absolute;display:flex;align-items:center;gap:12px;font:500 30px ${th.mono};color:rgba(255,255,255,.78);background:rgba(255,255,255,.07);border-radius:30px;padding:10px 26px 10px 20px}
.repo svg{width:32px;height:32px}
`;
}
// a demo scene's header: the number dot and name top left, the progress bars top right
function header(p, th, total = 6) {
  if (!p) return '';
  const n = +p.n || 1, m = th.meter;
  return `<div class="hdr"><span class="dot" style="background:${m[(n - 1) % m.length]}">${n}</span>${esc(p.name || '')}</div>
<div class="prog">${[...Array(+p.total || total)].map((_, i) => `<i style="${i < n ? `background:${m[i % m.length]}` : ''}"></i>`).join('')}</div>`;
}
const chatBar = (y, { prompt = '', send = false, cls = '', extra = '' } = {}) => `<div class="chat ${cls}" style="top:${y}px"><span class="cl">{{icon:claude}}</span><span class="tx">${esc(prompt)}</span>${extra}<span class="go${send ? ' on' : ''}">{{icon:arrow-up}}</span></div>`;

const T = {};
function def(t) { T[t.id] = t; }

// ---------------------------------------------------------------- hook title
def({ id: 'hook-title', layout: { fit: 'center', center: 0.557 }, name: 'Hook title with icon row and stamp', what: 'A big title (like 10/10) over a word with an icon, that shrinks up while a row of icon tiles lights one by one, then a stamp slams in. For list reels: the count, the topic, and the twist word.',
  params: { big: 'the big line, e.g. "10/10" (a / is drawn in the accent colour)', sub: 'the word under it, e.g. "skills"', subIcon: 'icon id beside the word (default claude)', icons: 'icon ids for the row (2 to 8)', stamp: 'the stamp word, e.g. ILLEGAL (empty for none)', enter: 'pop (default) or none: the title is already up on the first frame' },
  times: { shrink: 'title shrinks up (default 1.4)', icons: 'first tile lights (or a list, one per tile; default shrink + 0.1, 0.16 apart)', stamp: 'stamp lands (default 2.5)' },
  build(p, { theme: th }) {
    const at = p.at || {}, icons = (p.icons || ['eraser', 'eye', 'crosshair', 'footprint', 'map-pin', 'copy']).slice(0, 8), n = icons.length;
    const shrink = num(at.shrink, 1.4), lit = arr(at.icons, n, 0.16, shrink + 0.1), stampAt = num(at.stamp, 2.5);
    const big = esc(p.big || '10/10').replace('/', `<b style="color:${th.accent}">/</b>`), gap = 28;
    // the tiles grow along the row, the last one the biggest (like a meter filling), bottom aligned
    const sizes = [...Array(n)].map((_, i) => Math.round(104 + 82 * Math.pow(n > 1 ? i / (n - 1) : 1, 1.9))), row = sizes.reduce((a, b) => a + b, 0) + (n - 1) * gap, rowH = Math.max(...sizes);
    let x0 = 0;
    const html = `<div class="ttl abs"><div class="big">${big}</div><div class="sub"><span class="si">{{icon:${p.subIcon || 'claude'}}}</span>${esc(p.sub || 'skills')}</div></div>
<div class="row abs" style="left:${Math.round((1080 - row) / 2)}px;width:${row}px;height:${rowH}px">${icons.map((ic, i) => { const l = x0; x0 += sizes[i] + gap; return `<div class="tile t${i}" style="left:${l}px;top:${rowH - sizes[i]}px;width:${sizes[i]}px;height:${sizes[i]}px;--c:${th.meter[i % th.meter.length]}">{{icon:${ic}}}</div>`; }).join('')}</div>
${p.stamp === '' ? '' : `<div class="stamp st">${esc(p.stamp || 'ILLEGAL')}</div>`}`;
    const css = `.ttl{left:0;right:0;top:60px;text-align:center}
.big{font:900 250px/1 ${th.font};letter-spacing:-8px;color:#fff;transform-origin:50% 0}.big b{font-weight:900}
.sub{display:flex;align-items:center;justify-content:center;gap:22px;font:800 86px/1 ${th.font};margin-top:18px}
.si{width:78px;height:78px;border-radius:18px;background:${th.accent};display:grid;place-items:center;color:#fff}.si svg{width:54px;height:54px}
.row{top:570px}.row .tile{color:rgba(255,255,255,.45);background:rgba(34,22,17,.9)}
.row .tile.lit{color:var(--c);border-color:var(--c);box-shadow:0 0 26px color-mix(in srgb,var(--c) 55%,transparent);background:color-mix(in srgb,var(--c) 14%,rgba(34,22,17,.9))}
.stamp.st{left:0;right:0;width:max-content;margin:0 auto;top:352px;font-size:190px;padding:10px 44px 0;background:rgba(18,6,5,.88);box-shadow:0 0 50px ${th.bad}77,inset 0 0 30px ${th.bad}33}`;
    const anim = [...(p.enter === 'none' ? [] : [{ sel: '.ttl', at: 0, fx: 'pop', sfx: false }]), { sel: '.big', at: shrink, dur: 0.35, from: { scale: 1 }, to: { scale: 0.74 }, ease: 'expo' }, { sel: '.sub', at: shrink, dur: 0.35, from: { y: 0 }, to: { y: -65 }, ease: 'expo' },
      ...icons.map((_, i) => ({ sel: `.t${i}`, at: Math.max(0, lit[i] - 0.12), fx: 'pop', sfx: false, dur: 0.25 })), ...icons.map((_, i) => ({ sel: `.t${i}`, at: lit[i], add: 'lit' }))];
    const sfx = icons.map((_, i) => ({ at: lit[i], sound: 'tick', gain: 0.35 }));
    if (p.stamp !== '') { anim.push({ sel: '.st', at: stampAt - 0.22, fx: 'stamp', rotate: -7, sfx: false }); sfx.push({ at: stampAt, sound: 'stamp', gain: 1 }); }
    return { html, css, anim, sfx };
  } });

// ---------------------------------------------------------------- number card
def({ id: 'number-card', layout: { fit: 'none' }, name: 'Numbered item card with meter', what: 'A list item opener: a huge numeral, an icon tile, the item name in two lines, a small GitHub/source line, and a stacked meter (like an ILLEGAL meter) that gains one bar per item, green to orange to red.',
  params: { n: 'the number', icon: 'icon id for the tile', name: 'item name (\\n for a line break)', repo: 'small source line, e.g. owner/repo (empty for none)', meter: 'bars lit, 0 to 6 (null for no meter)', meterLabel: 'meter label (default ILLEGAL)', total: 'bars in the meter (default 6)' },
  times: { repo: 'source line shows (default 0.45)', meter: 'the new bar fills (default 0.2)' },
  build(p, { theme: th }) {
    const at = p.at || {}, total = num(p.total, 6), lit = p.meter == null ? null : Math.max(0, Math.min(total, +p.meter)), m = th.meter;
    const bars = lit == null ? '' : `<div class="mtr abs"><div class="ml">${esc(p.meterLabel || 'ILLEGAL')}</div>${[...Array(total)].map((_, i) => { const k = total - 1 - i; return `<div class="bar${k < lit ? ' on' : ''}${k === lit - 1 ? ' new' : ''}" style="--c:${m[k % m.length]}"></div>`; }).join('')}</div>`;
    const html = `<div class="nm abs">${esc(p.n)}</div><div class="tile tl" style="left:${String(p.n).length > 1 ? 560 : 400}px;top:187px;width:254px;height:254px">{{icon:${p.icon || 'sparkles'}}}</div>
${bars}<div class="nmc abs"><div class="name" data-fit="780">${nl(p.name || '')}</div>${p.repo ? `<div class="repo rp">{{icon:brand-github}}${esc(p.repo)}</div>` : ''}</div>`;
    const css = `.nm{left:84px;top:106px;font:900 416px/1 ${th.font};letter-spacing:-12px;transform-origin:30% 60%}
.nmc{left:92px;top:532px;width:1000px;display:flex;flex-direction:column;align-items:flex-start}
.name{font:800 130px/1.06 ${th.font};letter-spacing:-2px;width:1000px}
.nmc .repo{position:relative;margin-top:20px;margin-left:2px}
.tl svg{width:46%;height:46%}
.mtr{right:88px;top:190px;width:232px;display:flex;flex-direction:column;gap:15px}
.ml{font:600 24px ${th.mono};letter-spacing:6px;color:${th.muted};margin-bottom:2px}
.bar{height:23px;border-radius:7px;background:rgba(255,255,255,.12);overflow:hidden;position:relative}
.bar::after{content:'';position:absolute;inset:0;background:var(--c);transform-origin:0 50%;transform:scaleX(var(--f,0))}
.bar.on::after{--f:1}.bar.on{box-shadow:0 0 16px color-mix(in srgb,var(--c) 60%,transparent)}`;
    const anim = [{ sel: '.nm', at: 0, fx: 'pop', sfx: false, dur: 0.28 }, { sel: '.tl', at: 0.05, fx: 'pop', dur: 0.28 }, { sel: '.name', at: 0.08, fx: 'slide-up' }];
    if (p.repo) anim.push({ sel: '.rp', at: num(at.repo, 0.45), fx: 'fade' });
    if (lit) anim.push({ sel: '.bar.new', at: num(at.meter, 0.2), dur: 0.3, from: { clip: 0 }, to: { clip: 1 }, ease: 'out' });
    return { html, css, anim, sfx: lit ? [{ at: num(at.meter, 0.2), sound: 'tick', gain: 0.5 }] : [] };
  } });

def({ id: 'big-numeral', layout: { fit: 'none' }, name: 'Big numeral alone', what: 'Just the next number, huge, top left: a beat before the item card.', params: { n: 'the number' }, times: {},
  build(p, { theme: th }) { return { html: `<div class="nm abs">${esc(p.n)}</div>`, css: `.nm{left:40px;top:40px;font:900 330px/1 ${th.font};letter-spacing:-10px}`, anim: [{ sel: '.nm', at: 0, fx: 'pop', sfx: false, dur: 0.25 }], sfx: [] }; } });

// ---------------------------------------------------------------- text highlight
def({ id: 'text-highlight', layout: { fit: 'center', center: 0.556 }, name: 'AI text with marked words, then cleaned', what: 'A chat answer (ChatGPT style) whose words get red marks and a red tag, then a repo card slides in and the answer turns green with a "removed" tag. For "it finds X in your text and fixes it" demos.',
  params: { header: '{ n, name } for the top bar', app: 'label on the card (default ChatGPT)', text: 'the answer text', marks: 'words to mark (each first match)', tag: 'red tag (default invisible watermark)', repo: '{ owner, name, badges: [..] } card (optional)', done: 'green tag at the end (default removed)' },
  times: { marks: 'first mark (default 0.8, 0.14 apart)', tag: 'red tag (default 1.6)', repo: 'repo card (default 2.6)', done: 'turns green (default 4.4)' },
  build(p, { theme: th }) {
    const at = p.at || {}, marks = (p.marks || []).map(x => String(x).toLowerCase());
    let used = new Set(), k = 0;
    const words = String(p.text || '').split(/(\s+)/).map(w => { const key = w.toLowerCase().replace(/[^a-z0-9']/g, ''); const hit = key && marks.includes(key) && !used.has(key); if (hit) used.add(key); return hit ? `<span class="mk m${k++}">${esc(w)}</span>` : esc(w); }).join('');
    const m0 = num(at.marks, 0.8), tagAt = num(at.tag, 1.6), repoAt = num(at.repo, 2.6), doneAt = num(at.done, 4.4), r = p.repo;
    const html = `${header(p.header, th)}<div class="card ans" style="left:50px;top:96px;width:976px;height:${r ? 458 : 560}px"><div class="app">✦ ${esc(p.app || 'ChatGPT')}</div><div class="txt">${words}</div></div>
<div class="pill red tg" style="right:56px;top:76px">${esc(p.tag || 'invisible watermark')}</div><div class="pill green dn" style="right:56px;top:76px">${esc(p.done || 'removed')}</div>
${r ? `<div class="card rc" style="left:42px;top:588px;width:998px;height:250px"><div class="ro">{{icon:brand-github}}${esc(r.owner ? r.owner + '/' + r.name : r.name)}</div><div class="rn">${esc(r.title || r.name)}</div><div class="bd">${(r.badges || ['CI passing', 'release v1.0', 'Stars 29k', 'Forks 2.3k']).map((b, i) => `<span class="b b${i}">${esc(b)}</span>`).join('')}</div></div>` : ''}`;
    const css = `.app{position:absolute;left:36px;top:30px;font:600 26px ${th.font};color:${th.muted}}
.txt{position:absolute;left:36px;right:70px;top:84px;font:500 41px/1.42 ${th.font};color:rgba(255,255,255,.92)}
.mk{border-radius:6px;padding:0 3px;margin:0 -3px;transition:none}.mk.on{background:${th.bad}55;color:#ffd0d0;box-shadow:inset 0 -3px 0 ${th.bad}}
.rc{background:rgba(22,16,13,.92)}.ro{position:absolute;left:30px;top:26px;display:flex;gap:10px;align-items:center;font:500 24px ${th.mono};color:${th.muted}}.ro svg{width:28px}
.rn{position:absolute;left:30px;top:76px;font:700 58px ${th.mono};color:#fff}
.bd{position:absolute;left:30px;top:178px;display:flex;gap:12px}.b{font:600 20px ${th.mono};padding:5px 12px;border-radius:6px;background:rgba(255,255,255,.1);color:#ddd}
.b0{background:#2f9e55;color:#fff}.b1{background:#e08a2c;color:#fff}`;
    const anim = [{ sel: '.ans', at: 0, fx: 'slide-up' }, { sel: '.mk', at: m0, stagger: 0.14, add: 'on' }, { sel: '.tg', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.tg', at: tagAt, fx: 'pop' }, { sel: '.ans', at: tagAt, add: 'bad' },
      { sel: '.dn', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.dn', at: doneAt, fx: 'pop' }, { sel: '.tg', at: doneAt - 0.05, fx: 'out', dur: 0.1 }, { sel: '.ans', at: doneAt, remove: 'bad' }, { sel: '.ans', at: doneAt, add: 'good' }, { sel: '.mk', at: doneAt, remove: 'on' }];
    if (r) anim.push({ sel: '.rc', at: repoAt, fx: 'slide-up', dist: 80 });
    return { html, css, anim, sfx: [{ at: repoAt, sound: 'whoosh', gain: 0.35 }, { at: doneAt, sound: 'ding', gain: 0.5 }, ...marks.map((_, i) => ({ at: m0 + i * 0.14, sound: 'tick', gain: 0.15 }))] };
  } });

// ---------------------------------------------------------------- ad labels
const adCard = (kind, th) => kind === 'orange'
  ? `<div class="ad orange"><div class="ab"><i></i>yuzu</div><div class="ah">Still tired at 3pm?</div><div class="art"><div class="sl"></div><div class="bdg">2 for 1</div></div><div class="af"><span>Sparkling citrus</span><b>Shop now</b></div></div>`
  : `<div class="ad ${kind}"><div class="ab"><i></i>brand</div><div class="ah2"></div><div class="art"><div class="can"></div></div><div class="af"><span>Shop the drop</span><b>Buy</b></div></div>`;
def({ id: 'ad-labels', layout: { fit: 'center', center: 0.523 }, name: 'Ad screenshots dropped in, then labelled', what: 'Three ad screenshots drop into a chat bar, then one ad fills the panel and labels (the hook, the offer, the CTA) point at its parts and turn green. For "drop in X and it breaks it down" demos.',
  params: { header: '{ n, name }', labels: 'three labels (default the hook, the offer, the CTA)', hero: '{ hook, offer, cta, brand, foot } words on the big ad' },
  times: { ads: 'each ad drops (default [0.4, 0.75, 1.1])', into: 'ads shrink into the chat bar (default 1.9)', hero: 'the big ad (default 2.5)', labels: 'each label (default [3.0, 3.5, 4.0])', good: 'labels turn green (default 4.5)' },
  build(p, { theme: th }) {
    const at = p.at || {}, ads = arr(at.ads, 3, 0.35, 0.4), into = num(at.into, 1.9), hero = num(at.hero, 2.5), labs = arr(at.labels, 3, 0.5, 3.0), good = num(at.good, 4.5);
    const L = p.labels || ['the hook', 'the offer', 'the CTA'], h = p.hero || {};
    const kinds = ['purple', 'orange', 'blue'];
    const html = `${header(p.header, th)}
<div class="ads abs">${kinds.map((k, i) => `<div class="adw a${i}" style="left:${120 + i * 290}px">${adCard(k, th)}</div>`).join('')}</div>
${chatBar(780, { cls: 'cb', extra: `<span class="thumbs">${kinds.map(k => `<i class="th ${k}"></i>`).join('')}</span>` })}
<div class="hero abs"><div class="ad orange big"><div class="ab"><i></i>${esc(h.brand || 'yuzu')}</div><div class="ah hk">${esc(h.hook || 'Still tired at 3pm?')}</div><div class="art"><div class="sl"></div><div class="bdg of">${esc(h.offer || '2 for 1')}</div></div><div class="af"><span>${esc(h.foot || 'Sparkling citrus')}</span><b class="ct">${esc(h.cta || 'Shop now')}</b></div></div></div>
${L.map((l, i) => `<div class="lab l${i}" style="top:${[150, 300, 530][i]}px"><span class="ring"></span><span class="pill white lp">${esc(l)}</span></div>`).join('')}`;
    const css = `.ads{inset:0}.adw{position:absolute;top:200px;width:250px;height:330px}
.ad{position:absolute;inset:0;background:#fff;border-radius:18px;overflow:hidden;box-shadow:0 18px 40px rgba(0,0,0,.4);color:#111;font-family:${th.font}}
.ab{position:absolute;left:14px;top:12px;display:flex;align-items:center;gap:8px;font:700 16px ${th.font}}.ab i{width:22px;height:22px;border-radius:50%;background:#f5b62a}
.ah{position:absolute;left:12px;right:12px;top:44px;font:800 20px ${th.font};background:#ffd9e2;border-radius:6px;padding:4px 8px}
.ah2{position:absolute;left:14px;top:46px;width:60%;height:14px;border-radius:7px;background:#ddd;box-shadow:0 22px 0 #eee}
.art{position:absolute;left:0;right:0;top:92px;bottom:56px}.orange .art{background:linear-gradient(180deg,#ffcf5a,#ff9f1a)}.purple .art{background:linear-gradient(180deg,#b06cff,#6a3df0)}.blue .art{background:linear-gradient(180deg,#3fa2ff,#1d4fd6)}
.sl{position:absolute;left:18%;top:18%;width:52%;aspect-ratio:1;border-radius:50%;border:9px solid #ff8a00;background:radial-gradient(circle,#fff2c0 0 14%,transparent 15%),repeating-conic-gradient(#ffb21f 0 38deg,#fff2c0 38deg 45deg)}
.bdg{position:absolute;right:10%;top:10%;width:74px;height:74px;border-radius:50%;background:${th.bad};color:#fff;display:grid;place-items:center;font:800 17px ${th.font};transform:rotate(10deg)}
.can{position:absolute;left:38%;top:16%;width:24%;height:68%;border-radius:14px;background:linear-gradient(90deg,#eee,#fff 40%,#ccc);box-shadow:0 0 0 4px rgba(255,255,255,.4)}
.af{position:absolute;left:0;right:0;bottom:0;height:56px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;font:600 14px ${th.font}}.af b{background:#111;color:#fff;border-radius:8px;padding:6px 10px;font-size:14px}
.thumbs{display:flex;gap:6px}.thumbs .th{width:34px;height:46px;border-radius:6px;display:block;background:#fff}.th.orange{background:linear-gradient(#fff 30%,#ff9f1a 30%)}.th.purple{background:linear-gradient(#fff 30%,#8a52ff 30%)}.th.blue{background:linear-gradient(#fff 30%,#2d7bff 30%)}
.hero{left:62px;top:96px;width:466px;height:654px}.big .ab{font-size:26px;left:20px;top:18px}.big .ab i{width:32px;height:32px}
.big .ah{top:70px;font-size:34px;left:18px;right:18px;padding:8px 12px}.big .art{top:146px;bottom:92px}.big .af{height:92px;font-size:23px;padding:0 20px}.big .af b{font-size:23px;padding:10px 18px}.big .bdg{width:120px;height:120px;font-size:29px}
.lab{position:absolute;left:652px;height:88px;display:flex;align-items:center}.lab .pill{position:relative;font-size:58px;padding:10px 42px}
.lab .ring{position:absolute;left:-14px;top:-20px;width:128px;height:128px;border-radius:50%;border:4px solid rgba(255,255,255,.9)}
.lab.good .pill{background:${th.good};color:#06210f}
.lab::before{content:'';position:absolute;right:100%;top:50%;width:132px;height:4px;background:rgba(255,255,255,.85)}.lab.good::before{background:${th.good}}`;
    const anim = [{ sel: '.cb', at: 0, fx: 'slide-up', dist: 60 }, { sel: '.thumbs', at: 0, to: { opacity: 0 }, dur: 0.01 },
      ...ads.map((t, i) => ({ sel: `.a${i}`, at: t, fx: 'drop', rotate: [-6, 4, -3][i], sfx: 'pop' })),
      { sel: '.ads', at: into, dur: 0.4, from: { scale: 1, y: 0, opacity: 1 }, to: { scale: 0.18, y: 620, opacity: 0 }, ease: 'in' },
      { sel: '.thumbs', at: into + 0.32, fx: 'pop', sfx: false }, { sel: '.cb .go', at: into + 0.4, add: 'on' },
      { sel: '.cb', at: hero - 0.1, fx: 'out' }, { sel: '.hero', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.hero', at: hero, fx: 'fly-in' },
      ...L.map((_, i) => ({ sel: `.l${i}`, at: 0, to: { opacity: 0 }, dur: 0.01 })), ...labs.map((t, i) => ({ sel: `.l${i}`, at: t, fx: 'pop' })),
      ...labs.map((t, i) => ({ sel: `.l${i} .ring`, at: t + 0.05, dur: 0.5, from: { scale: 1.6, opacity: 0 }, to: { scale: 1, opacity: 1 }, ease: 'out' })),
      ...labs.map((t, i) => ({ sel: `.l${i} .ring`, at: t + 0.7, fx: 'out', dur: 0.3 })),
      ...L.map((_, i) => ({ sel: `.l${i}`, at: good + i * 0.08, add: 'good' }))];
    return { html, css, anim, sfx: [{ at: into, sound: 'whoosh', gain: 0.4 }, { at: good, sound: 'ding', gain: 0.5 }] };
  } });

// ---------------------------------------------------------------- chat results
def({ id: 'chat-results', layout: { fit: 'center', center: 0.547 }, name: 'Prompt typed, result cards tagged', what: 'A chat bar types a prompt, rises, and result cards (Reddit posts by default) come in and each gets a green tag (ready to buy). For "tell it X and it finds Y" demos.',
  params: { header: '{ n, name }', prompt: 'what is typed', posts: '[{ sub, text, icon }] 1 to 4 result cards', tag: 'green tag on each (default ready to buy)', icon: 'icon on the cards (default brand-reddit)' },
  times: { type: 'typing starts (default 0.3)', up: 'bar rises (default 1.6)', posts: 'each card (default 2.1, 0.3 apart)', tags: 'each tag (default 3.2, 0.3 apart)' },
  build(p, { theme: th }) {
    const at = p.at || {}, posts = (p.posts || []).slice(0, 4), n = posts.length, typeAt = num(at.type, 0.3), up = num(at.up, 1.6), pa = arr(at.posts, n, 0.3, up + 0.5), ta = arr(at.tags, n, 0.3, up + 1.6);
    const html = `${header(p.header, th)}${chatBar(400, { cls: 'cb' })}
${posts.map((q, i) => `<div class="card po p${i}" style="left:59px;top:${338 + i * 185}px;width:960px;height:158px"><span class="ri">{{icon:${q.icon || p.icon || 'brand-reddit'}}}</span><div class="sb">${esc(q.sub || '')}</div><div class="pt">${esc(q.text || '')}</div><span class="pill green tg">${esc(p.tag || 'ready to buy')}</span></div>`).join('')}`;
    const css = `.cb{transform-origin:50% 50%}.ri{position:absolute;left:30px;top:38px;width:60px;height:60px;border-radius:50%;background:#ff4500;color:#fff;display:grid;place-items:center}.ri svg{width:34px;height:34px}
.sb{position:absolute;left:116px;top:30px;font:600 26px ${th.font};color:${th.muted}}.pt{position:absolute;left:116px;top:68px;right:30px;font:700 34px/1.25 ${th.font}}
.po .tg{right:22px;top:-32px;font-size:36px;padding:8px 26px}`;
    const tlen = Math.max(0.6, Math.min(1.2, String(p.prompt || '').length * 0.045));
    const anim = [{ sel: '.cb', at: 0, fx: 'fade' }, { sel: '.cb .tx', at: typeAt, text: p.prompt || '', dur: tlen }, { sel: '.cb .go', at: typeAt + tlen, add: 'on' },
      { sel: '.cb', at: up, dur: 0.4, from: { y: 0, scale: 1 }, to: { y: -213, scale: 0.774 }, ease: 'expo' },
      ...pa.map((t, i) => ({ sel: `.p${i}`, at: t, fx: 'slide-up' })), ...posts.map((_, i) => ({ sel: `.p${i} .tg`, at: 0, to: { opacity: 0 }, dur: 0.01 })),
      ...ta.map((t, i) => ({ sel: `.p${i} .tg`, at: t, fx: 'pop' })), ...ta.map((t, i) => ({ sel: `.p${i}`, at: t, add: 'good' }))];
    return { html, css, anim, sfx: [{ at: typeAt, sound: 'type', gain: 0.35, len: tlen }, { at: typeAt + tlen, sound: 'click', gain: 0.4 }] };
  } });

// ---------------------------------------------------------------- leak scan
def({ id: 'leak-scan', layout: { fit: 'center', center: 0.531 }, name: 'Leaked data found and removed', what: 'Personal data rows, a grid of sites, a red LEAKED stamp, a magnifier scanning the sites (they go red), then each gets a green tick. For privacy, security, cleanup or audit demos.',
  params: { header: '{ n, name }', rows: '[{ icon, label }] 1 to 3 rows (default home address, phone number)', sites: 'site labels for the grid (6)', stamp: 'stamp word (default LEAKED)' },
  times: { rows: 'each row (default [0.3, 1.3])', sites: 'site grid (default 2.4)', stamp: 'stamp (default 2.9)', scan: 'magnifier starts (default 3.9)', fix: 'first tick (default 5.6, 0.15 apart)' },
  build(p, { theme: th }) {
    const at = p.at || {}, rows = (p.rows || [{ icon: 'home', label: 'Home address' }, { icon: 'phone', label: 'Phone number' }]).slice(0, 3);
    const sites = (p.sites || ['•••••••.com', '•••••••.net', '••••.io', '•••••••.com', '•••••.org', '••••••••.com']).slice(0, 6);
    const ra = arr(at.rows, rows.length, 1, 0.3), sa = num(at.sites, 2.4), st = num(at.stamp, 2.9), sc = num(at.scan, 3.9), fx = num(at.fix, 5.6);
    const pos = i => ({ x: 59 + (i % 3) * 331.5, y: 506 + Math.floor(i / 3) * 180 });
    const html = `${header(p.header, th)}<div class="card pd" style="left:99px;top:186px;width:882px;height:${39 + rows.length * 112}px">${rows.map((r, i) => `<div class="rw r${i}" style="top:${30 + i * 106}px"><span class="tile" style="position:relative;width:76px;height:76px">{{icon:${r.icon}}}</span><div><b>${esc(r.label)}</b><i></i></div></div>`).join('')}</div>
${sites.map((s, i) => `<div class="card si s${i}" style="left:${pos(i).x}px;top:${pos(i).y}px;width:295px;height:148px"><span class="gl">{{icon:world}}</span><span class="sn">${esc(s)}</span><span class="ic">{{icon:home}}{{icon:phone}}</span><span class="ok">{{icon:circle-check}}</span></div>`).join('')}
<div class="stamp st" style="left:628px;top:240px;font-size:96px;letter-spacing:3px;padding:2px 22px 0;border-width:8px;background:rgba(18,6,5,.88)">${esc(p.stamp || 'LEAKED')}</div><div class="mag abs">{{icon:search}}</div>`;
    const css = `.rw{position:absolute;left:30px;right:30px;height:80px;display:flex;align-items:center;gap:26px}.rw b{display:block;font:700 40px ${th.font}}.rw i{display:block;margin-top:10px;width:262px;height:13px;border-radius:6px;background:rgba(255,255,255,.18)}
.si{border-radius:20px}.gl{position:absolute;left:20px;top:28px;width:34px;color:${th.muted}}.sn{position:absolute;left:66px;top:24px;font:600 29px ${th.mono};color:#ddd}.ic{position:absolute;left:20px;bottom:20px;display:flex;gap:10px;width:80px;color:${th.muted}}.ic svg{width:34px}
.si.bad .ic{color:${th.bad}}.ok{position:absolute;right:16px;bottom:12px;width:44px;color:${th.good};opacity:0}.si.good .ok{opacity:1}.si.good{opacity:.75}
.mag{left:0;top:0;width:110px;height:110px;color:#fff;filter:drop-shadow(0 6px 14px rgba(0,0,0,.6))}.mag svg{width:110px;height:110px;stroke-width:2.2}`;
    const path = [0, 4, 2, 5, 3, 1].map((i, k) => ({ i, t: sc + k * 0.27 }));
    const anim = [{ sel: '.pd', at: 0, fx: 'slide-up' }, ...rows.map((_, i) => ({ sel: `.r${i}`, at: ra[i], fx: 'slide-left' })),
      ...sites.map((_, i) => ({ sel: `.s${i}`, at: sa + i * 0.07, fx: 'pop', sfx: false, dur: 0.25 })),
      { sel: '.st', at: st - 0.22, fx: 'stamp', rotate: -6, sfx: false }, { sel: '.pd', at: st, add: 'bad' }, { sel: '.st', at: fx + 0.9, fx: 'out', dur: 0.2 },
      { sel: '.mag', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.mag', at: sc - 0.15, from: { opacity: 0, x: 900, y: 420 }, to: { opacity: 1, x: pos(path[0].i).x + 120, y: pos(path[0].i).y + 10 }, dur: 0.25, ease: 'out' },
      ...path.slice(1).map((q, k) => ({ sel: '.mag', at: q.t - 0.22, from: { x: pos(path[k].i).x + 120, y: pos(path[k].i).y + 10 }, to: { x: pos(q.i).x + 120, y: pos(q.i).y + 10 }, dur: 0.22, ease: 'inout' })),
      ...path.map(q => ({ sel: `.s${q.i}`, at: q.t, add: 'bad' })), { sel: '.mag', at: path[5].t + 0.3, fx: 'out' },
      ...sites.map((_, i) => ({ sel: `.s${i}`, at: fx + i * 0.1, remove: 'bad' })), ...sites.map((_, i) => ({ sel: `.s${i}`, at: fx + i * 0.1, add: 'good' })),
      { sel: '.pd', at: fx + 0.9, remove: 'bad' }];
    return { html, css, anim, sfx: [{ at: st, sound: 'stamp', gain: 1 }, ...path.map(q => ({ at: q.t, sound: 'tick', gain: 0.25 })), ...sites.map((_, i) => ({ at: fx + i * 0.1, sound: 'pop', gain: 0.3 }))] };
  } });

// ---------------------------------------------------------------- photo to map
def({ id: 'photo-to-map', layout: { fit: 'none' }, name: 'Photo in, map pin out', what: 'A photo in a tilted white frame drops above a chat bar that types a question; then a satellite map with the photo inset, a pin that drops, and a "within 3 m" label. For location, search or "find where" demos.',
  params: { header: '{ n, name }', photo: 'asset:<file> picture (a drawn street if none)', map: 'asset:<file> top-down map (a drawn map if none)', prompt: 'what is typed', repo: 'source line on the map', pin: 'label under the pin (default within 3 m)', notes: 'small map notes (up to 3)' },
  times: { type: 'typing (default 0.5)', map: 'the map (default 2.0)', pin: 'pin drops (default 2.9)', label: 'label pops (default 3.3)' },
  build(p, { theme: th }) {
    const at = p.at || {}, typeAt = num(at.type, 0.5), mapAt = num(at.map, 2.0), pinAt = num(at.pin, 2.9), labAt = num(at.label, 3.3);
    const drawnPhoto = `<div class="dp"><div class="sky"></div><div class="tree"></div><div class="walk"></div><div class="lawn"></div></div>`;
    const drawnMap = `<div class="dm">${[...Array(40)].map((_, i) => `<i style="left:${(i % 8) * 128 + 20 + (i * 37 % 30)}px;top:${Math.floor(i / 8) * 175 + 30 + (i * 53 % 40)}px;width:${70 + (i * 29 % 40)}px;height:${60 + (i * 41 % 35)}px"></i>`).join('')}${[...Array(46)].map((_, i) => `<u style="left:${(i * 197) % 1000}px;top:${(i * 131) % 840}px;width:${34 + (i * 17) % 40}px;height:${34 + (i * 17) % 40}px;${i % 5 === 0 ? 'background:radial-gradient(circle at 35% 35%,#f4b6d2,#c97aa0)' : ''}"></u>`).join('')}</div>`;
    const photo = p.photo ? `<img src="${esc(p.photo)}" alt="">` : drawnPhoto;
    const tlen = Math.max(0.6, Math.min(1.3, String(p.prompt || '').length * 0.04));
    const html = `${header(p.header, th)}<div class="ph abs">${photo}</div>${chatBar(790, { cls: 'cb' })}
<div class="mp abs">${p.map ? `<img class="mi" src="${esc(p.map)}" alt="">` : drawnMap}${p.repo ? `<div class="repo" style="right:20px;top:18px;left:auto;background:rgba(0,0,0,.55);color:#fff">{{icon:brand-github}}${esc(p.repo)}</div>` : ''}
${(p.notes || []).slice(0, 3).map((n, i) => `<div class="nt n${i}" style="left:${[0, 0, 300][i]}px;top:${[290, 690, 735][i]}px">${esc(n)}</div>`).join('')}
<div class="inset">${photo}</div><div class="pin abs">{{icon:map-pin}}</div><div class="pill white pl">${esc(p.pin || 'within 3 m')}</div></div>`;
    const css = `.ph{left:215px;top:170px;width:650px;height:500px;border:14px solid #fff;border-radius:6px;transform-origin:50% 50%;box-shadow:0 20px 50px rgba(0,0,0,.5);overflow:hidden;background:#ccc}
.ph img,.inset img,.mi{width:100%;height:100%;object-fit:cover;display:block}
.dp{position:absolute;inset:0;overflow:hidden}.dp .sky{position:absolute;inset:0 0 40% 0;background:linear-gradient(#8fc3ff,#d8ecff)}.dp .tree{position:absolute;left:18%;top:-10%;width:70%;height:75%;border-radius:50%;background:radial-gradient(circle at 30% 40%,#ffd6e8 0 20%,transparent 21%),radial-gradient(circle at 70% 35%,#ffc0dc 0 24%,transparent 25%),radial-gradient(circle at 50% 60%,#f7a8cb 0 30%,transparent 31%),radial-gradient(circle,#f2b3d0 0 60%,transparent 61%)}
.dp .lawn{position:absolute;left:0;right:0;bottom:0;height:42%;background:linear-gradient(#5aa04a,#3f7e33)}.dp .walk{position:absolute;left:35%;bottom:0;width:30%;height:42%;background:#c9c3b8;clip-path:polygon(40% 0,60% 0,100% 100%,0 100%);z-index:1}
.mp{left:38px;top:207px;width:1002px;height:760px;border-radius:30px;overflow:hidden;background:#4f5a46;box-shadow:0 20px 50px rgba(0,0,0,.5)}
.dm{position:absolute;inset:0;background:repeating-linear-gradient(90deg,transparent 0 118px,#8d8a83 118px 132px),repeating-linear-gradient(0deg,#56664a 0 160px,#8d8a83 160px 176px)}.dm u{position:absolute;border-radius:50%;background:radial-gradient(circle at 35% 35%,#5f8a46,#2f5226);box-shadow:3px 5px 0 rgba(0,0,0,.3)}.dm i{position:absolute;background:#9a8f86;border-radius:3px;box-shadow:inset 0 0 0 4px #7b726a,4px 6px 0 rgba(0,0,0,.25)}
.inset{position:absolute;left:0;bottom:0;width:290px;height:290px;border:6px solid #fff;overflow:hidden}
.pin{left:404px;top:444px;width:90px;height:90px;color:${th.bad};filter:drop-shadow(0 6px 8px rgba(0,0,0,.5))}.pin svg{width:90px;height:90px;fill:${th.bad};stroke:#fff;stroke-width:1.4}
.pl{left:231px;top:596px;font-size:60px;padding:12px 42px}.nt{position:absolute;font:600 32px ${th.font};color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.8)}`;
    const anim = [{ sel: '.ph', at: 0, fx: 'drop', rotate: -3, sfx: 'pop' }, { sel: '.cb', at: 0.15, fx: 'slide-up', dist: 50 }, { sel: '.cb .tx', at: typeAt, text: p.prompt || '', dur: tlen }, { sel: '.cb .go', at: typeAt + tlen, add: 'on' },
      { sel: '.mp', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.mp', at: mapAt, dur: 0.5, from: { opacity: 0, scale: 1.25 }, to: { opacity: 1, scale: 1 }, ease: 'expo' }, { sel: '.ph', at: mapAt, fx: 'out' }, { sel: '.cb', at: mapAt, fx: 'out' },
      { sel: '.inset', at: mapAt + 0.3, fx: 'slide-right' }, { sel: '.pin', at: pinAt, fx: 'drop', dist: 160 }, { sel: '.pl', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.pl', at: labAt, fx: 'pop' },
      ...(p.notes || []).slice(0, 3).map((_, i) => ({ sel: `.n${i}`, at: mapAt + 0.5 + i * 0.25, fx: 'fade' }))];
    return { html, css, anim, sfx: [{ at: typeAt, sound: 'type', gain: 0.35, len: tlen }, { at: mapAt, sound: 'whoosh', gain: 0.45 }, { at: pinAt + 0.2, sound: 'pop', gain: 0.6 }] };
  } });

// ---------------------------------------------------------------- app clone
const appMock = (cls, th, bars = [40, 62, 50, 78, 66, 92, 84]) => `<div class="app ${cls}"><div class="bar3"><i></i><i></i><i></i><span class="url">https://••••••••</span></div><div class="side"></div><div class="kp"><i></i><i></i><i></i></div><div class="ch">${bars.map(b => `<b style="height:${b}%"></b>`).join('')}</div></div>`;
def({ id: 'app-clone', layout: { fit: 'center', center: 0.529 }, name: 'Paid app cloned for free', what: 'A paid web app dashboard with a red $$$ tag, a command typed below, then it shrinks left, an arrow, a clone builds on the right with a green FREE tag, and a pipeline line scrolls with one step boxed. For "it builds X" or before/after demos.',
  params: { header: '{ n, name }', cmd: 'command typed (default /replica-recon)', url: 'chip after the command', price: 'red tag (default $$$)', free: 'green tag (default FREE)', steps: 'pipeline steps', hl: 'step to box', repo: 'source line over the pipeline' },
  times: { type: 'typing (default 0.3)', price: '$$$ tag (default 1.0)', split: 'app shrinks left, pipeline shows (default 2.5)', clone: 'clone builds (default 3.0)', hl: 'step boxed (default 3.4)', free: 'FREE tag (default 3.9)' },
  build(p, { theme: th }) {
    const at = p.at || {}, typeAt = num(at.type, 0.3), price = num(at.price, 1.0), split = num(at.split, 2.5), clone = num(at.clone, 3.0), hl = num(at.hl, 3.4), free = num(at.free, 3.9);
    const steps = p.steps || ['recon', 'architect', 'design', 'build', 'backend', 'test'], H = p.hl || 'build';
    const tlen = Math.max(0.5, Math.min(1.0, String(p.cmd || '/replica-recon').length * 0.05));
    const html = `${header(p.header, th)}<div class="orig abs">${appMock('o', th)}<span class="pill red pr">${esc(p.price || '$$$')}</span></div>
<div class="arw abs">→</div><div class="cln abs">${appMock('c', th, [30, 50, 44, 70, 58, 86, 76])}<span class="pill green fr">${esc(p.free || 'FREE')}</span></div>
${chatBar(780, { cls: 'cb', extra: `<span class="chip">${esc(p.url || 'https://••••••')}</span>` })}
<div class="card pp" style="left:38px;top:608px;width:1000px;height:187px">${p.repo ? `<div class="ro">{{icon:brand-github}}${esc(p.repo)}</div>` : ''}<div class="pl"><div class="pls">${steps.map(s => `<span class="${s === H ? 'h' : ''}">${esc(s)}</span>`).join('<em>-&gt;</em>')}</div></div></div>`;
    const css = `.orig{left:190px;top:130px;width:700px;height:395px;transform-origin:0 0}.cln{left:574px;top:249px;width:466px;height:263px}
.app{position:absolute;inset:0;background:#f6f1ea;border-radius:20px;overflow:hidden;box-shadow:0 20px 50px rgba(0,0,0,.45)}
.bar3{position:absolute;left:0;right:0;top:0;height:13%;display:flex;align-items:center;gap:8px;padding:0 3%;background:#ece5dc}.bar3 i{width:14px;height:14px;border-radius:50%;background:#e66}.bar3 i:nth-child(2){background:#eb5}.bar3 i:nth-child(3){background:#5c6}
.url{margin-left:4%;background:#fff;border-radius:8px;padding:2px 14px;font:500 15px ${th.mono};color:#777}
.side{position:absolute;left:3%;top:19%;width:17%;bottom:6%;border-radius:10px;background:repeating-linear-gradient(#e3dcd2 0 18px,transparent 18px 34px)}.side::before{content:'';position:absolute;left:0;top:0;width:40%;height:18px;border-radius:6px;background:#7b5cff}
.kp{position:absolute;left:24%;right:4%;top:19%;height:18%;display:flex;gap:4%}.kp i{flex:1;border-radius:10px;background:#fff;box-shadow:inset 0 -10px 0 #eee}
.ch{position:absolute;left:24%;right:4%;top:42%;bottom:7%;display:flex;align-items:flex-end;gap:3.5%;padding:3%;background:#fff;border-radius:12px}.ch b{flex:1;border-radius:6px 6px 0 0;background:#7b5cff}
.c .ch b{background:${th.good}}.c .side::before{background:${th.good}}
.pr{right:-4px;top:-34px;font-size:50px;padding:8px 26px}.fr{right:-6px;top:-48px;font-size:62px;padding:10px 34px;transform:rotate(-7deg)}
.arw{left:508px;top:322px;font:800 70px ${th.font};color:#fff}
.chip{font:500 24px ${th.mono};background:rgba(255,255,255,.12);border-radius:10px;padding:4px 12px;color:#ddd}
.ro{position:absolute;left:28px;top:20px;display:flex;gap:12px;align-items:center;font:500 31px ${th.mono};color:rgba(255,255,255,.8)}.ro svg{width:33px}
.pl{position:absolute;left:28px;right:28px;top:94px;height:64px;overflow:hidden}.pls{position:absolute;left:0;top:0;white-space:nowrap;font:500 36px/64px ${th.mono};color:#eee}
.pls em{font-style:normal;color:${th.muted};margin:0 14px}.pls span.h{border:3px solid transparent;border-radius:10px;padding:2px 10px}.pls span.h.on{border-color:${th.good};color:${th.good};background:${th.good}22}`;
    const anim = [{ sel: '.orig', at: 0, fx: 'fly-in' }, { sel: '.cb', at: 0.1, fx: 'slide-up', dist: 50 }, { sel: '.chip', at: 0, to: { opacity: 0 }, dur: 0.01 },
      { sel: '.cb .tx', at: typeAt, text: p.cmd || '/replica-recon', dur: tlen }, { sel: '.chip', at: typeAt + tlen + 0.1, fx: 'pop', sfx: false }, { sel: '.cb .go', at: split - 0.3, add: 'on' },
      { sel: '.o .ch b', at: 0.2, stagger: 0.05, dur: 0.35, from: { sy: 0 }, to: { sy: 1 }, ease: 'out' },
      { sel: '.pr', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.pr', at: price, fx: 'pop' },
      { sel: '.orig', at: split, dur: 0.45, from: { scale: 1, x: 0, y: 0 }, to: { scale: 0.666, x: -152, y: 119 }, ease: 'expo' }, { sel: '.cb', at: split - 0.05, fx: 'out' }, { sel: '.pp', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.pp', at: split + 0.1, fx: 'slide-up' },
      { sel: '.pls', at: split + 0.1, dur: Math.max(1, free + 0.6 - split), from: { x: 120 }, to: { x: -200 }, ease: 'inout' },
      { sel: '.arw', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.arw', at: clone - 0.2, fx: 'slide-right', dist: 30 }, { sel: '.cln', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.cln', at: clone, fx: 'fade', dur: 0.2 },
      { sel: '.c .ch b', at: clone + 0.15, stagger: 0.07, dur: 0.3, from: { sy: 0 }, to: { sy: 1 }, ease: 'out' }, { sel: '.pls span.h', at: hl, add: 'on' },
      { sel: '.fr', at: 0, to: { opacity: 0 }, dur: 0.01 }, { sel: '.fr', at: free, fx: 'pop' }, { sel: '.cln .app', at: free, add: 'glowg' }];
    return { html, css: css + `.glowg{box-shadow:0 0 0 4px ${th.good},0 0 50px ${th.good}66!important}`, anim, sfx: [{ at: typeAt, sound: 'type', gain: 0.3, len: tlen }, { at: price, sound: 'cash', gain: 0.5 }, { at: split, sound: 'whoosh', gain: 0.4 }, { at: hl, sound: 'tick', gain: 0.4 }] };
  } });

// ---------------------------------------------------------------- end grid + comment word
def({ id: 'end-grid-cta', layout: { fit: 'center', center: 0.526 }, name: 'Recap grid, then comment-this-word tiles', what: 'The list items fill a grid one by one and each gets a green tick; then "comment" over letter tiles of the keyword that flip white to red, and a round send button. The call to action of a list reel.',
  params: { items: '[{ name, icon }] 2 to 9 items (numbered in order)', word: 'the comment keyword (default ILLEGAL)', label: 'line over the tiles (default comment)' },
  times: { items: 'first item (default 0.1, 0.22 apart)', letters: 'letter tiles show (default 1.9)', flip: 'first letter flips red (default 2.1, 0.08 apart)', ticks: 'first tick (default 2.6, 0.08 apart)', send: 'send button (default 2.9)' },
  build(p, { theme: th }) {
    const at = p.at || {}, items = (p.items || []).slice(0, 9), n = items.length, word = String(p.word || 'ILLEGAL').toUpperCase().slice(0, 10).split('');
    const ia = arr(at.items, n, 0.22, 0.1), la = num(at.letters, 1.9), fa = arr(at.flip, word.length, 0.08, la + 0.2), ka = arr(at.ticks, n, 0.08, la + 0.7), send = num(at.send, la + 1.0);
    const cols = 3, tw = 310, th2 = 158, lw = Math.min(116, Math.floor((962 - (word.length - 1) * 24) / word.length)), lh = Math.round(lw * 0.97);
    const rows = Math.ceil(n / cols), gy = 40 + rows * (th2 + 24) - 24, m = th.meter;
    const html = items.map((it, i) => `<div class="card gi g${i}" style="left:${48 + (i % cols) * (tw + 28)}px;top:${40 + Math.floor(i / cols) * (th2 + 24)}px;width:${tw}px;height:${th2}px"><span class="gn" style="background:${m[i % m.length]}">${i + 1}</span><span class="gic">{{icon:${it.icon || 'sparkles'}}}</span><span class="ok">{{icon:circle-check}}</span><div class="gt">${nl(it.name || '')}</div></div>`).join('') +
      `<div class="lbl abs" style="top:${gy + 56}px">${esc(p.label || 'comment')}</div><div class="lts abs" style="top:${gy + 137}px">${word.map((c, i) => `<span class="lt l${i}" style="width:${lw}px;height:${lh}px;font-size:${Math.round(lw * 0.5)}px">${esc(c)}</span>`).join('')}</div>
<div class="snd abs" style="top:${gy + 296}px">{{icon:arrow-up}}</div>`;
    const css = `.gi{border-radius:22px}.gn{position:absolute;left:20px;top:18px;width:50px;height:50px;border-radius:50%;display:grid;place-items:center;font:800 30px ${th.font};color:#160c07}
.gic{position:absolute;right:20px;top:20px;width:44px;color:rgba(255,255,255,.75)}.ok{position:absolute;right:14px;top:12px;width:46px;color:${th.good};opacity:0}
.gi.good{border-color:${th.good};box-shadow:0 0 22px ${th.good}44}.gi.good .ok{opacity:1}.gi.good .gic{opacity:0}
.gt{position:absolute;left:22px;bottom:16px;font:700 32px/1.1 ${th.font}}
.lbl{left:0;right:0;text-align:center;font:700 50px ${th.font};color:rgba(255,255,255,.9)}
.lts{left:0;right:0;display:flex;justify-content:center;gap:14px}.lt{display:grid;place-items:center;border-radius:18px;background:#f4f1ec;color:#1c1410;font-weight:900;font-family:${th.font};box-shadow:0 8px 0 rgba(0,0,0,.25)}
.lt.red{background:${th.bad};color:#fff;box-shadow:0 8px 0 #9e1f23,0 0 30px ${th.bad}66}
.snd{left:481px;width:118px;height:118px;border-radius:50%;background:${th.accent};display:grid;place-items:center;color:#fff;box-shadow:0 0 0 10px ${th.accent}33}.snd svg{width:60px;height:60px;stroke-width:2.6}`;
    const anim = [...ia.map((t, i) => ({ sel: `.g${i}`, at: t, fx: 'pop', dur: 0.26 })), { sel: '.lbl', at: la, fx: 'slide-up' },
      ...word.map((_, i) => ({ sel: `.l${i}`, at: la + i * 0.04, fx: 'pop', sfx: false, dur: 0.22 })),
      ...fa.map((t, i) => ({ sel: `.l${i}`, at: t, fx: 'flip', dur: 0.18 })), ...fa.map((t, i) => ({ sel: `.l${i}`, at: t + 0.09, add: 'red' })),
      ...ka.map((t, i) => ({ sel: `.g${i}`, at: t, add: 'good' })), { sel: '.snd', at: send, fx: 'pop' }, { sel: '.snd', at: send + 0.5, fx: 'pulse', dur: 0.5 }];
    return { html, css, anim, sfx: ka.map((t, i) => ({ at: t, sound: 'tick', gain: 0.25 })) };
  } });

// ---------------------------------------------------------------- generic: kinetic words and a stamp
def({ id: 'kinetic-words', layout: { fit: 'none' }, name: 'Big words, one after another', what: 'Key words popping in big and centred, each on its word cue; one can be the accent colour. For hooks and punchlines.',
  params: { words: 'the words (1 to 6)', accent: 'index of the word in the accent colour', size: 'font size px (default 150)', font: 'heavy (Inter Tight) or condensed (Anton)' },
  times: { words: 'each word (default 0.0, 0.35 apart)' },
  build(p, { theme: th }) {
    const at = p.at || {}, w = (p.words || []).slice(0, 6), a = arr(at.words, w.length, 0.35, 0), size = num(p.size, 150), f = p.font === 'condensed' ? th.stampFont : th.font;
    const html = `<div class="kw abs">${w.map((x, i) => `<span class="k k${i}"${i === +p.accent ? ` style="color:${th.accent}"` : ''}>${esc(x)}</span>`).join(' ')}</div>`;
    return { html, css: `.kw{left:40px;right:40px;top:0;bottom:0;display:flex;flex-wrap:wrap;align-content:center;justify-content:center;gap:0 28px;text-align:center;font:900 ${size}px/1.05 ${f};text-transform:uppercase}.k{display:inline-block}`,
      anim: a.map((t, i) => ({ sel: `.k${i}`, at: t, fx: 'pop', dur: 0.25 })), sfx: [] };
  } });
def({ id: 'stamp', layout: { fit: 'none' }, name: 'Stamp word', what: 'One word stamped in at an angle with a hit (ILLEGAL, LEAKED, SOLD, FAKE).', params: { word: 'the word', color: 'colour (default the theme red)', x: 'centre x px', y: 'centre y px', rotate: 'degrees (default -8)' }, times: { stamp: 'lands (default 0.2)' },
  build(p, { theme: th }) {
    const at = num((p.at || {}).stamp, 0.2), c = p.color || th.bad;
    return { html: `<div class="wrap abs" style="left:${num(p.x, 540)}px;top:${num(p.y, 480)}px"><div class="stamp st" style="position:relative;flex:none;color:${c};border-color:${c}">${esc(p.word || 'ILLEGAL')}</div></div>`, css: '.wrap{width:0;height:0;display:flex;align-items:center;justify-content:center}',
      anim: [{ sel: '.st', at: Math.max(0, at - 0.22), fx: 'stamp', rotate: num(p.rotate, -8), sfx: false }], sfx: [{ at, sound: 'stamp', gain: 1 }] };
  } });

// ---------------------------------------------------------------- a matched mascot (match_mascot), in any scene
// m: { src: "asset:<file>.svg", path: [[x, y], ...] where its feet land (px in the scene), w, move: hop | bounce | idle,
// at: seconds it comes in, or one per stop, face: "happy" for ^ ^ eyes }. It breathes and blinks when it stands still.
const MOVES = ['hop', 'bounce', 'idle'];
function mascot(m, i, { seconds }) {
  const k = `mc${i}`, w = num(m.w, 220), move = m.move || 'hop', path = move === 'hop' ? m.path || [[540, 600]] : (m.path || [[540, 600]]).slice(0, 1), at = arr(m.at, path.length, 0.55, 0);
  const svg = /\.svg$/i.test(m.src), face = (id, on) => (svg ? `<img class="f ${id}${on ? ' on' : ''}" src="${esc(m.src)}#${id}" alt="">` : '');
  const html = `<div class="mc ${k}"><div class="mb"><img src="${esc(m.src)}" alt="">${face('blink')}${face('happy', m.face === 'happy')}</div></div>`;
  const css = `.${k}{position:absolute;left:0;top:0;width:0;height:0;z-index:5}.${k} .mb{position:absolute;left:${-w / 2}px;bottom:0;width:${w}px;transform-origin:50% 100%;filter:drop-shadow(0 0 ${Math.round(w / 12)}px rgba(255,140,90,.35))}
.${k} img{display:block;width:100%}.${k} .f{position:absolute;left:0;top:0;opacity:0}.${k} .f.on{opacity:1}`;
  const o = `.${k}`, b = `.${k} .mb`, anim = [{ sel: o, at: at[0], dur: 0.06, from: { opacity: 0 }, to: { opacity: 1 } }], sfx = [];
  // one jump that lands at t: up and over, then a squash on the landing
  const jump = (t, up, d = 0.36) => {
    anim.push({ sel: b, at: t - d, dur: d / 2, from: { y: 0, sx: 1, sy: 1 }, to: { y: -up, sx: 0.96, sy: 1.08 }, ease: 'out' }, { sel: b, at: t - d / 2, dur: d / 2, from: { y: -up }, to: { y: 0 }, ease: 'in' },
      { sel: b, at: t, dur: 0.07, from: { sx: 1.04, sy: 0.96 }, to: { sx: 1.1, sy: 0.84 }, ease: 'out' }, { sel: b, at: t + 0.07, dur: 0.14, from: { sx: 1.1, sy: 0.84 }, to: { sx: 1, sy: 1 }, ease: 'back' });
    sfx.push({ at: t, sound: 'pop', gain: 0.35 });
  };
  let still = at[0];
  anim.push({ sel: o, at: 0, dur: 0.01, from: { x: path[0][0], y: path[0][1] }, to: { x: path[0][0], y: path[0][1] } });
  if (move === 'hop') {
    anim.push({ sel: b, at: at[0], dur: 0.22, from: { y: -w * 0.9 }, to: { y: 0 }, ease: 'in' }); // drops onto the first stop
    path.slice(1).forEach(([x, y], n) => {
      const t = Math.max(at[n + 1], at[n] + 0.5), [x0, y0] = path[n]; at[n + 1] = t;
      anim.push({ sel: o, at: t - 0.36, dur: 0.36, from: { x: x0, y: y0 }, to: { x, y }, ease: 'linear' }); jump(t, w * 0.8);
    });
    still = at[path.length - 1] + 0.3;
  } else if (move === 'bounce') for (let t = at[0] + 0.4; t < seconds - 0.1; t += 0.62) { jump(t, w * 0.35); still = seconds; }
  for (let t = still; t < seconds; t += 1.5) anim.push({ sel: b, at: t, dur: 0.75, from: { sy: 1 }, to: { sy: 1.035 }, ease: 'inout' }, { sel: b, at: t + 0.75, dur: 0.75, from: { sy: 1.035 }, to: { sy: 1 }, ease: 'inout' });
  if (svg) for (let t = at[0] + 0.9; t < seconds; t += 2.1) anim.push({ sel: `${o} .blink`, at: t, add: 'on' }, { sel: `${o} .blink`, at: t + 0.12, remove: 'on' });
  return { html, css, anim: anim.map(a => ({ ...a, at: Math.max(0, +a.at.toFixed(3)) })), sfx };
}

def({ id: 'mascot-hop', layout: { fit: 'none' }, name: 'Mascot hops across cards', what: 'A matched mascot (match_mascot) hops from card to card and each card lights up as it lands, then it stands there breathing and blinking. For "here are the three ..." openers with a character.',
  params: { mascot: 'the mascot svg from match_mascot (a path, or asset:<file>.svg)', cards: '[{ label, icon, logo, tone }] 2 to 4 cards; logo is a fetched logo (path or asset:<file>) and tone the one fetch_logo gave, icon an icon id', face: 'happy (default, ^ ^ eyes) or open', size: 'mascot width px (default 200)' },
  times: { land: 'lands on the first card (or a list, one per card; default 0.1, 0.55 apart)' },
  build(p, { theme: th, w: W, h: H, seconds }) {
    const at = p.at || {}, cards = (p.cards || [{}, {}, {}]).slice(0, 4), n = cards.length, cw = Math.min(250, (W - 120) / n - 40), gap = (W - 120 - n * cw) / (n + 1), top = H / 2 - 30, x = i => 60 + gap + i * (cw + gap);
    const land = arr(at.land, n, 0.55, 0.1);
    const m = mascot({ src: p.mascot, w: num(p.size, 200), face: p.face === 'open' ? null : 'happy', at: land, path: cards.map((_, i) => [x(i) + cw / 2, top]) }, 0, { seconds });
    const html = `<div class="deck abs"></div>${cards.map((c, i) => `<div class="cd c${i}" style="left:${x(i)}px"><span class="ci${c.tone === 'dark' ? ' lt' : ''}">${c.logo ? `<img src="${esc(c.logo)}" alt="">` : `{{icon:${c.icon || 'sparkles'}}}`}</span><b data-fit="${Math.round(cw - 24)}">${esc(c.label || '')}</b></div>`).join('')}${cards.map((_, i) => `<i class="rg r${i}" style="left:${x(i) + cw / 2 - 110}px"></i>`).join('')}${m.html}`;
    const css = `.deck{left:60px;right:60px;top:${top - 260}px;height:${cw * 1.35 + 320}px;border-radius:44px;border:2px solid ${th.line};background:rgba(255,255,255,.06)}
.cd{position:absolute;top:${top}px;width:${cw}px;height:${cw * 1.35}px;border-radius:34px;border:2px solid ${th.line};background:linear-gradient(180deg,#252b3a,#10141f);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:26px;font:800 34px ${th.font};white-space:nowrap}
.ci{width:52%;height:46%;display:grid;place-items:center;opacity:.45}.ci img{width:100%;height:100%;object-fit:contain}.ci svg{width:80%;height:80%}
.ci.lt{background:#f1f5f9;border-radius:26px;padding:14px}
.cd.lit{border-color:${th.accent};box-shadow:0 0 44px ${th.accent}55}.cd.lit .ci{opacity:1}
.rg{position:absolute;top:${top - 110}px;width:220px;height:220px;border-radius:50%;border:4px solid ${th.accent};opacity:0}` + m.css;
    const on = land.map((t, i) => (i ? m.anim.find(a => a.sel === '.mc0' && a.to.x === x(i) + cw / 2).at + 0.36 : t + 0.22));
    const anim = [...m.anim, ...on.flatMap((t, i) => [{ sel: `.c${i}`, at: t, add: 'lit' }, { sel: `.c${i}`, at: t, dur: 0.08, from: { y: 0 }, to: { y: 10 } }, { sel: `.c${i}`, at: t + 0.08, dur: 0.2, from: { y: 10 }, to: { y: 0 }, ease: 'back' }, { sel: `.r${i}`, at: t, dur: 0.5, from: { scale: 0.4, opacity: 0.9 }, to: { scale: 1.5, opacity: 0 } }])];
    return { html, css, anim: [...anim, ...cards.map((_, i) => ({ sel: `.r${i}`, at: 0, dur: 0.001, from: { opacity: 0 }, to: { opacity: 0 } }))], sfx: m.sfx };
  } });

// ---------------------------------------------------------------- logo reveal
def({ id: 'logo-reveal', layout: { fit: 'none' }, name: 'Logo reveal', what: 'A real logo (fetch_logo) scales in with a little overshoot over a soft dark backdrop, with a glow, a ring and sparkles, and its name under it. For the moment a product is named.',
  params: { logo: 'the logo from fetch_logo (its svg or png path, or asset:<file>); without one a tile with the first letter is drawn as a stand-in', name: 'text under it (empty for none)', tone: 'the tone fetch_logo gave: a dark logo gets a light backdrop', glow: 'glow colour (default the theme accent)', size: 'logo size px (default 400)', sparks: 'false for no sparkles', tagline: 'a small spaced-out line under the name, typed in', nameSize: 'name size as a share of the logo (default 0.32)', gap: 'space between logo and name, same share (default 0.11)' },
  times: { logo: 'logo lands (default 0.1)', name: 'name comes in (default logo + 0.3)', tagline: 'tagline types (default name + 0.25)' },
  build(p, { theme: th, w: W, h: H, seconds }) {
    const at = p.at || {}, t0 = num(at.logo, 0.1), t1 = num(at.name, t0 + 0.3), light = p.tone === 'dark', g = /^#[0-9a-f]{3,8}$/i.test(p.glow || '') ? p.glow : th.accent, S = num(p.size, 400);
    const sparks = [...Array(p.sparks === false ? 0 : 22)].map((_, i) => { const a = i * 2.39996, r = S * (0.55 + ((i * 37) % 23) / 40); return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.85, s: 5 + (i * 7) % 9, t: t0 + 0.12 + (i % 7) * 0.05 }; });
    const ns = num(p.nameSize, 0.32), tl = String(p.tagline || '');
    const html = `<div class="bk abs" data-fixed></div><div class="lr abs"><div class="lw"><i class="hl"></i><i class="rg"></i>${sparks.map((q, i) => `<i class="sp s${i}" style="width:${q.s}px;height:${q.s}px"></i>`).join('')}<div class="lg">${p.logo ? `<img src="${esc(p.logo)}" alt="">` : `<span class="mono1">${esc(String(p.name || '?').slice(0, 1))}</span>`}</div></div>${p.name ? `<div class="nm"><span data-fit="${Math.round(W * 0.86)}">${esc(p.name)}</span></div>` : ''}${tl ? `<div class="tg">${esc(tl)}</div>` : ''}</div>`;
    const css = `.bk{inset:-60px;filter:blur(30px);background:${light ? `radial-gradient(60% 45% at 50% 42%,color-mix(in srgb,${g} 26%,#fff),transparent 75%),linear-gradient(160deg,#f5f8fb,#dfe6ee)` : `radial-gradient(55% 42% at 50% 42%,color-mix(in srgb,${g} 38%,transparent),transparent 75%),radial-gradient(50% 40% at 85% 90%,color-mix(in srgb,${g} 16%,transparent),transparent),linear-gradient(160deg,#0c131c,#04070b)`}}
.lr{inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(S * num(p.gap, 0.11))}px}
.lw{position:relative;width:${S}px;height:${S}px}.lg{position:absolute;inset:0;display:grid;place-items:center;filter:drop-shadow(0 0 ${Math.round(S / 14)}px color-mix(in srgb,${g} ${light ? 30 : 60}%,transparent))}
.lg img{height:${S}px;width:auto;max-width:${S}px;object-fit:contain}.mono1{width:78%;height:78%;border-radius:24%;background:${g};color:#fff;display:grid;place-items:center;font:900 ${Math.round(S * 0.5)}px ${th.font}}
.hl{position:absolute;inset:-35%;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,${g} 45%,transparent),transparent 66%)}
.rg{position:absolute;inset:-12%;border-radius:50%;border:3px solid ${g}}
.sp{position:absolute;left:50%;top:50%;border-radius:50%;background:${light ? g : '#fff'};box-shadow:0 0 12px 2px ${g}}
.tg{height:1.2em;margin-top:-${Math.round(S * num(p.gap, 0.11) * 0.5)}px;font:700 ${Math.round(S * ns * 0.17)}px/1.2 ${th.mono};letter-spacing:.32em;white-space:pre;color:${g}}
.nm{font:800 ${Math.round(S * ns)}px/1 ${th.font};letter-spacing:-2px;white-space:nowrap;color:${light ? '#0d1620' : '#fff'}}`;
    const anim = [{ sel: '.lr', at: 0, dur: Math.max(0.5, seconds), from: { scale: 1 }, to: { scale: 1.05 }, ease: 'linear' },
      { sel: '.lg', at: t0, dur: 0.5, from: { scale: 0.3 }, to: { scale: 1 }, ease: 'back' }, { sel: '.lw', at: t0, dur: 0.12, from: { opacity: 0 }, to: { opacity: 1 } },
      { sel: '.hl', at: t0, dur: 0.7, from: { scale: 0.4, opacity: 0 }, to: { scale: 1, opacity: 1 } }, { sel: '.rg', at: t0 + 0.1, dur: 0.8, from: { scale: 0.5, opacity: 0.9 }, to: { scale: 1.7, opacity: 0 }, ease: 'out' },
      ...sparks.flatMap((q, i) => [{ sel: `.s${i}`, at: q.t, dur: 0.6, from: { x: q.x * 0.45, y: q.y * 0.45, scale: 0, opacity: 0 }, to: { x: q.x, y: q.y, scale: 1, opacity: 1 }, ease: 'out' }, { sel: `.s${i}`, at: q.t + 0.65, dur: 0.6, from: { opacity: 1 }, to: { opacity: 0.12 } }]),
      ...(p.name ? [{ sel: '.nm', at: t1, fx: 'slide-up' }] : []), ...(tl ? [{ sel: '.tg', at: num(at.tagline, t1 + 0.25), text: tl, dur: Math.min(0.9, 0.05 * tl.length) }] : [])];
    return { html, css, anim, sfx: [{ at: t0, sound: 'whoosh', gain: 0.4 }, { at: t0 + 0.3, sound: 'ding', gain: 0.35 }] };
  } });

// ---------------------------------------------------------------- a thin ring behind any scene
// g: { x, y, r: shares of the 9:16 frame (r of its width), color, w: line px, glow, at: seconds it comes in, grow: how much it opens }
function ring(g, i, { seconds, theme: th, w: W }) {
  const c = /^#[0-9a-f]{3,8}$/i.test(g.color || '') ? g.color : th.accent, d = g.r * W * 2, at = num(g.at, 0), grow = num(g.grow, 0.12), k = `ring${i}`;
  return { html: `<i class="${k}" data-fixed></i>`,
    css: `.${k}{position:absolute;left:${(g.x * W - d / 2).toFixed(1)}px;top:${(g.y * W * 16 / 9 - d / 2).toFixed(1)}px;width:${d.toFixed(1)}px;height:${d.toFixed(1)}px;border-radius:50%;border:${num(g.w, 3)}px solid ${c};${g.glow ? `box-shadow:0 0 ${Math.round(d / 12)}px ${c}66,inset 0 0 ${Math.round(d / 9)}px ${c}33` : ''}}`,
    anim: [{ sel: '.' + k, at, dur: 0.3, from: { opacity: 0 }, to: { opacity: num(g.opacity, 0.7) } }, { sel: '.' + k, at, dur: Math.max(0.4, seconds - at), from: { scale: 1 - grow }, to: { scale: 1 }, ease: 'out' }] };
}

// a place on the frame: [x, y, w, h] as shares of the 9:16 frame (a teardown's boxes) to px in the scene
const place = (b, d, W) => { const q = Array.isArray(b) && b.length === 4 && b.every(v => Number.isFinite(+v)) ? b : d, F = W * 16 / 9; return { x: Math.round(q[0] * W), y: Math.round(q[1] * F), w: Math.round(q[2] * W), h: Math.round(q[3] * F) }; };
const lights = d => `<i style="background:#ff5f57;width:${d}px;height:${d}px"></i><i style="background:#febc2e;width:${d}px;height:${d}px"></i><i style="background:#28c840;width:${d}px;height:${d}px"></i>`;

// ---------------------------------------------------------------- terminal
def({ id: 'terminal', layout: { fit: 'none' }, name: 'Terminal or code window', what: 'A terminal with exact lines (never wrapped) at the place and type size you give: copy them from the reference\'s onScreen text. Lines can be drawn as grey bars, and a scan line can run down it that turns the noisy lines into bars. For command output, tests, logs and code.',
  params: { lines: 'each line as a string, or { t, tone: ok | bad | dim | hi | #rrggbb, noise: true (turns into a bar when the scan passes), bar: 0 to 1 (a grey bar that wide, no text) }', title: 'title bar text', chrome: 'lights (default: three dots and a centred title), plain (title on the left, badge on the right) or none', badge: 'text on the right of a plain bar, e.g. 11 lines', box: '[x, y, width, height] as shares of the frame, from the teardown (default [0.08, 0.15, 0.85, 0.5])', size: 'type size in px on the 1080 wide frame (default: as large as the lines fit)', bg: 'window colour (default #141411)', glow: 'glow colour round it', logo: 'a logo that rides on the scan line (fetch_logo)' },
  times: { lines: 'first line (default 0.05, 0.02 apart)', scan: 'the scan starts (none without it)', done: 'the scan reaches the bottom (default scan + 1)' },
  build(p, { theme: th, w: W }) {
    const at = p.at || {}, B = place(p.box, [0.08, 0.15, 0.85, 0.5], W), L = (p.lines || []).map(l => (typeof l === 'string' ? { t: l } : l || {})), n = Math.max(1, L.length), chrome = ['plain', 'none'].includes(p.chrome) ? p.chrome : 'lights';
    const bar = chrome === 'none' ? 0 : Math.round(W * 0.056), padX = Math.round(W * 0.033), padY = Math.round(W * 0.024), long = Math.max(1, ...L.map(l => [...String(l.t || '')].length)), room = B.h - bar - 2 * padY;
    // JetBrains Mono is 0.6 em wide: the size that keeps the longest line on one line and every line inside
    const fs = num(p.size, Math.min(34, (B.w - 2 * padX) / (long * 0.6), room / (n * 1.3))), lh = Math.min(fs * 1.75, room / n), t0 = num(at.lines, 0.05), scan = at.scan == null ? null : num(at.scan, 0.5), done = num(at.done, (scan || 0) + 1);
    const tone = { ok: '#34d399', bad: '#f0616d', dim: '#8b8b84', hi: '#ffffff' }, col = t => tone[t] || (/^#[0-9a-f]{3,8}$/i.test(t || '') ? t : '#d6d6cf');
    const html = `<div class="tw">${chrome === 'none' ? '' : `<div class="tb ${chrome}">${chrome === 'lights' ? `<span class="tl">${lights(Math.round(W * 0.0155))}</span>` : ''}<b>${esc(p.title || '')}</b>${p.badge ? `<em>${esc(p.badge)}</em>` : ''}</div>`}<div class="ls">${L.map((l, i) => `<p class="q${i}" style="color:${col(l.tone)}${l.tone && l.tone !== 'dim' ? ';font-weight:700' : ''}">${l.bar ? `<u style="width:${Math.round(100 * Math.min(1, +l.bar))}%"></u>` : `<span>${esc(l.t || '') || '&nbsp;'}</span>${l.noise ? `<u class="nz" style="width:${Math.round(38 + (i * 37) % 55)}%"></u>` : ''}`}</p>`).join('')}</div></div>${scan == null ? '' : `<div class="sn">${p.logo ? `<span><img src="${esc(p.logo)}" alt=""></span>` : ''}</div>`}`;
    const g = /^#[0-9a-f]{3,8}$/i.test(p.glow || '') ? p.glow : null;
    const css = `.tw{position:absolute;left:${B.x}px;top:${B.y}px;width:${B.w}px;height:${B.h}px;border-radius:${Math.round(W * 0.026)}px;overflow:hidden;background:${/^#[0-9a-f]{3,8}$/i.test(p.bg || '') ? p.bg : '#141411'};border:2px solid rgba(255,255,255,.08);box-shadow:0 26px 60px rgba(20,30,40,.32)${g ? `,0 0 60px ${g}66` : ''}}
.tb{height:${bar}px;display:flex;align-items:center;justify-content:center;position:relative;font:500 ${Math.round(W * 0.0175)}px ${th.font};color:#8f8f88;border-bottom:2px solid rgba(255,255,255,.07)}.tb b{font-weight:500}.tl{position:absolute;left:${padX}px;display:flex;gap:${Math.round(W * 0.01)}px}.tl i{display:block;border-radius:50%}
.tb.plain{justify-content:flex-start;padding:0 ${padX}px;font:700 ${Math.round(W * 0.021)}px ${th.mono};color:#fff;letter-spacing:1px}.tb em{margin-left:auto;font-style:normal;color:#34d399}
.ls{position:absolute;left:${padX}px;right:${padX}px;top:${bar + padY}px}.ls p{margin:0;height:${lh.toFixed(2)}px;line-height:${lh.toFixed(2)}px;font:500 ${fs.toFixed(2)}px/${lh.toFixed(2)}px ${th.mono};font-variant-ligatures:none;white-space:pre;position:relative}
.ls u{position:absolute;left:0;top:50%;height:${Math.round(fs * 0.5)}px;margin-top:-${Math.round(fs * 0.25)}px;border-radius:99px;background:rgba(255,255,255,.1)}.ls u.nz{opacity:0}.ls p.gone span{opacity:0}.ls p.gone u.nz{opacity:1}
.sn{position:absolute;left:${B.x}px;top:${B.y + bar}px;width:${B.w}px;height:4px;background:#2ee6a6;box-shadow:0 0 24px #2ee6a6}.sn span{position:absolute;right:-${Math.round(W * 0.006)}px;top:-${Math.round(W * 0.045)}px;width:${Math.round(W * 0.092)}px;height:${Math.round(W * 0.092)}px;border-radius:24%;background:#0a1a17;border:3px solid #2ee6a6;display:grid;place-items:center}.sn img{width:74%;height:74%;object-fit:contain}`;
    const anim = [{ sel: '.tw', at: 0, dur: 0.25, from: { opacity: 0, scale: 0.97 }, to: { opacity: 1, scale: 1 }, ease: 'out' }, ...L.map((_, i) => ({ sel: `.q${i}`, at: t0 + i * 0.02, dur: 0.06, from: { opacity: 0 }, to: { opacity: 1 } }))];
    if (scan != null) {
      const H = B.h - bar - 6, pass = i => scan + (done - scan) * Math.min(1, (padY + (i + 0.5) * lh) / H);
      anim.push({ sel: '.sn', at: scan, dur: 0.1, from: { opacity: 0 }, to: { opacity: 1 } }, { sel: '.sn', at: scan, dur: done - scan, from: { y: 0 }, to: { y: H }, ease: 'linear' }, { sel: '.sn', at: done + 0.1, fx: 'out' }, ...L.flatMap((l, i) => (l.noise ? [{ sel: `.q${i}`, at: pass(i), add: 'gone' }] : [])));
    }
    return { html, css, anim, sfx: scan == null ? [] : [{ at: scan, sound: 'whoosh', gain: 0.3 }] };
  } });

// ---------------------------------------------------------------- real screenshots
def({ id: 'screens', layout: { fit: 'none' }, name: 'Real screenshots: a grid of cards, or one browser window', what: 'The real pictures of a site, app or repo (fetch_screenshots, capture_page, fetch_image) as cards that pop in one by one, in a grid or, with one picture, in a browser window; they can then fly into a logo. For design galleries, "look at this site", repo pages and app demos.',
  params: { images: 'the pictures (paths the tools gave, or asset:<file>), 1 to 12; without one a blank card is drawn', cols: 'cards in a row (default by how many)', box: '[x, y, width, height] of the grid as shares of the frame, from the teardown (default [0.07, 0.16, 0.86, 0.3])', chrome: 'browser: each card gets a bar with three dots (the default for one picture) or none', url: 'address in the browser bar', logo: 'a logo under the grid the cards fly into (fetch_logo)' },
  times: { images: 'first card (default 0.05, 0.06 apart)', into: 'cards start flying into the logo (none without it)' },
  build(p, { theme: th, w: W }) {
    const at = p.at || {}, im = (p.images && p.images.length ? p.images : [null]).slice(0, 12), n = im.length, cols = Math.max(1, Math.min(n, num(p.cols, n === 1 ? 1 : n <= 4 ? 2 : 3))), rows = Math.ceil(n / cols), B = place(p.box, [0.07, 0.16, 0.86, 0.3], W);
    const gap = n === 1 ? 0 : Math.round(W * 0.02), cw = (B.w - gap * (cols - 1)) / cols, ch = (B.h - gap * (rows - 1)) / rows, bar = (p.chrome || (n === 1 ? 'browser' : 'none')) === 'browser' ? Math.round(Math.max(14, cw * 0.05)) : 0, t0 = arr(at.images, n, 0.06, 0.05);
    const pos = im.map((_, i) => ({ x: B.x + (i % cols) * (cw + gap), y: B.y + Math.floor(i / cols) * (ch + gap) })), S = Math.round(W * 0.155), lx = B.x + B.w / 2, ly = B.y + B.h + S * 0.75;
    const html = im.map((src, i) => `<div class="sc c${i}" style="left:${pos[i].x.toFixed(1)}px;top:${pos[i].y.toFixed(1)}px">${bar ? `<div class="sb">${lights(Math.round(bar * 0.36))}${p.url && n === 1 ? `<span>${esc(p.url)}</span>` : ''}</div>` : ''}${src ? `<img src="${esc(src)}" alt="">` : '<div class="ph"></div>'}</div>`).join('') + (p.logo ? `<div class="lt"><img src="${esc(p.logo)}" alt=""></div>` : '');
    const css = `.sc{position:absolute;width:${cw.toFixed(1)}px;height:${ch.toFixed(1)}px;border-radius:${Math.round(cw * 0.035 + 6)}px;overflow:hidden;background:#fff;box-shadow:0 14px 34px rgba(25,35,70,.22)}.sc img{display:block;width:100%;height:calc(100% - ${bar}px);object-fit:cover;object-position:50% 0}
.sb{height:${bar}px;display:flex;align-items:center;gap:${Math.round(bar * 0.2)}px;padding:0 ${Math.round(bar * 0.5)}px;background:#eceef2}.sb i{border-radius:50%}.sb span{margin-left:${Math.round(bar * 0.5)}px;flex:1;background:#fff;border-radius:99px;padding:0 ${Math.round(bar * 0.4)}px;font:500 ${Math.round(bar * 0.42)}px/${Math.round(bar * 0.66)}px ${th.font};color:#667}
.ph{height:calc(100% - ${bar}px);background:linear-gradient(#e6e9f0,#e6e9f0) 8% 22%/38% 9% no-repeat,linear-gradient(#e6e9f0,#e6e9f0) 8% 40%/28% 7% no-repeat,linear-gradient(135deg,#dfe4f2,#c9d1e8) 92% 50%/38% 66% no-repeat,#fff}
.lt{position:absolute;left:${(lx - S / 2).toFixed(1)}px;top:${(ly - S / 2).toFixed(1)}px;width:${S}px;height:${S}px;border-radius:24%;background:#fff;box-shadow:0 14px 34px rgba(25,35,70,.22);display:grid;place-items:center}.lt img{width:66%;height:66%;object-fit:contain}`;
    const anim = im.map((_, i) => ({ sel: `.c${i}`, at: t0[i], fx: 'pop', dur: 0.24, sfx: i ? false : undefined }));
    if (p.logo) anim.push({ sel: '.lt', at: t0[0] + 0.1, fx: 'pop', sfx: false });
    if (p.logo && at.into != null) im.forEach((_, i) => anim.push({ sel: `.c${i}`, at: num(at.into, 1) + i * 0.07, dur: 0.34, from: { x: 0, y: 0, scale: 1, opacity: 1 }, to: { x: lx - pos[i].x - cw / 2, y: ly - pos[i].y - ch / 2, scale: 0.15, opacity: 0 }, ease: 'in' }));
    return { html, css, anim, sfx: [] };
  } });

const get = id => T[id] || null;
const list = () => Object.values(T).map(t => ({ id: t.id, name: t.name, what: t.what, params: t.params, times: t.times, layout: t.layout || null }));
module.exports = { mascot, ring, MOVES, THEME, backdrop, baseCss, header, chatBar, get, list, esc };
