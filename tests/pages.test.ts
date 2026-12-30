import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { readMadeUp } from '../src/server/rooms.ts';
import { makeSite } from '../src/server/site.ts';

const madeUp = readMadeUp();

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
  expect(styles.body).toContain('--room-title:"title-ebb"');
});

test('the rooms stand in the order of their numbers, without an app for the model only', () => {
  const orders = (portfolios: typeof madeUp) => {
    const page = makeSite(portfolios).front.body.text;
    return [...page.matchAll(/class="room room-([a-z-]+)"/g)].map(([, id]) => id);
  };

  expect(madeUp.map(({ entry }) => entry.id)).toContain('beacon');
  const inOrder = ['lantern', 'ebb', 'nightjar', 'polder', 'every-recipe-grandma-had', 'verso'];
  expect(orders(madeUp)).toEqual(inOrder);
  expect(orders([...madeUp].reverse())).toEqual(inOrder);
  const same = madeUp.map((portfolio) => {
    const { entry } = portfolio;
    const room = entry.room && { ...entry.room, order: 1 };
    return { ...portfolio, entry: { ...entry, room } };
  });
  expect(orders([...same].reverse())).toEqual([...inOrder].sort());
});

test('every picture and font of a room answers with its own type', async () => {
  const { body } = await ask('/');
  const [styles = ''] = /\/files\/rooms-[0-9a-f]+\.css/.exec(body) ?? [];
  const text = body + (await ask(styles)).body;
  const addresses = new Set(text.match(/\/files\/[0-9a-f]+\.(webp|woff2)/g));
  // Five pictures for each of six rooms, and five fonts.
  expect(addresses.size).toBe(35);
  for (const address of addresses) {
    const { status, headers } = await ask(address);
    expect(status, address).toBe(200);
    expect(headers, address).toMatchObject({
      'content-type': address.endsWith('.webp') ? 'image/webp' : 'font/woff2',
      'cache-control': expect.stringContaining('immutable'),
    });
  }
});

test('a story has a page of its own, with text and pictures that the front does not have', async () => {
  const front = (await ask('/')).body;
  const { status, headers, body } = await ask('/lantern?from=a-chat');

  expect(status).toBe(200);
  expect(headers).toMatchObject({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
  });
  expect(body).toContain('<title>Lantern · Prism</title>');
  const text = 'knows when the <em>last</em> one is in';
  expect(body).toContain(text);
  expect(front).not.toContain(text);
  expect(body).toContain('width="1440" height="800" loading="lazy"');
  const pictures = [...new Set(body.match(/\/files\/[0-9a-f]+\.webp/g))];
  // The two of the laptop are on the front too.
  expect(pictures.filter((address) => !front.includes(address))).toHaveLength(2);
  for (const address of pictures) expect((await ask(address)).status, address).toBe(200);
});

test.each([
  ['GET', '/lantern/'],
  ['HEAD', '/lantern/'],
  ['GET', '/lantern/?from=//example.org/'],
])('%s %s goes on to the address without the slash', async (method, path) => {
  const { status, headers } = await ask(path, method);

  expect(status).toBe(308);
  expect(headers).toMatchObject({
    location: '/lantern',
    'x-robots-tag': 'noindex',
    'cache-control': 'no-cache',
  });
});

test('every page says what a chat shows with its link', async () => {
  // Without its comments, because it is JSON with those.
  const project = readFileSync(join(import.meta.dirname, '../platform.jsonc'), 'utf8');
  const home = `https://${/"address": "([^"]+)"/.exec(project)?.[1]}`;
  const pictures = new Set<string>();
  for (const [path, title, description] of [
    ['/', 'Jonas Sergeant builds apps', 'The apps that Jonas Sergeant made'],
    ['/lantern', 'Lantern · Prism', 'Keeps the light on for whoever comes home last.'],
    ['/ebb', 'Ebb · Prism', 'Tells the tide.'],
  ] as const) {
    const { body } = await ask(path);
    const said = (name: string) =>
      new RegExp(`<meta property="og:${name}" content="([^"]*)"`).exec(body)?.[1] ?? '';
    expect(said('title')).toBe(title);
    expect(said('description')).toContain(description);
    expect(said('url')).toBe(home + path);
    const picture = said('image');
    expect(picture.startsWith(`${home}/files/`), picture).toBe(true);
    pictures.add(picture);
    const { status, headers } = await ask(picture.slice(home.length));
    expect(status, path).toBe(200);
    expect(headers['content-type']).toBe('image/jpeg');
  }
  expect(pictures.size).toBe(3);
});

