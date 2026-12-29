import { defineRelations } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { afterAll, afterEach, beforeEach, expect, test } from 'vitest';
import { collect } from '../src/server/collect.ts';
import { readCopies } from '../src/server/copies.ts';
import * as schema from '../src/server/db/schema.ts';
import { sayHowItWent } from '../src/server/pulse.ts';
import { filesOf, startGitHub, withEntry } from './github.ts';

// One look at GitHub at a time, with a stand-in for it and a real database.

const db = drizzle({
  connection: process.env.DATABASE_URL ?? '',
  relations: defineRelations(schema),
});
afterAll(() => db.$client.end());

let github: Awaited<ReturnType<typeof startGitHub>>;
beforeEach(async () => {
  github = await startGitHub();
});
afterEach(async () => {
  await github.stop();
  await db.delete(schema.repos);
});

const look = async ({ hidden = [] as string[], retry = new Set<number>(), cacheMs = 0 } = {}) => {
  let changes = 0;
  const onChange = () => {
    changes += 1;
  };
  const stop = new AbortController().signal;
  const found = await collect({
    ...{ db, github: github.github, hidden, retry, cacheMs, onChange, stop },
  });
  return { ...found, changes };
};
const names = async () => (await readCopies(db)).portfolios.map(({ entry }) => entry.name);
const faults = async () => (await look()).faults?.map(({ fault }) => fault);

test('takes over an app, and asks only for the list when nothing changed', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  github.push(2, 'nothing-to-show', null);

  expect(await look()).toEqual({ changes: 1, lookAgain: false, unanswered: [], faults: [] });
  const [copy] = (await readCopies(db)).portfolios;
  expect(copy?.entry.name).toBe('Lantern');
  expect([...(copy?.files ?? [])].sort()).toEqual([...filesOf('lantern')].sort());

  github.asked.length = 0;
  expect((await look()).changes).toBe(0);
  expect(github.asked).toHaveLength(1);

  // A push that leaves the folder alone downloads nothing.
  github.push(1, 'lantern', filesOf('lantern'));
  github.asked.length = 0;
  await look();
  expect(github.asked.join()).not.toContain('/raw/');
});

test('replaces a room as a whole, also under another name', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.push(1, 'lamp', withEntry(filesOf('ebb'), { name: 'Lamp', id: 'lamp' }));
  expect((await look()).changes).toBe(1);

  const { portfolios } = await readCopies(db);
  expect(portfolios.map(({ entry }) => entry.id)).toEqual(['lamp']);
  expect([...(portfolios[0]?.files.keys() ?? [])].sort()).toEqual(
    [...filesOf('ebb').keys()].sort(),
  );
});

test('a push of just now gets another look, because GitHub can still answer from before', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  const pushedAt = new Date().toISOString();
  const list = [{ id: 1, name: 'lantern', fork: false, private: false, default_branch: 'main' }];
  const answer = JSON.stringify([{ ...list[0], pushed_at: pushedAt }]);
  github.instead.set('/users/', (response) => response.end(answer));
  for (let round = 0; round < 2; round += 1) {
    github.asked.length = 0;
    await look();
    expect(github.asked.join()).toContain('/commits/HEAD');
  }
});

type Items = { path: string; mode: string; sha: string; size?: number }[];
const oneIs = (change: object) => (items: Items) =>
  items.map((item) => (item.path === 'story.md' ? { ...item, ...change } : item));

test.each<[string, (items: Items) => Items, string]>([
  ['a link', oneIs({ mode: '120000' }), 'something in the folder is not a plain file'],
  ['a folder', oneIs({ mode: '040000' }), 'something in the folder is not a plain file'],
  ['a submodule', oneIs({ mode: '160000' }), 'something in the folder is not a plain file'],
  ['another name', oneIs({ path: '../../secret' }), 'a file has a name that Prism does not know'],
  ['a file that is too large', oneIs({ size: 20_001 }), 'a file is too large'],
  [
    'too many files',
    (items) => Array.from({ length: 31 }, () => items[0] as Items[number]),
    'the folder has too many files or is too large',
  ],
  [
    'too much in all',
    (items) =>
      Array.from({ length: 11 }, (_, index) => ({
        ...(items[0] as Items[number]),
        path: `picture-${index}-1440.webp`,
        size: 400_000,
      })),
    'the folder has too many files or is too large',
  ],
])('refuses %s before it downloads anything', async (_name, list, fault) => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.asked.length = 0;
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { name: 'Other' }), list);

  expect(await look()).toMatchObject({
    changes: 0,
    unanswered: [],
    faults: [{ repo: 'lantern', fault }],
  });
  expect(github.asked.join()).not.toContain('/raw/');
  expect(await names()).toEqual(['Lantern']);
});

