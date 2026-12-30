import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest';
import { buildApp } from '../src/server/app.ts';
import { tellFrom } from '../src/server/collecting.ts';
import * as schema from '../src/server/db/schema.ts';
import type { Portfolio } from '../src/server/folder.ts';
import { openPages } from '../src/server/pages.ts';
import { type Fact, type Tell, toPulse } from '../src/server/pulse.ts';
import { readMadeUp } from '../src/server/rooms.ts';
import { filesOf, startGitHub, until, withEntry } from './github.ts';

// The whole server, as it runs online, with stand-ins for GitHub and pulse.

const db = drizzle(process.env.DATABASE_URL ?? '');
afterAll(() => db.$client.end());

let github: Awaited<ReturnType<typeof startGitHub>>;
const closing: (() => Promise<unknown>)[] = [];
beforeEach(async () => {
  process.env.EXAMPLE_SECRETS = 'false';
  github = await startGitHub();
});
afterEach(async () => {
  for (const close of closing.splice(0).reverse()) await close();
  await github.stop();
  process.env.EXAMPLE_SECRETS = 'true';
  await db.delete(schema.repos);
  await db.delete(schema.waitingFacts);
});

async function start({ tell = async () => true, pauseMs = 30 }: { tell?: Tell; pauseMs?: number }) {
  const collecting = { github: github.github, tell, pauseMs, againMs: 30, cacheMs: 0, tellMs: 30 };
  const app = buildApp({ logger: false, collecting });
  await app.listen({ host: '127.0.0.1', port: 0 });
  const stop = () => app.close();
  closing.push(stop);
  const address = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const front = async () => (await fetch(address)).text();
  return { address, front, stop: () => closing.splice(closing.indexOf(stop), 1)[0]?.() };
}
const has = (text: string) => (page: string) => page.includes(text);
const hasNot = (text: string) => (page: string) => !page.includes(text);

test('a change in a repo shows without a deploy, and so does taking down', async () => {
  const { address, front } = await start({});
  expect(await front()).not.toContain('Lantern');

  github.push(1, 'lantern', filesOf('lantern'));
  const first = await until(front, has('Lantern'));
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { sentence: 'It has another text.' }));
  await until(front, has('It has another text.'));
  // Who opened the page before the change still gets what that page names.
  const [styles = ''] = /\/files\/rooms-[0-9a-f]+\.css/.exec(first) ?? [];
  const [picture = ''] = /\/files\/[0-9a-f]+\.webp/.exec(first) ?? [];
  expect((await fetch(address + styles)).status).toBe(200);

  // One for the model only stands in it, beside what was there.
  github.push(2, 'beacon', filesOf('beacon'));
  expect(await until(front, has('id="model-app-beacon"'))).toContain('id="model-app-lantern"');
  github.push(2, 'beacon', null);
  expect(await until(front, hasNot('id="model-app-beacon"'))).toContain('id="model-app-lantern"');

  github.push(1, 'lantern', null);
  await until(front, hasNot('Lantern'));
  expect((await fetch(address + picture)).status).toBe(404);
});

test('the page of a story follows its repo without a restart', async () => {
  const { address } = await start({});
  const story = async () => {
    const answer = await fetch(`${address}/lantern`);
    return `${answer.status} ${await answer.text()}`;
  };
  expect(await story()).toMatch(/^404/);

  const files = filesOf('lantern');
  github.push(1, 'lantern', files);
  const first = await until(story, has('finds a dark hall'));
  expect(first).toMatch(/^200/);
  const pictureOf = (page: string) =>
    /\/files\/[0-9a-f]+\.webp(?= 1440w" sizes="[^"]*" alt="A week)/.exec(page)?.[0] ?? '';
  const status = async (path: string) => (await fetch(address + path)).status;
  const written = Buffer.from(files.get('story.md') ?? '').toString();
  const other = written.replace('finds a dark hall', 'finds another story');
  const large = Buffer.from(files.get('evening-1440.webp') ?? '');
  // Another picture of the same size: the last byte is a pixel.
  large[large.length - 1] = (large.at(-1) ?? 0) ^ 1;
  files.set('evening-1440.webp', large).set('story.md', Buffer.from(other));
  github.push(1, 'lantern', files);
  const second = await until(story, has('finds another story'));
  expect(second).not.toContain(pictureOf(first));
  // Who has the page open still gets the picture that it names.
  expect(await status(pictureOf(first))).toBe(200);
  expect(await status(pictureOf(second))).toBe(200);

  // An app that stays in the model has no page, and nor has one that went.
  const entry = withEntry(filesOf('lantern'), { room: null }).get('entry.json') ?? '';
  github.push(1, 'lantern', new Map([['entry.json', Buffer.from(entry)]]));
  await until(story, has('Nothing here'));
  expect(await status(pictureOf(second))).toBe(404);
  github.push(1, 'lantern', files);
  await until(story, has('finds another story'));
  github.push(1, 'lantern', null);
  expect(await until(story, has('Nothing here'))).toMatch(/^404/);
});

test('starts again with its rooms while GitHub does not answer', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  const before = await start({});
  const page = await until(before.front, has('Lantern'));
  await before.stop();
  await github.stop();

  const { front } = await start({});
  expect(await front()).toBe(page);
});

test('reads a wrong folder again after a new start, and not every hour', async () => {
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { name: '' }));
  const facts: Fact[] = [];
  const tell: Tell = async (fact) => {
    facts.push(fact);
    return true;
  };
  const reads = () => github.asked.filter((address) => address.endsWith('/commits/HEAD')).length;
  const first = await start({ tell });
  await until(
    () => facts.length,
    (count) => count > 2,
  );
  expect(reads()).toBe(1);
  await first.stop();
  await start({});
  await until(reads, (count) => count === 2);
});

