// Exercise the editor and person's real storyboard workflow in Studio integration tests.
// In: a running fixture server with a draft and its isolated MCP environment.
// Out: a freshly drafted board with drawn stills and the person's recorded approval.
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ROOT, catalog } from '../../kit/studio/core.mjs';
import { storyboard } from '../../kit/studio/storyboard.mjs';

export const approveBoard = (url, env) => editBoard(url, env, true);
export const authorFixtureBoard = (url, env) => editBoard(url, env, false);

async function editBoard(url, env, render) {
  const api = async (path, body) => {
    const res = await fetch(url + path, body === undefined ? {} : {
      method: 'POST', headers: {'content-type':'application/json'}, body: JSON.stringify(body),
    });
    const data = await res.json();
    assert.ok(res.ok, path + ' ' + (data.error || res.status));
    return data;
  };
  const client = new Client({name:'storyboard-test-editor',version:'1'});
  await client.connect(new StdioClientTransport({command:process.execPath,args:['kit/mcp.mjs'],cwd:ROOT,
    env:{...env,STUDIO_PORT:new URL(url).port},stderr:'ignore'}));
  const call = async (name, args = {}) => {
    const r = await client.callTool({name,arguments:args});
    assert.ok(!r.isError, name + ' ' + (r.isError ? r.content[0].text : ''));
    return r.structuredContent;
  };
  try {
    const skill = 'video-ai-skills/designing-with-type/SKILL.md';
    await call('studio_read_skill',{id:skill});
    let offset = 0;
    do { offset = (await call('studio_effect_index',{offset,limit:100})).next; } while (offset != null);
    await call('find_reference_recipes',{topics:['talking head']});
    async function creditDraft() {
      await api('/api/storyboard'); // Refresh the lane after uploads and placement changes.
      const {state} = await api('/api/state');
      const {events} = storyboard(ROOT,state,catalog());
      const {lines} = await call('studio_plan_video');
      const credit = {skill,source:'transition:cut',why:'Keep each selected line with its spoken timing.'};
      const beats = lines.map(({n}) => ({n,...credit,placements:[]}));
      for (const e of events || []) {
        const at = e.at ?? e.start;
        const line = lines.findLast(l => l.start <= at) || lines[0];
        beats.find(b => b.n === line.n).placements.push({kind:e.kind,id:e.id,at,...credit});
      }
      await call('studio_plan_video',{skills:[skill],beats});
    }
    await creditDraft();
    if (!render) return;
    await api('/api/draft',{});
    const deadline = Date.now()+180000;
    let board, credited = false;
    while (Date.now() < deadline) {
      const {task} = await api('/api/state');
      if (task?.status === 'running') { await delay(200); continue; }
      assert.equal(task?.status,'done',task?.lines?.at(-1));
      if (!credited) { await creditDraft(); credited = true; }
      board = await api('/api/storyboard');
      if (board.presentedAt) break;
      assert.ok(!board.missing?.length && board.previews?.status !== 'failed', board.why || board.previews?.why);
      await delay(300);
    }
    assert.ok(board?.presentedAt, board?.why || 'stills were never presented');
    assert.ok(board.cards.every(c => c.previews.length));
    await api('/api/chat',{text:'Looks good, render this storyboard.'});
    const message = (await api('/api/state')).state.chat.filter(m => m.role === 'user').at(-1);
    const approval = await call('approve_storyboard',{message:message.id});
    assert.equal(approval.signoff.allReady,true);
    // a render from an earlier step is read frame by frame before the agent talks (kit/studio/render-review.mjs frameGate)
    for (let r = await client.callTool({name:'studio_render_frames',arguments:{}}); !r.isError && !r.structuredContent.done && !r.structuredContent.cannot;) {
      const {output, chunk, sheets} = r.structuredContent;
      r = await client.callTool({name:'studio_render_frames',arguments:{output:output.split('/').pop(),chunk,saw:sheets.map(x => `frames ${x.frames.join(' to ')}: the fixture reel, every frame looked at`)}});
      assert.ok(!r.isError, 'studio_render_frames ' + (r.isError ? r.content[0].text : ''));
    }
    await call('studio_reply',{text:'Rendering the approved storyboard.'});
  } finally { await client.close(); }
}