test('a wrong entry changes nothing, and is told without a word of it', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { name: 'A word\nof a stranger' }));
  const { changes, faults } = await look();

  expect(changes).toBe(0);
  expect(await names()).toEqual(['Lantern']);
  await sayHowItWent(db, faults ?? [], new Date('2026-12-29T20:00:00Z'));
  const [waiting] = await db.select().from(schema.waitingFacts);
  expect(waiting?.fact).toEqual({
    specversion: '1.0',
    id: 'prism/2026-12-29T20:00:00.000Z',
    source: 'prism',
    type: 'gg.vyoh.collecting',
    subject: 'prism',
    time: '2026-12-29T20:00:00.000Z',
    data: {
      outcome: 'failed',
      nextBefore: '2026-12-29T22:30:00.000Z',
      text: 'lantern: entry.json is wrong or missing.',
    },
  });

  // It stays wrong without being read again, until it is repaired.
  github.asked.length = 0;
  expect((await look()).faults).toHaveLength(1);
  expect(github.asked).toHaveLength(1);
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { name: 'Repaired' }));
  expect(await look()).toMatchObject({ changes: 1, faults: [] });
  expect(await names()).toEqual(['Repaired']);
});

test.each<[string, string, Parameters<typeof github.instead.set>[1]]>([
  ['a list that is not JSON', '/users/', (response) => response.end('<html>a word</html>')],
  ['a list in another form', '/users/', (response) => response.end('[{"id":"1","name":"../x"}]')],
  ['an error', '/commits/', (response) => response.writeHead(500).end('a word')],
  ['a repo that is not there', '/commits/', (response) => response.writeHead(404).end()],
  ['no commit', '/commits/', (response) => response.end('../../../a-word')],
  ['a list that is cut off', '/git/', (response) => response.end('{"truncated":true,"tree":[]}')],
  ['a broken connection', '/git/', (response) => response.destroy()],
  ['a file that is missing', '/raw/', (response) => response.writeHead(404).end()],
  ['another file than was listed', '/raw/', (response) => response.end('{}')],
  ['more than was listed', '/raw/', (response) => response.end(Buffer.alloc(3_000_000))],
  [
    'a way to another site',
    '/raw/',
    (response) => response.writeHead(302, { location: `${github.github.api}/elsewhere` }).end(),
  ],
])('%s changes nothing, and is no fault of the repo', async (_name, part, answer) => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { name: 'New' }));
  github.instead.set(part, answer);
  const found = await look();

  expect(found).toMatchObject({ changes: 0, lookAgain: false });
  expect(found.unanswered).toHaveLength(1);
  expect(found.unanswered.join()).not.toContain('word');
  expect(found.faults ?? []).toEqual([]);
  // Where the last of these leads. Nobody may follow it.
  expect(github.asked).not.toContain('/elsewhere');
  expect(await names()).toEqual(['Lantern']);

  github.instead.clear();
  await look();
  expect(await names()).toEqual(['New']);
});

test('stops asking at the limit, and goes on there the next time', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  github.push(2, 'ebb', filesOf('ebb'));
  github.push(3, 'polder', filesOf('polder'));
  github.instead.set('/ebb/', (response) =>
    response.writeHead(403, { 'x-ratelimit-remaining': '0' }).end(),
  );
  expect((await look()).unanswered).toEqual(['ebb: GitHub wants fewer questions']);
  expect(github.asked.join()).not.toContain('/polder/');
  expect(await names()).toEqual(['Lantern']);

  github.instead.clear();
  github.asked.length = 0;
  await look();
  expect(github.asked.join()).not.toContain('/lantern/');
  expect(await names()).toEqual(['Lantern', 'Ebb', 'Polder']);
});

test.each([
  ['its folder', () => github.push(1, 'lantern', null)],
  ['its repo', () => github.remove(1)],
])('a room goes when GitHub said twice that %s is not there', async (_name, remove) => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  remove();

  expect(await look()).toMatchObject({ changes: 0, lookAgain: true });
  expect(await names()).toEqual(['Lantern']);
  // Silence between the two says nothing.
  github.instead.set('/', (response) => response.writeHead(502).end());
  expect(await look()).toMatchObject({ changes: 0, lookAgain: false });
  github.instead.clear();
  expect(await look()).toMatchObject({ changes: 1, lookAgain: false });
  expect(await names()).toEqual([]);
  expect(await db.select().from(schema.files)).toEqual([]);
});

