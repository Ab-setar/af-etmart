import assert from 'node:assert/strict';
import { once } from 'node:events';
import { request } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { silentLogger } from './helpers.ts';

const ORIGIN = 'https://shop.example.test';
const previous = process.env.CORS_ORIGINS;
let server: Server;
let port: number;

before(async () => {
  process.env.CORS_ORIGINS = ORIGIN;
  const app = createApp({ pool: { query: async () => ({ rows: [] }) } as never, logger: silentLogger });
  if (previous === undefined) delete process.env.CORS_ORIGINS;
  else process.env.CORS_ORIGINS = previous;

  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  port = (server.address() as AddressInfo).port;
});

after(() => {
  server.close();
  server.closeAllConnections();
});

const preflight = (origin: string, method: string) =>
  new Promise<{ status: number; allowOrigin?: string; allowMethods?: string }>((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port,
        path: '/api/v1/seller/products/1/images/order',
        method: 'OPTIONS',
        headers: { Origin: origin, 'Access-Control-Request-Method': method },
      },
      (res) => {
        res.resume();
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            allowOrigin: res.headers['access-control-allow-origin'] as string | undefined,
            allowMethods: res.headers['access-control-allow-methods'] as string | undefined,
          }),
        );
      },
    );
    req.on('error', reject);
    req.end();
  });

test('a browser preflight is allowed for every method the API uses', async () => {
  for (const method of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
    const result = await preflight(ORIGIN, method);
    assert.equal(result.status, 204);
    assert.equal(result.allowOrigin, ORIGIN);
    const methods = (result.allowMethods ?? '').split(',').map((item) => item.trim());
    assert.ok(methods.includes(method), `${method} must be allowed`);
  }
});

test('a preflight from an unlisted origin gets no permission', async () => {
  const result = await preflight('https://evil.example.test', 'PUT');
  assert.equal(result.allowOrigin, undefined);
  assert.equal(result.allowMethods, undefined);
});
