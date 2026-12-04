import assert from 'node:assert/strict';
import { request, type Server, type IncomingHttpHeaders } from 'node:http';
import type { AddressInfo } from 'node:net';
import { test } from 'node:test';
import express, { type Express } from 'express';
import { createApp } from '../src/app.ts';
import { loadSecurity } from '../src/config/security.ts';
import { cors } from '../src/middleware/cors.ts';
import { createErrorHandler } from '../src/middleware/errorHandler.ts';
import { rateLimit } from '../src/middleware/rateLimit.ts';

async function serve(app: Express) {
  const server = await new Promise<Server>((resolve) => {
    const started = app.listen(0, () => resolve(started));
  });
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

function call(url: string, method = 'GET', headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; body: string }>(
    (resolve, reject) => {
      const req = request(url, { method, headers, agent: false }, (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      });
      req.on('error', reject);
      req.end();
    },
  );
}

test('the rate limiter blocks after the limit and resets after the window', async () => {
  let clock = 1000;
  const app = express();
  app.use(rateLimit({ windowMs: 1000, max: 2 }, () => clock));
  app.get('/x', (_req, res) => {
    res.json({ ok: true });
  });
  app.use(createErrorHandler(console));
  const server = await serve(app);
  try {
    assert.equal((await call(`${server.url}/x`)).status, 200);
    assert.equal((await call(`${server.url}/x`)).status, 200);

    const blocked = await call(`${server.url}/x`);
    assert.equal(blocked.status, 429);
    assert.equal(JSON.parse(blocked.body).error.code, 'RATE_LIMITED');
    assert.equal(blocked.headers['retry-after'], '1');

    clock = 2001;
    assert.equal((await call(`${server.url}/x`)).status, 200);
  } finally {
    await server.close();
  }
});

test('CORS answers only for listed origins', async () => {
  const app = express();
  app.use(cors(['https://app.example.test']));
  app.get('/x', (_req, res) => {
    res.json({ ok: true });
  });
  const server = await serve(app);
  try {
    const allowed = await call(`${server.url}/x`, 'GET', { Origin: 'https://app.example.test' });
    assert.equal(allowed.headers['access-control-allow-origin'], 'https://app.example.test');
    assert.match(String(allowed.headers.vary), /Origin/);

    const other = await call(`${server.url}/x`, 'GET', { Origin: 'https://evil.example.test' });
    assert.equal(other.status, 200);
    assert.equal(other.headers['access-control-allow-origin'], undefined);

    const preflight = await call(`${server.url}/x`, 'OPTIONS', {
      Origin: 'https://app.example.test',
      'Access-Control-Request-Method': 'POST',
    });
    assert.equal(preflight.status, 204);
    assert.match(String(preflight.headers['access-control-allow-headers']), /Authorization/);
    assert.equal(preflight.headers['access-control-allow-credentials'], undefined);

    const refused = await call(`${server.url}/x`, 'OPTIONS', { Origin: 'https://evil.example.test' });
    assert.equal(refused.headers['access-control-allow-origin'], undefined);
  } finally {
    await server.close();
  }
});

test('security settings are read safely from the environment', () => {
  const fallback = loadSecurity({});
  assert.deepEqual(fallback.corsOrigins, []);
  assert.equal(fallback.trustProxy, false);
  assert.equal(fallback.rateLimits?.credentials.max, 20);

  const parsed = loadSecurity({ CORS_ORIGINS: 'https://a.example.test, https://b.example.test/', TRUST_PROXY: '1' });
  assert.deepEqual(parsed.corsOrigins, ['https://a.example.test', 'https://b.example.test']);
  assert.equal(parsed.trustProxy, true);

  assert.throws(() => loadSecurity({ CORS_ORIGINS: '*' }));
  assert.throws(() => loadSecurity({ CORS_ORIGINS: 'not a url' }));

  assert.equal(loadSecurity({ RATE_LIMIT_DISABLED: '1' }).rateLimits, null);
  assert.notEqual(loadSecurity({ RATE_LIMIT_DISABLED: '1', NODE_ENV: 'production', CORS_ORIGINS: 'https://a.example.test' }).rateLimits, null);
});

test('the real app limits repeated login attempts and sends CORS headers', async () => {
  const saved = {
    off: process.env.RATE_LIMIT_DISABLED,
    origins: process.env.CORS_ORIGINS,
  };
  process.env.RATE_LIMIT_DISABLED = '0';
  process.env.CORS_ORIGINS = 'https://app.example.test';
  const server = await serve(createApp({ pool: { query: async () => ({ rows: [] }) } as never }));
  try {
    for (let attempt = 1; attempt <= 20; attempt += 1) {
      const reply = await call(`${server.url}/api/v1/auth/login`, 'POST');
      assert.notEqual(reply.status, 429);
    }
    const blocked = await call(`${server.url}/api/v1/auth/login`, 'POST', {
      Origin: 'https://app.example.test',
    });
    assert.equal(blocked.status, 429);
    assert.equal(JSON.parse(blocked.body).error.code, 'RATE_LIMITED');
    // Even error answers carry the CORS header, so the browser can read them.
    assert.equal(blocked.headers['access-control-allow-origin'], 'https://app.example.test');
  } finally {
    await server.close();
    for (const [name, value] of [
      ['RATE_LIMIT_DISABLED', saved.off],
      ['CORS_ORIGINS', saved.origins],
    ] as const) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