test('a folder that was gone once and came back starts to count again', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.push(1, 'lantern', null);
  await look();
  github.push(1, 'lantern', filesOf('lantern'));
  expect(await look()).toMatchObject({ changes: 0, lookAgain: false });
  github.push(1, 'lantern', null);
  expect(await look()).toMatchObject({ changes: 0, lookAgain: true });
  expect(await names()).toEqual(['Lantern']);
});

test('an answer that GitHub can still repeat does not count as the second', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.push(1, 'lantern', null);
  await look();
  expect(await look({ cacheMs: 60_000 })).toMatchObject({ changes: 0, lookAgain: true });
  expect(await look()).toMatchObject({ changes: 1 });
});

test('one that is there again starts to count again, also when the rest has no answer', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  const gone = () => {
    github.instead.set('/users/', (response) => response.end('[]'));
    github.instead.set('/repos/', (response) => response.writeHead(404).end());
  };
  gone();
  expect(await look()).toMatchObject({ lookAgain: true });
  github.instead.delete('/repos/');
  await look();
  gone();
  expect(await look()).toMatchObject({ changes: 0, lookAgain: true });

  github.instead.clear();
  github.push(1, 'lantern', withEntry(filesOf('lantern'), { name: 'New' }));
  github.instead.set('/raw/', (response) => response.writeHead(500).end());
  await look();
  github.push(1, 'lantern', null);
  expect(await look()).toMatchObject({ changes: 0, lookAgain: true });
  expect(await names()).toEqual(['Lantern']);
});

test('a repo that only the list leaves out stays', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.instead.set('/users/', (response) => response.end('[]'));
  for (let round = 0; round < 3; round += 1)
    expect(await look()).toMatchObject({ changes: 0, lookAgain: false });
  expect(await names()).toEqual(['Lantern']);
});

test('a hidden repo goes at once, also while GitHub is silent', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  await look();
  github.instead.set('/', (response) => response.writeHead(502).end());
  // The pages leave it out before the first look, and so does the check of a new version.
  const isHidden = (name: string) => name === 'lantern';
  expect(await readCopies(db, isHidden)).toEqual({ portfolios: [], unfit: [] });
  expect((await look({ hidden: ['Lantern'] })).changes).toBe(1);
  expect(await names()).toEqual([]);

  github.instead.clear();
  github.asked.length = 0;
  expect(await look({ hidden: ['Lantern'] })).toMatchObject({ changes: 0, unanswered: [] });
  expect(github.asked).toHaveLength(1);
});

test('the first repo with an id keeps it, and the other gets it once that one is gone', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  github.push(2, 'copycat', withEntry(filesOf('lantern'), { name: 'Copycat' }));
  expect(await faults()).toEqual(['another repo has the same id']);
  expect(await names()).toEqual(['Lantern']);

  github.remove(1);
  await look();
  await look();
  expect(await names()).toEqual(['Copycat']);
  expect(await faults()).toEqual([]);
});

test('there are never more than twenty apps', async () => {
  for (let id = 1; id <= 21; id += 1) {
    const entry = Buffer.from(
      JSON.stringify({
        ...JSON.parse(Buffer.from(filesOf('beacon').get('entry.json') ?? '').toString()),
        id: `app-${id}`,
      }),
    );
    github.push(id, `app-${id}`, new Map([['entry.json', entry]]));
  }
  expect((await look()).faults).toEqual([{ repo: 'app-21', fault: 'there are too many apps' }]);
  expect(await names()).toHaveLength(20);
});

test('a copy that no longer passes is not shown, and is read again on request', async () => {
  github.push(1, 'lantern', filesOf('lantern'));
  github.push(2, 'ebb', filesOf('ebb'));
  await look();
  await db.update(schema.files).set({ bytes: Buffer.from('{}') });
  expect((await readCopies(db)).unfit.map(({ name }) => name)).toEqual(['lantern', 'ebb']);

  const retry = new Set([1, 2]);
  await look({ retry });
  expect(await names()).toEqual(['Lantern', 'Ebb']);
  expect(retry.size).toBe(0);
});
