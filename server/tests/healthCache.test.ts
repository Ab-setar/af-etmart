import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import { createApp } from '../src/app.ts';
import { silentLogger } from './helpers.ts';

async function withApp(query: () => Promise<unknown>, run: (url: string) => Promise<void>) {
  const app = createApp({ pool: { query } as never, logger: silentLogger });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const { port } = server.address() as AddressInfo;
    await run(`http://127.0.0.1:${port}/api/v1/health`);
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

test('health asks the database once for a burst of requests', async () => {
  let calls = 0;
  const query = async () => {
    calls += 1;
    return { rows: [] };
  };
  await withApp(query, async (url) => {
    const results = await Promise.all(Array.from({ length: 20 }, () => fetch(url)));
    assert.ok(results.every((response) => response.status === 200));
    assert.equal((await fetch(url)).status, 200);
  });
  assert.equal(calls, 1);
});

test('health reports a failure without leaking it, also from the cache', async () => {
  let calls = 0;
  const query = async () => {
    calls += 1;
    throw new Error('secret-host.internal refused the connection');
  };
  await withApp(query, async (url) => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await fetch(url);
      assert.equal(response.status, 503);
      assert.ok(!(await response.text()).includes('secret-host'));
    }
  });
  assert.equal(calls, 1);
});
