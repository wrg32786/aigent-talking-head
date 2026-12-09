// Transfer stage inputs and results using the machine's OpenSSH client or HTTPS.
// In: rented endpoint, stage, options, source and temporary destination.
// Out: completed output file or a rejected promise.
import { spawn } from 'node:child_process';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { once } from 'node:events';
import { Readable } from 'node:stream';

export function endpoint(value) {
  const u = new URL(value);
  if (u.password || u.search || u.hash) throw Error('Use an endpoint without credentials or query parameters');
  if (u.protocol === 'ssh:' && /^[a-z0-9][a-z0-9.-]*$/i.test(u.hostname) && /^[\w.]*[\w.-]*$/.test(u.username) && !u.username.startsWith('-') && /^\/[\w./-]+$/.test(u.pathname)) return u;
  if (!u.username && (u.protocol === 'https:' || (u.protocol === 'http:' && ['127.0.0.1','localhost'].includes(u.hostname)))) return u;
  throw Error('Use SSH or HTTPS for the rented box');
}
export async function remote(value, stage, options, src, dst, env, progress) {
  const u = endpoint(value);
  const source = src ? createReadStream(src) : Readable.from([]);
  const input = Readable.from((async function* () {
    yield Buffer.from(JSON.stringify(options) + '\n');
    yield* source;
  })());
  async function* result(stream) {
    let header = stage === 'teardown', pending = Buffer.alloc(0);
    for await (const chunk of stream) {
      if (!header) { yield chunk; continue; }
      pending = Buffer.concat([pending, chunk]);
      let end;
      while ((end = pending.indexOf(10)) >= 0) {
        const line = pending.toString('utf8', 0, end);
        pending = pending.subarray(end + 1);
        if (line === 'result') { header = false; yield pending; break; }
        if (!['stage captions','stage camera'].includes(line)) throw Error('Invalid stage progress');
        progress?.(line.slice(6));
      }
      if (header && pending.length > 32) throw Error('Invalid stage progress');
    }
    if (header) throw Error('Missing reference result');
  }
  const timeout = stage === 'check' ? 5000 : 2400e3;
  const signal = AbortSignal.timeout(timeout);
  try {
    if (u.protocol === 'ssh:') {
      if (!/^[a-z]+(?:_[a-z]+)*$/.test(stage)) throw Error('Invalid stage');
      const p = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5', '-p', u.port || '22', '--',
        (u.username ? u.username + '@' : '') + u.hostname, 'node', u.pathname + '/kit/cloud/worker.mjs',
        '--stdio', stage], { env, signal, stdio: ['pipe','pipe','ignore'] });
      try {
        const [[code]] = await Promise.all([once(p, 'close'), pipeline(input, p.stdin), pipeline(p.stdout, result, createWriteStream(dst))]);
        if (code) throw Error('SSH stage failed');
      } finally { if (p.exitCode === null) p.kill(); }
    } else {
      if (!env.STUDIO_REMOTE_TOKEN) throw Error('The worker needs its access token');
      const response = await fetch(u.href.replace(/\/$/, '') + '/' + stage, { method: 'POST', signal, redirect: 'error',
        headers: { authorization: 'Bearer ' + env.STUDIO_REMOTE_TOKEN }, body: input, duplex: 'half' });
      if (!response.ok) throw Error('The worker declined this stage');
      await pipeline(response.body, result, createWriteStream(dst));
    }
  } finally { input.destroy(); source.destroy(); }
}
