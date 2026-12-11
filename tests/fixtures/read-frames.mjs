// Read every frame of the newest render the way an agent does before it replies or judges (kit/studio/render-review.mjs frameGate).
// In: a connected MCP client of Studio's tools.
// Out: studio_render_frames' last answer (done, or cannot run), or null when there is no render to read yet.
import assert from 'node:assert/strict';

export async function readAllFrames(client) {
  let r = await client.callTool({ name: 'studio_render_frames', arguments: {} });
  if (r.isError) { assert.match(r.content[0].text, /no render to read yet/, 'studio_render_frames ' + r.content[0].text); return null; }
  while (!r.structuredContent.done && !r.structuredContent.cannot) {
    const { output, chunk, sheets } = r.structuredContent;
    r = await client.callTool({ name: 'studio_render_frames', arguments: { output: output.split('/').pop(), chunk, saw: sheets.map(x => `frames ${x.frames.join(' to ')}: the test reel, every frame looked at`) } });
    assert.ok(!r.isError, 'studio_render_frames ' + (r.isError ? r.content[0].text : ''));
  }
  return r.structuredContent;
}
