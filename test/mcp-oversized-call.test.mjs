// A call bigger than the stdio read buffer used to close the MCP server for good: that call never got an answer and every later one
// said "Transport closed" (12-17 00:16Z: 41 stills inline in one hyperframes_compose, 17 MB). The server now answers such a call with
// an error that says what to send instead, and reads on. Here the transport runs on two in-memory pipes, with a 1 KB limit.
// Run: node --test test/mcp-oversized-call.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { SizedStdio } from '../kit/studio/mcp-http.mjs';

function pipe() {
  const stdin = new PassThrough(), stdout = new PassThrough(), got = [], said = [], errors = [];
  const t = new SizedStdio({ stdin, stdout, max: 1024 });
  t.onmessage = (m) => got.push(m); t.onerror = (e) => errors.push(e.message);
  stdout.on('data', (d) => String(d).split('\n').filter(Boolean).forEach((l) => said.push(JSON.parse(l))));
  return { t, stdin, got, said, errors, write: (s) => stdin.write(s) };
}
const call = (id, extra = '') => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'hyperframes_compose', arguments: { html: extra } } });
const tick = () => new Promise((r) => setImmediate(r));

test('a call over the limit gets an error with its own id, and the next call is read as before', async () => {
  const p = pipe(); await p.t.start();
  p.write(call(1) + '\n'); await tick();
  assert.deepEqual(p.got.map((m) => m.id), [1]);
  // over the limit, its id first (as most clients write it), sent in pieces
  const big = call(2, 'x'.repeat(5000)); p.write(big.slice(0, 700)); p.write(big.slice(700, 3000)); p.write(big.slice(3000) + '\n'); await tick();
  assert.deepEqual(p.got.map((m) => m.id), [1], 'the big call is not handed on');
  assert.equal(p.said.length, 1); assert.equal(p.said[0].id, 2); assert.equal(p.said[0].error.code, -32600);
  assert.match(p.said[0].error.message, /^This call is 5 KB; one call may carry 1 KB at most\. Send file paths, not file contents/);
  // over the limit with its id last (as the MCP SDK's own client writes it), then a small call in the same chunk
  const last = JSON.stringify({ method: 'tools/call', params: { arguments: { id: 99, html: 'y'.repeat(5000) } }, jsonrpc: '2.0', id: 'abc' });
  p.write(last + '\n' + call(3) + '\n'); await tick();
  assert.deepEqual(p.said.map((m) => m.id), [2, 'abc'], 'the id of the call itself, not one inside its arguments');
  assert.deepEqual(p.got.map((m) => m.id), [1, 3], 'still reading');
  // a notification over the limit has nothing to answer; a call split across chunks under the limit arrives whole
  p.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/x', params: { z: 'z'.repeat(5000) } }) + '\n'); const c4 = call(4, 'w'.repeat(300)); p.write(c4.slice(0, 50)); p.write(c4.slice(50) + '\r\n'); await tick();
  assert.deepEqual(p.said.map((m) => m.id), [2, 'abc']); assert.deepEqual(p.got.map((m) => m.id), [1, 3, 4]);
  assert.equal(p.errors.length, 3, 'each refused line is said to the server');
  await p.t.close();
});