test('the model has every app, and one without a room has no link', () => {
  const [, model = ''] = makeSite(madeUp).front.body.text.split('id="model"');
  for (const { entry } of madeUp) expect(model).toContain(`id="model-app-${entry.id}"`);
  const [, beacon = ''] = model.split('id="model-app-beacon"');
  expect(beacon.split('</li>')[0]).not.toContain('<a');
  expect(makeSite([]).front.body.text).not.toContain('id="model"');
});

test('every room leads to its story, and the story back to that room', async () => {
  const front = (await ask('/')).body;
  const stories = [...front.matchAll(/class="story" id="story-[^"]+" href="([^"]+)"/g)];
  expect(stories).toHaveLength(6);
  for (const [, address = ''] of stories) {
    const { status, body } = await ask(address);
    expect(status, address).toBe(200);
    expect(body).toContain(`<h1 id="name-${address.slice(1)}">`);
    const [, room = ''] = /class="back" href="\/#([^"]+)"/.exec(body) ?? [];
    expect(room).toBe(`room-${address.slice(1)}`);
    expect(front).toContain(`id="${room}"`);
  }
});

test('an app can have the name of something that every object has', async () => {
  const app = madeUp.find(({ entry }) => entry.id === 'lantern');
  if (!app) throw new Error('There is no Lantern.');
  const portfolios = [{ ...app, entry: { ...app.entry, id: 'constructor' } }];
  const odd = buildApp({ logger: false, portfolios });
  expect((await odd.inject('/constructor')).body).toContain('<h1 id="name-constructor">');
  expect((await odd.inject('/constructor/')).headers.location).toBe('/constructor');
  for (const path of ['/lantern', '/lantern/'])
    expect((await odd.inject(path)).statusCode, path).toBe(404);
  await odd.close();
});

test('a picture that stays is not kept twice', () => {
  const before = makeSite(madeUp).files;
  const { files } = makeSite(readMadeUp(), before);
  for (const [name, file] of files) expect(file, name).toBe(before.get(name));
});

test('the strip never has more than six pictures', () => {
  const [lantern] = madeUp.filter(({ entry }) => entry.id === 'lantern');
  if (!lantern) throw new Error('There is no Lantern.');
  const many = Array.from({ length: 10 }, (_, index) => ({
    ...lantern,
    entry: { ...lantern.entry, id: `lantern-${index}` },
  }));
  const [, strip = ''] = /class="strip">(.*?)<\/div>/s.exec(makeSite(many).front.body.text) ?? [];
  expect(strip.match(/<img/g)).toHaveLength(6);
});

test.each([
  '/nothing',
  '/nothing/here',
  '/nothing?at=all',
  '/apiary',
  // For the model only.
  '/beacon',
  '/constructor',
  '/__proto__',
  '/nothing/',
  '/beacon/',
  '/constructor/',
  '/lantern//',
  '//lantern/',
  '//example.org/',
  '//',
  'http://example.org/lantern/',
  '/%2fexample.org/',
  '/%2flantern/',
  '/lantern%2f',
  '/lantern/more',
  '//lantern',
])('%s is a page that says so, with a 404', async (path) => {
  const { status, headers, body } = await ask(path);

  expect(status).toBe(404);
  expect(headers.location).toBeUndefined();
  expect(headers['content-type']).toBe('text/html; charset=utf-8');
  expect(headers['cache-control']).toBe('no-store');
  expect(body).toContain('<h1>Nothing here</h1>');
});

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

const roomsAddress = makeSite(madeUp).styles;

test.each([
  ['GET', '/', 200],
  ['HEAD', '/', 200],
  ['GET', '/lantern', 200],
  ['HEAD', '/lantern', 200],
  ['GET', '/nothing', 404],
  ['HEAD', '/nothing', 404],
  ['HEAD', '/index.html', 404],
  ['GET', roomsAddress, 200],
  ['GET', '/files/nothing.webp', 404],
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
    portfolios: madeUp.map((app) => ({ ...app, entry: { ...app.entry, name } })),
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
