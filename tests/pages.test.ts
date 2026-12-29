import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { madeUpRooms } from '../src/server/rooms.ts';
import { roomStyles } from '../src/server/view.ts';

// A small copy of what the build makes.
const webRoot = mkdtempSync(join(tmpdir(), 'prism-'));
mkdirSync(join(webRoot, 'assets'));
writeFileSync(join(webRoot, 'assets/index-abc.css'), 'p{}');
writeFileSync(join(webRoot, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
const template = join(webRoot, 'index.html');
const EMPTY = '<!doctype html><head></head><body><!--body--></body>';
for (const ending of ['', '.br', '.gz']) writeFileSync(template + ending, EMPTY);

const app = buildApp({ logger: false, webRoot, template });
app.register(async (broken) => {
  broken.get('/api/broken', async () => {
    throw new Error('broken on purpose');
  });
});
let port: number;
beforeAll(async () => {
  await app.listen({ host: '127.0.0.1', port: 0 });
  port = (app.server.address() as AddressInfo).port;
});
afterAll(async () => {
  await app.close();
  rmSync(webRoot, { recursive: true });
});

/** Over HTTP and with the path as it is: `inject` and `fetch` both clean up a wrong one. */
const ask = (path: string, method = 'GET') =>
  new Promise<{ status: number | undefined; headers: Record<string, unknown>; body: string }>(
    (resolve, reject) => {
      request({ host: '127.0.0.1', port, path, method }, (answer) => {
        let body = '';
        answer.on('data', (part) => {
          body += part;
        });
        answer.on('end', () =>
          resolve({ status: answer.statusCode, headers: answer.headers, body }),
        );
      })
        .on('error', reject)
        .end();
    },
  );

test('the front has the rooms, and a stylesheet with their colours', async () => {
  const { status, headers, body } = await ask('/');

  expect(status).toBe(200);
  expect(headers['content-type']).toBe('text/html; charset=utf-8');
  expect(body).toContain('<title>Jonas Sergeant builds apps</title>');
  expect(body).toContain('Lantern');
  expect(body).not.toContain('<!--');
  const [address = ''] = /\/files\/rooms-[0-9a-f]+\.css/.exec(body) ?? [];
  const styles = await ask(address);
  expect(styles.status).toBe(200);
  expect(styles.headers).toMatchObject({
    'content-type': 'text/css; charset=utf-8',
    'cache-control': expect.stringContaining('immutable'),
  });
  expect(styles.body).toContain('.room-lantern{--room-ground:#f2b84b;');
});

test.each(['/nothing', '/nothing/here', '/nothing?at=all', '/apiary'])(
  '%s is a page that says so, with a 404',
  async (path) => {
    const { status, headers, body } = await ask(path);

    expect(status).toBe(404);
    expect(headers['content-type']).toBe('text/html; charset=utf-8');
    expect(headers['cache-control']).toBe('no-store');
    expect(body).toContain('<h1>Nothing here</h1>');
  },
);

test.each(['/index.html', '/index%2ehtml', '/index.html?a', '/index.html.br', '/index.html.gz'])(
  '%s does not show the empty page',
  async (path) => {
    const { status, headers } = await ask(path);

    expect(status).toBe(404);
    expect(headers['content-type']).toBe('text/plain; charset=utf-8');
  },
);

test.each([
  ['/api/nothing', 'application/json; charset=utf-8'],
  ['/assets/nothing.js', 'text/plain; charset=utf-8'],
])('%s keeps the answer of the platform', async (path, type) => {
  const { status, headers } = await ask(path);

  expect(status).toBe(404);
  expect(headers['content-type']).toBe(type);
});

const roomsHash = createHash('sha256').update(roomStyles(madeUpRooms)).digest('hex');
const roomsAddress = `/files/rooms-${roomsHash.slice(0, 12)}.css`;

test.each([
  ['GET', '/', 200],
  ['HEAD', '/', 200],
  ['GET', '/nothing', 404],
  ['HEAD', '/nothing', 404],
  ['HEAD', '/index.html', 404],
  ['GET', roomsAddress, 200],
  ['GET', '/index.html', 404],
  ['GET', '/favicon.svg', 200],
  ['GET', '/assets/index-abc.css', 200],
  ['GET', '/assets/nothing.js', 404],
  ['GET', '/health', 200],
  ['GET', '/api/nothing', 404],
  ['GET', '/api/broken', 500],
  ['POST', '/nothing', 404],
  ['POST', '/api/page-errors', 400],
  // An address that nothing can read never gets to a route or a hook.
  ['GET', '/%ff', 400],
])('%s %s is not for search engines, and has the security policy', async (method, path, status) => {
  const answer = await ask(path, method);

  expect(answer.status).toBe(status);
  expect(answer.headers).toMatchObject({
    'x-robots-tag': 'noindex',
    'content-security-policy':
      "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
  });
});

test('starts without a built page', async () => {
  const bare = buildApp({ logger: false });
  expect((await bare.inject('/')).body).toContain('Lantern');
  await bare.close();
});

test('a room can have signs that mean something to `replace`', async () => {
  const name = "$& $' $1";
  const odd = buildApp({
    logger: false,
    rooms: [{ id: 'odd', name, sentence: '.', ground: '#000000', text: '#ffffff' }],
  });
  expect((await odd.inject('/')).body).toContain('>$&#38; $&#39; $1</h2>');
  await odd.close();
});

test.each([
  ['<!--body-->', '<head></head><body></body>'],
  ['</head>', '<body><!--body--></body>'],
])('stops at a template without %s', async (place, text) => {
  const wrong = join(webRoot, 'wrong.html');
  writeFileSync(wrong, text);
  const broken = buildApp({ logger: false, template: wrong });
  await expect(broken.ready()).rejects.toThrow(`needs one ${place}`);
});
