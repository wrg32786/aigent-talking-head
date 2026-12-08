// The clip tool reaches the search process that has the stock provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {studioClip} from '../kit/web-media.mjs';
import {find} from '../kit/studio/clip-search.mjs';

test('MCP without local stock access searches Pexels through Studio',async () => {
  const hosts = [];
  const search = async (args,path) => {
    assert.equal(path,'/api/broll/fetch-clip');
    return find(args.query,{},{
      env:{PEXELS_API_KEY:randomUUID()},
      fetchImpl:async url => {
        hosts.push(new URL(url).hostname);
        return new Response('{}');
      }
    });
  };
  await studioClip({query:'elk'},search,assert.fail,false);
  assert.ok(hosts.includes('api.pexels.com'));
});