test('nothing starts, and the made-up apps stand there, with the example secrets', async () => {
  process.env.EXAMPLE_SECRETS = 'true';
  github.push(1, 'real', withEntry(filesOf('lantern'), { name: 'Real' }));
  const { front } = await start({});
  expect(await front()).toContain('Lantern');
  await new Promise((done) => setTimeout(done, 100));
  expect(github.asked).toEqual([]);
});

test('a fact waits until pulse takes it, and pulse gets the newest one', async () => {
  const heard: { key: string | undefined; fact: Fact }[] = [];
  let status = 503;
  const pulse = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    heard.push({ key: request.headers.authorization, fact: JSON.parse(body) });
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(status === 200 ? '{"duplicate":false}' : '{"message":"no"}');
  });
  await new Promise<void>((done) => {
    pulse.listen(0, '127.0.0.1', done);
  });
  closing.push(() => new Promise((done) => pulse.close(done)));
  const tell = toPulse(`http://127.0.0.1:${(pulse.address() as AddressInfo).port}`, 'a-key');

  await start({ tell });
  await until(
    () => new Set(heard.map(({ fact }) => fact.id)).size,
    (count) => count > 1,
  );
  expect(await db.select().from(schema.waitingFacts)).toHaveLength(1);
  status = 200;
  await until(
    () => db.select().from(schema.waitingFacts),
    (waiting) => waiting.length === 0,
  );
  const times = heard.map(({ fact }) => fact.time);
  expect(times).toEqual([...times].sort());
  expect(heard[0]).toMatchObject({
    key: 'Bearer a-key',
    fact: { source: 'prism', data: { outcome: 'ok' } },
  });
});

test('pulse never hears that all is well without a clear answer, and hears of the second', async () => {
  github.instead.set('/', (response) => response.writeHead(502).end());
  const facts: Fact[] = [];
  const tell: Tell = async (fact) => {
    facts.push(fact);
    return true;
  };
  await start({ tell });
  await until(
    () => facts.length,
    (count) => count > 0,
  );
  expect(facts[0]?.data).toMatchObject({
    outcome: 'failed',
    text: 'GitHub or Prism: no clear answer for the second hour in a row.',
  });
});

test('one hour without a clear answer is not told', async () => {
  github.instead.set('/', (response) => response.writeHead(502).end());
  await start({ pauseMs: 60_000 });
  await until(
    () => github.asked.length,
    (count) => count === 1,
  );
  await new Promise((done) => setTimeout(done, 200));
  expect(await db.select().from(schema.waitingFacts)).toEqual([]);
});

test('a fact that pulse refuses is given up, and one that something else refuses is not', async () => {
  let body = '';
  const server = createServer((_request, response) => response.writeHead(400).end(body));
  await new Promise<void>((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  closing.push(() => new Promise((done) => server.close(done)));
  const tell = toPulse(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'a-key');
  const stop = new AbortController().signal;
  await expect(tell({} as Fact, stop)).rejects.toThrow('answered 400');
  body = '{"message":"no"}';
  expect(await tell({} as Fact, stop)).toBe(false);
});

test('online there are no made-up apps, and it does not start without its key', async () => {
  const { PULSE_KEY = 'example' } = process.env;
  process.env.DEPLOY_NUMBER = '1';
  delete process.env.EXAMPLE_SECRETS;
  try {
    const { front } = await start({});
    expect(await front()).not.toContain('Lantern');
    delete process.env.PULSE_KEY;
    const app = buildApp({ logger: false, collecting: { github: github.github } });
    closing.push(() => app.close());
    await expect(app.ready()).rejects.toThrow('There is no PULSE_KEY.');
  } finally {
    delete process.env.DEPLOY_NUMBER;
    process.env.PULSE_KEY = PULSE_KEY;
  }
});

test('a laptop tells its log and not pulse', async () => {
  const app = buildApp({ logger: false, collecting: { github: github.github } });
  await app.ready();
  const lines: unknown[] = [];
  const log = { ...app.log, info: (line: unknown) => lines.push(line) } as typeof app.log;
  const fact = { id: 'one' } as Fact;
  const tell = tellFrom({ deployment: app.deployment, log });
  expect(await tell(fact, new AbortController().signal)).toBe(true);
  expect(lines).toEqual([{ fact }]);
  await app.close();
});

test('pages that cannot be read are asked again by the next visitor, and stay when they were', async () => {
  let answer: () => Portfolio[] = () => {
    throw new Error('no database');
  };
  const pages = openPages({ read: async () => answer() });
  await expect(pages.current()).rejects.toThrow('no database');
  answer = readMadeUp;
  const good = await pages.current();
  answer = () => {
    throw new Error('no database');
  };
  await expect(pages.reload()).rejects.toThrow('no database');
  expect(await pages.current()).toBe(good);
});

test('says that it is not ready while the database is away', async () => {
  const address = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgres://nobody@127.0.0.1:1/nothing';
  try {
    const app = buildApp({ logger: false, collecting: { github: github.github } });
    const answer = await app.inject('/');
    expect(answer.statusCode).toBe(503);
    expect(answer.headers['retry-after']).toBe('5');
    await app.close();
  } finally {
    process.env.DATABASE_URL = address;
  }
});
