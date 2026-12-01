import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import type { Logger } from '../src/lib/logger.ts';

export const silentLogger: Logger = { error() {} };

export interface ResponseBody {
  data?: unknown;
  error: {
    code: string;
    message: string;
    requestId?: string;
    details?: { field: string; message: string }[];
  };
}

export async function request(app: Express, path: string, options?: RequestInit) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const { port } = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${port}${path}`, options);
    return {
      status: response.status,
      headers: response.headers,
      body: (await response.json()) as ResponseBody,
    };
  } finally {
    server.close();
  }
}

export const jsonPost = (body: string): RequestInit => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body,
});
