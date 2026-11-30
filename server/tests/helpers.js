import { once } from 'node:events';

export const silentLogger = { error() {} };

export async function request(app, path, options) {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');

  try {
    const url = `http://127.0.0.1:${server.address().port}${path}`;
    const response = await fetch(url, options);
    return {
      status: response.status,
      headers: response.headers,
      body: await response.json(),
    };
  } finally {
    server.close();
  }
}

export const jsonPost = (body) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body,
});
